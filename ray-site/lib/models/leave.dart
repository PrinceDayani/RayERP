const leaveTypes = ['sick', 'vacation', 'personal', 'emergency', 'maternity', 'paternity'];

/// A single-day leave may cover only the first or the second half of the day.
const halfDays = ['first', 'second'];

/// Leave dates are sent as `YYYY-MM-DD` and stored as UTC midnight; keep them as calendar days.
/// A bare `YYYY-MM-DD` (holidays, weekly offs) is that day, not local midnight.
DateTime _calendarDay(String value) {
  final utc = DateTime.parse(value.length == 10 ? '${value}T00:00:00Z' : value).toUtc();
  return DateTime.utc(utc.year, utc.month, utc.day);
}

double _number(dynamic value) => (value as num?)?.toDouble() ?? 0;

class LeaveRecord {
  final String id;
  final String leaveType;
  final DateTime startDay;
  final DateTime endDay;

  /// Days charged: weekly offs and holidays are free by policy; a half day is 0.5.
  final double totalDays;

  /// `first` or `second` for a half-day leave.
  final String? halfDay;
  final String reason;
  final String status;
  final String? rejectionReason;
  final String employeeName;
  final String employeeCode;

  const LeaveRecord({
    required this.id,
    required this.leaveType,
    required this.startDay,
    required this.endDay,
    required this.totalDays,
    this.halfDay,
    required this.reason,
    required this.status,
    this.rejectionReason,
    this.employeeName = '',
    this.employeeCode = '',
  });

  factory LeaveRecord.fromJson(Map<String, dynamic> json) {
    final employee = json['employee'];
    final populated = employee is Map<String, dynamic>;
    final halfDay = json['halfDay'];
    return LeaveRecord(
      id: json['_id'] as String,
      leaveType: (json['leaveType'] as String?) ?? 'personal',
      startDay: _calendarDay(json['startDate'] as String),
      endDay: _calendarDay(json['endDate'] as String),
      totalDays: (json['totalDays'] as num?)?.toDouble() ?? 1,
      halfDay: halfDays.contains(halfDay) ? halfDay as String : null,
      reason: (json['reason'] as String?) ?? '',
      status: (json['status'] as String?) ?? 'pending',
      rejectionReason: json['rejectionReason'] as String?,
      employeeName: populated ? '${employee['firstName'] ?? ''} ${employee['lastName'] ?? ''}'.trim() : '',
      employeeCode: populated ? (employee['employeeId'] ?? '').toString() : '',
    );
  }

  bool covers(DateTime utcDay) => !utcDay.isBefore(startDay) && !utcDay.isAfter(endDay);

  /// The employee may cancel it while it waits for a decision, or once approved until it starts.
  /// [today] is the current UTC calendar day.
  bool cancellableOn(DateTime today) => status == 'pending' || (status == 'approved' && startDay.isAfter(today));
}

/// A page of the signed-in person's own leave requests, newest first.
class MyLeaves {
  final String employeeId;
  final String employeeCode;
  final List<LeaveRecord> leaves;
  final int page;
  final int total;
  final int limit;

  const MyLeaves({
    required this.employeeId,
    required this.employeeCode,
    required this.leaves,
    this.page = 1,
    this.total = 0,
    this.limit = 0,
  });

  /// [json] is the whole response: `data` holds the employee and leaves, `pagination` the page.
  factory MyLeaves.fromResponse(Map<String, dynamic> json) {
    final pagination = json['pagination'];
    final data = MyLeaves.fromJson(json['data'] as Map<String, dynamic>);
    if (pagination is! Map<String, dynamic>) return data;
    return MyLeaves(
      employeeId: data.employeeId,
      employeeCode: data.employeeCode,
      leaves: data.leaves,
      page: (pagination['page'] as num).toInt(),
      total: (pagination['total'] as num).toInt(),
      limit: (pagination['limit'] as num).toInt(),
    );
  }

  factory MyLeaves.fromJson(Map<String, dynamic> json) {
    final employee = json['employee'] as Map<String, dynamic>;
    final leaves = (json['leaves'] as List).map((e) => LeaveRecord.fromJson(e as Map<String, dynamic>)).toList();
    return MyLeaves(
      employeeId: employee['_id'] as String,
      employeeCode: (employee['employeeId'] as String?) ?? '',
      leaves: leaves,
      total: leaves.length,
      limit: leaves.length,
    );
  }

  bool get hasMore => limit > 0 && page * limit < total;

  List<LeaveRecord> get approved => leaves.where((l) => l.status == 'approved').toList();
}

/// This year's days of one leave type: [total] is the quota plus any carried forward.
class LeaveBalance {
  final double used;
  final double pending;
  final double total;
  final double carriedForward;

  const LeaveBalance({required this.used, required this.pending, required this.total, required this.carriedForward});

  factory LeaveBalance.fromJson(Map<String, dynamic> json) => LeaveBalance(
        used: _number(json['used']),
        pending: _number(json['pending']),
        total: _number(json['total']),
        carriedForward: _number(json['carriedForward']),
      );

  /// What is left once approved leave is taken out; requests still waiting are not deducted.
  double get remaining => total - used > 0 ? total - used : 0;

  /// Leave type -> balance, for the types the leave policy defines.
  static Map<String, LeaveBalance> mapFromJson(Map<String, dynamic> json) => {
        for (final type in leaveTypes)
          if (json[type] is Map<String, dynamic>) type: LeaveBalance.fromJson(json[type] as Map<String, dynamic>),
      };
}

/// How many days a leave would be charged, as the server counts it when the leave is applied.
class LeavePreview {
  final double totalDays;
  final int calendarDays;
  final int weeklyOffs;
  final List<({DateTime day, String name})> holidays;
  final bool excludesNonWorkingDays;
  final LeaveBalance? balance;

  const LeavePreview({
    required this.totalDays,
    required this.calendarDays,
    required this.weeklyOffs,
    required this.holidays,
    required this.excludesNonWorkingDays,
    this.balance,
  });

  factory LeavePreview.fromJson(Map<String, dynamic> json) {
    final balance = json['balance'];
    return LeavePreview(
      totalDays: _number(json['totalDays']),
      calendarDays: (json['calendarDays'] as num).toInt(),
      weeklyOffs: (json['weeklyOffs'] as num?)?.toInt() ?? 0,
      holidays: [
        for (final h in (json['holidays'] as List? ?? const []))
          (day: _calendarDay((h as Map<String, dynamic>)['date'] as String), name: (h['name'] ?? '').toString()),
      ],
      excludesNonWorkingDays: json['excludesNonWorkingDays'] != false,
      balance: balance is Map<String, dynamic> ? LeaveBalance.fromJson(balance) : null,
    );
  }
}

/// One month of the signed-in person's working calendar: public and optional holidays, and the
/// weekly offs of their own timings. Days are UTC calendar days.
class WorkMonth {
  final Map<DateTime, ({String name, bool optional})> holidays;
  final Set<DateTime> weeklyOffs;

  const WorkMonth({required this.holidays, required this.weeklyOffs});

  factory WorkMonth.fromJson(Map<String, dynamic> json) => WorkMonth(
        holidays: {
          for (final h in (json['holidays'] as List? ?? const []))
            _calendarDay((h as Map<String, dynamic>)['date'] as String): (
              name: (h['name'] ?? '').toString(),
              optional: h['type'] == 'optional',
            ),
        },
        weeklyOffs: {for (final d in (json['weeklyOffs'] as List? ?? const [])) _calendarDay(d as String)},
      );

  /// A day nobody is expected at work: a weekly off or a public (not optional) holiday.
  bool isOff(DateTime day) => weeklyOffs.contains(day) || holidays[day]?.optional == false;
}
