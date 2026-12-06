const leaveTypes = ['sick', 'vacation', 'personal', 'emergency', 'maternity', 'paternity'];

class LeaveRecord {
  final String id;
  final String leaveType;
  final DateTime startDay;
  final DateTime endDay;
  final int totalDays;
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
    required this.reason,
    required this.status,
    this.rejectionReason,
    this.employeeName = '',
    this.employeeCode = '',
  });

  factory LeaveRecord.fromJson(Map<String, dynamic> json) {
    final employee = json['employee'];
    final populated = employee is Map<String, dynamic>;
    return LeaveRecord(
      id: json['_id'] as String,
      leaveType: (json['leaveType'] as String?) ?? 'personal',
      startDay: _calendarDay(json['startDate'] as String),
      endDay: _calendarDay(json['endDate'] as String),
      totalDays: (json['totalDays'] as num?)?.toInt() ?? 1,
      reason: (json['reason'] as String?) ?? '',
      status: (json['status'] as String?) ?? 'pending',
      rejectionReason: json['rejectionReason'] as String?,
      employeeName: populated ? '${employee['firstName'] ?? ''} ${employee['lastName'] ?? ''}'.trim() : '',
      employeeCode: populated ? (employee['employeeId'] ?? '').toString() : '',
    );
  }

  /// Leave dates are sent as `YYYY-MM-DD`, stored as UTC midnight; keep them as calendar days.
  static DateTime _calendarDay(String value) {
    final utc = DateTime.parse(value).toUtc();
    return DateTime.utc(utc.year, utc.month, utc.day);
  }

  bool covers(DateTime utcDay) => !utcDay.isBefore(startDay) && !utcDay.isAfter(endDay);
}

/// Own leave requests. Allowances are deliberately absent: HR will define them later.
class MyLeaves {
  final String employeeId;
  final String employeeCode;
  final List<LeaveRecord> leaves;

  const MyLeaves({required this.employeeId, required this.employeeCode, required this.leaves});

  factory MyLeaves.fromJson(Map<String, dynamic> json) {
    final employee = json['employee'] as Map<String, dynamic>;
    return MyLeaves(
      employeeId: employee['_id'] as String,
      employeeCode: (employee['employeeId'] as String?) ?? '',
      leaves: (json['leaves'] as List).map((e) => LeaveRecord.fromJson(e as Map<String, dynamic>)).toList(),
    );
  }

  List<LeaveRecord> get approved => leaves.where((l) => l.status == 'approved').toList();
}
