import '../config/work_rules.dart';

String _nameOf(dynamic ref) => ref is Map<String, dynamic> ? (ref['name'] ?? '').toString() : '';

DateTime _utcDay(String value) {
  final utc = DateTime.parse(value).toUtc();
  return DateTime.utc(utc.year, utc.month, utc.day);
}

class TimesheetPerson {
  final String id;
  final String name;
  final String code;
  final String position;
  final String? tier;

  const TimesheetPerson({required this.id, required this.name, required this.code, required this.position, this.tier});

  factory TimesheetPerson.fromJson(Map<String, dynamic> json) => TimesheetPerson(
        id: json['_id'] as String,
        name: '${json['firstName'] ?? ''} ${json['lastName'] ?? ''}'.trim(),
        code: (json['employeeId'] ?? '').toString(),
        position: (json['position'] ?? '').toString(),
        tier: json['tier'] as String?,
      );
}

class TimesheetCell {
  final String status;
  final String approvalStatus;
  final double totalHours;
  final bool capturedOffline;
  final DateTime checkIn;
  final DateTime? checkOut;

  const TimesheetCell({
    required this.status,
    required this.approvalStatus,
    required this.totalHours,
    required this.capturedOffline,
    required this.checkIn,
    this.checkOut,
  });

  bool get counts => approvalStatus != 'rejected';

  double get overtimeHours => counts && totalHours > standardDayHours ? totalHours - standardDayHours : 0;
}

class PersonMonth {
  final int presentDays;
  final int lateDays;
  final double hours;
  final double overtime;

  const PersonMonth({required this.presentDays, required this.lateDays, required this.hours, required this.overtime});
}

/// People x days for one month, as seen by a team leader (their team) or management (everyone).
class Timesheet {
  final DateTime month;
  final List<TimesheetPerson> people;

  /// employee id -> day of month -> record.
  final Map<String, Map<int, TimesheetCell>> cells;

  const Timesheet({required this.month, required this.people, required this.cells});

  factory Timesheet.fromJson(Map<String, dynamic> json) {
    final month = _utcDay(json['month'] as String);
    final cells = <String, Map<int, TimesheetCell>>{};
    for (final raw in json['records'] as List) {
      final r = raw as Map<String, dynamic>;
      final day = _utcDay(r['date'] as String);
      cells.putIfAbsent(r['employee'] as String, () => {})[day.day] = TimesheetCell(
        status: (r['status'] as String?) ?? 'present',
        approvalStatus: (r['approvalStatus'] as String?) ?? 'pending',
        totalHours: (r['totalHours'] as num?)?.toDouble() ?? 0,
        capturedOffline: r['capturedOffline'] == true,
        checkIn: DateTime.parse(r['checkIn'] as String).toLocal(),
        checkOut: r['checkOut'] == null ? null : DateTime.parse(r['checkOut'] as String).toLocal(),
      );
    }
    return Timesheet(
      month: month,
      people: (json['employees'] as List).map((e) => TimesheetPerson.fromJson(e as Map<String, dynamic>)).toList(),
      cells: cells,
    );
  }

  int get daysInMonth => DateTime.utc(month.year, month.month + 1, 0).day;

  PersonMonth summaryFor(String employeeId) {
    final days = (cells[employeeId] ?? const {}).values.where((c) => c.counts).toList();
    return PersonMonth(
      presentDays: days.length,
      lateDays: days.where((c) => c.status == 'late').length,
      hours: days.fold(0, (sum, c) => sum + c.totalHours),
      overtime: days.fold(0, (sum, c) => sum + c.overtimeHours),
    );
  }
}

class Dashboard {
  final int activeEmployees;
  final int presentToday;
  final int lateToday;
  final int notInToday;
  final double monthHours;
  final double monthOvertime;
  final int monthLateDays;
  final List<({DateTime day, int present})> presentByDay;
  final int pendingAttendance;
  final int pendingLeave;
  final int pendingMaterials;
  final int activeIncidents;

  const Dashboard({
    required this.activeEmployees,
    required this.presentToday,
    required this.lateToday,
    required this.notInToday,
    required this.monthHours,
    required this.monthOvertime,
    required this.monthLateDays,
    required this.presentByDay,
    required this.pendingAttendance,
    required this.pendingLeave,
    required this.pendingMaterials,
    required this.activeIncidents,
  });

  factory Dashboard.fromJson(Map<String, dynamic> json) {
    final today = json['today'] as Map<String, dynamic>;
    final month = json['month'] as Map<String, dynamic>;
    final pending = json['pending'] as Map<String, dynamic>;
    int n(Map<String, dynamic> m, String k) => (m[k] as num).toInt();
    return Dashboard(
      activeEmployees: n(today, 'activeEmployees'),
      presentToday: n(today, 'present'),
      lateToday: n(today, 'late'),
      notInToday: n(today, 'notIn'),
      monthHours: (month['totalHours'] as num).toDouble(),
      monthOvertime: (month['overtimeHours'] as num).toDouble(),
      monthLateDays: n(month, 'lateDays'),
      presentByDay: [
        for (final d in month['presentByDay'] as List)
          (day: _utcDay((d as Map<String, dynamic>)['day'] as String), present: (d['present'] as num).toInt()),
      ],
      pendingAttendance: n(pending, 'attendance'),
      pendingLeave: n(pending, 'leave'),
      pendingMaterials: n(pending, 'materials'),
      activeIncidents: n(pending, 'incidents'),
    );
  }

  int get pendingTotal => pendingAttendance + pendingLeave + pendingMaterials + activeIncidents;
}

class SiteReport {
  final String id;
  final String project;
  final String reportedBy;
  final DateTime day;
  final List<({String description, String category, double hours})> activities;
  final List<({String description, String severity})> blockers;
  final List<String> nextSteps;
  final String? notes;

  const SiteReport({
    required this.id,
    required this.project,
    required this.reportedBy,
    required this.day,
    required this.activities,
    required this.blockers,
    required this.nextSteps,
    this.notes,
  });

  factory SiteReport.fromJson(Map<String, dynamic> json) => SiteReport(
        id: json['_id'] as String,
        project: _nameOf(json['project']),
        reportedBy: _nameOf(json['reportedBy']),
        day: _utcDay(json['reportDate'] as String),
        activities: [
          for (final a in (json['activities'] as List? ?? const []))
            (
              description: ((a as Map<String, dynamic>)['description'] ?? '').toString(),
              category: (a['category'] ?? 'other').toString(),
              hours: (a['hoursSpent'] as num?)?.toDouble() ?? 0,
            ),
        ],
        blockers: [
          for (final b in (json['blockers'] as List? ?? const []))
            (
              description: ((b as Map<String, dynamic>)['description'] ?? '').toString(),
              severity: (b['severity'] ?? 'medium').toString(),
            ),
        ],
        nextSteps: [for (final s in (json['nextSteps'] as List? ?? const [])) s.toString()],
        notes: json['notes'] as String?,
      );

  double get totalHours => activities.fold(0, (sum, a) => sum + a.hours);
}
