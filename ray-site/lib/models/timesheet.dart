import '../utils/dates.dart';
import 'attendance_record.dart';
import 'leave.dart';

/// A day can never hold more than this many logged hours.
const double maxDayHours = 24;

/// Step of the hours stepper in the day editor.
const double hoursStep = 0.5;

/// The server accepts at most this many entries for one day.
const int maxDayEntries = 96;

/// Days can be edited up to this many days back (never in the future).
const int editWindowDays = 31;

/// `7.5 h`, `8 h`, `7.25 h`: decimal hours as the timesheet shows them.
String formatDecimalHours(double hours) => '${hoursInput(hours)} h';

/// Decimal hours without the unit, for the hours field: `7.5`, `8`, `7.25`.
String hoursInput(double hours) {
  final rounded = (hours * 100).round() / 100;
  if (rounded == rounded.roundToDouble()) return rounded.toInt().toString();
  return rounded.toStringAsFixed(2).replaceFirst(RegExp(r'0$'), '');
}

/// Hours typed by the user (`7.5` or `7,5`), rounded to 2 decimals; null when not a number.
double? parseHours(String text) {
  final value = double.tryParse(text.trim().replaceAll(',', '.'));
  if (value == null || !value.isFinite) return null;
  return (value * 100).round() / 100;
}

/// Calendar day of a `YYYY-MM-DD` or ISO value, as UTC midnight like attendance days.
DateTime _calendarDay(String value) {
  final plain = RegExp(r'^(\d{4})-(\d{2})-(\d{2})$').firstMatch(value);
  if (plain != null) {
    return DateTime.utc(int.parse(plain[1]!), int.parse(plain[2]!), int.parse(plain[3]!));
  }
  return serverDay(value);
}

DateTime? _time(dynamic value) => value is String ? DateTime.parse(value).toLocal() : null;

double _hours(dynamic value) => value is num ? value.toDouble() : 0;

String _string(dynamic value) => value == null ? '' : value.toString();

class TimesheetTask {
  final String id;
  final String title;

  const TimesheetTask({required this.id, required this.title});

  factory TimesheetTask.fromJson(Map<String, dynamic> json) =>
      TimesheetTask(id: _string(json['_id']), title: _string(json['title']));
}

/// A project hours can be logged to; [tasks] is empty when the server sent only the reference.
class TimesheetProject {
  final String id;
  final String name;
  final String code;
  final List<TimesheetTask> tasks;

  const TimesheetProject({required this.id, required this.name, this.code = '', this.tasks = const []});

  factory TimesheetProject.fromJson(Map<String, dynamic> json) => TimesheetProject(
        id: _string(json['_id']),
        name: _string(json['name']),
        code: _string(json['code']),
        tasks: [
          for (final task in (json['tasks'] as List?) ?? const [])
            if (task is Map<String, dynamic>) TimesheetTask.fromJson(task),
        ],
      );

  factory TimesheetProject.ref(dynamic ref) =>
      ref is Map<String, dynamic> ? TimesheetProject.fromJson(ref) : TimesheetProject(id: _string(ref), name: '');
}

class TimesheetEntry {
  final String? id;

  /// Null for hours logged under a [label] only, by people not yet placed on a project.
  final TimesheetProject? project;

  /// What the hours were spent on, in the person's words; required when there is no project.
  final String label;
  final TimesheetTask? task;
  final double hours;
  final String description;

  const TimesheetEntry({this.id, this.project, this.label = '', this.task, required this.hours, this.description = ''});

  factory TimesheetEntry.fromJson(Map<String, dynamic> json) {
    final task = json['task'];
    final project = json['project'];
    return TimesheetEntry(
      id: json['_id'] as String?,
      project: project == null || project == '' ? null : TimesheetProject.ref(project),
      label: _string(json['label']).trim(),
      task: task is Map<String, dynamic>
          ? TimesheetTask.fromJson(task)
          : task is String
              ? TimesheetTask(id: task, title: '')
              : null,
      hours: _hours(json['hours']),
      description: _string(json['description']).trim(),
    );
  }

  /// One item of the `PUT /timesheets/me/days/:date` body.
  Map<String, dynamic> toRequestJson() => {
        if (project != null) 'project': project!.id,
        if (label.isNotEmpty) 'label': label,
        if (project != null && task != null) 'task': task!.id,
        'hours': hours,
        if (description.isNotEmpty) 'description': description,
      };
}

class TimesheetDay {
  /// UTC midnight of the calendar day.
  final DateTime date;
  final List<TimesheetEntry> entries;
  final double loggedHours;

  /// Hours from the day's attendance; null when there is no attendance that day.
  final double? attendedHours;

  /// The server flags days with more hours logged than attended.
  final bool overAttended;

  const TimesheetDay({
    required this.date,
    required this.entries,
    required this.loggedHours,
    required this.attendedHours,
    required this.overAttended,
  });

  factory TimesheetDay.fromJson(Map<String, dynamic> json) {
    final entries = [
      for (final entry in (json['entries'] as List?) ?? const [])
        if (entry is Map<String, dynamic>) TimesheetEntry.fromJson(entry),
    ];
    final logged = json['loggedHours'];
    return TimesheetDay(
      date: _calendarDay(json['date'] as String),
      entries: entries,
      loggedHours: logged is num ? logged.toDouble() : entries.fold(0, (sum, e) => sum + e.hours),
      attendedHours: (json['attendedHours'] as num?)?.toDouble(),
      overAttended: json['overAttended'] == true,
    );
  }
}

/// A person's week of logged hours. [userName], [employeeName] and [employeeCode] are filled on
/// the reviewer endpoints only.
class TimesheetWeek {
  final String? id;

  /// UTC midnight of the first day of the week.
  final DateTime weekStart;
  final String status;
  final double totalHours;
  final DateTime? submittedAt;
  final DateTime? decidedAt;
  final String decidedBy;
  final String? rejectionReason;
  final String userName;
  final String employeeName;
  final String employeeCode;

  const TimesheetWeek({
    this.id,
    required this.weekStart,
    required this.status,
    required this.totalHours,
    this.submittedAt,
    this.decidedAt,
    this.decidedBy = '',
    this.rejectionReason,
    this.userName = '',
    this.employeeName = '',
    this.employeeCode = '',
  });

  factory TimesheetWeek.fromJson(Map<String, dynamic> json) {
    final decidedBy = json['decidedBy'];
    final user = json['user'];
    final employee = json['employee'];
    final reason = _string(json['rejectionReason']).trim();
    return TimesheetWeek(
      id: json['_id'] as String?,
      weekStart: _calendarDay(json['weekStart'] as String),
      status: (json['status'] as String?) ?? 'draft',
      totalHours: _hours(json['totalHours']),
      submittedAt: _time(json['submittedAt']),
      decidedAt: _time(json['decidedAt']),
      decidedBy: decidedBy is Map<String, dynamic> ? _string(decidedBy['name']) : '',
      rejectionReason: reason.isEmpty ? null : reason,
      userName: user is Map<String, dynamic> ? _string(user['name']) : '',
      employeeName: employee is Map<String, dynamic>
          ? '${_string(employee['firstName'])} ${_string(employee['lastName'])}'.trim()
          : '',
      employeeCode: employee is Map<String, dynamic> ? _string(employee['employeeId']) : '',
    );
  }

  DateTime get weekEnd => weekStart.add(const Duration(days: 6));

  /// HR name when the server sent the employee, else the account name.
  String get personName => employeeName.isNotEmpty ? employeeName : userName;

  bool get isSubmitted => status == 'submitted';

  bool get isApproved => status == 'approved';

  bool get isRejected => status == 'rejected';
}

/// A week with its seven days, as `GET /timesheets/me/week` and `GET /timesheets/team/weeks/:id`
/// return it.
class TimesheetWeekView {
  final TimesheetWeek week;
  final List<TimesheetDay> days;

  /// False once the week is submitted, approved or otherwise locked by the server.
  final bool editable;

  const TimesheetWeekView({required this.week, required this.days, required this.editable});

  /// Accepts `{ week, days, editable }` and a flat week carrying its own `days`.
  factory TimesheetWeekView.fromJson(Map<String, dynamic> json) {
    final nested = json['week'];
    final weekJson = nested is Map<String, dynamic> ? {...json, ...nested} : json;
    final days = json['days'] ?? weekJson['days'];
    return TimesheetWeekView(
      week: TimesheetWeek.fromJson(weekJson),
      days: [
        for (final day in (days as List?) ?? const [])
          if (day is Map<String, dynamic>) TimesheetDay.fromJson(day),
      ],
      editable: json['editable'] == true,
    );
  }

  /// This view with [saved] in place of its day, so a save shows before the week reloads.
  TimesheetWeekView withSaved(SavedDay saved) {
    final w = week;
    return TimesheetWeekView(
      week: TimesheetWeek(
        id: w.id,
        weekStart: w.weekStart,
        status: w.status,
        totalHours: saved.weekTotal,
        submittedAt: w.submittedAt,
        decidedAt: w.decidedAt,
        decidedBy: w.decidedBy,
        rejectionReason: w.rejectionReason,
        userName: w.userName,
        employeeName: w.employeeName,
        employeeCode: w.employeeCode,
      ),
      days: [for (final d in days) d.date == saved.day.date ? saved.day : d],
      editable: editable,
    );
  }
}

/// Reply of `PUT /timesheets/me/days/:date`: the day (flat or under `day`) plus `weekTotal`.
class SavedDay {
  final TimesheetDay day;
  final double weekTotal;

  const SavedDay({required this.day, required this.weekTotal});

  factory SavedDay.fromJson(Map<String, dynamic> json) {
    final nested = json['day'];
    return SavedDay(
      day: TimesheetDay.fromJson(nested is Map<String, dynamic> ? nested : json),
      weekTotal: _hours(json['weekTotal']),
    );
  }
}

/// The phone's current date as a UTC calendar day, comparable with timesheet days.
DateTime todayUtc() {
  final now = DateTime.now();
  return DateTime.utc(now.year, now.month, now.day);
}

/// Monday of the week containing [day], as a UTC calendar day.
DateTime mondayOf(DateTime day) {
  final date = DateTime.utc(day.year, day.month, day.day);
  return date.subtract(Duration(days: date.weekday - DateTime.monday));
}

/// `editable` is per week; a day of an editable week can still be outside the server's window.
bool isDayInEditWindow(DateTime day, {DateTime? today}) {
  final now = today ?? todayUtc();
  return !day.isAfter(now) && !day.isBefore(now.subtract(const Duration(days: editWindowDays)));
}

/// Whether today falls in the seven days from [weekStart].
bool isCurrentWeek(DateTime weekStart) {
  final today = todayUtc();
  return !today.isBefore(weekStart) && today.isBefore(weekStart.add(const Duration(days: 7)));
}

/// Day counts for the attendance month summary. Sundays are the weekly off; a past working day
/// with no counted attendance and no approved leave is absent. Half days are also present days,
/// matching [MonthSummary].
class MonthAttendanceCounts {
  final int present;
  final int halfDays;
  final int leave;
  final int absent;
  final double hours;

  const MonthAttendanceCounts({
    required this.present,
    required this.halfDays,
    required this.leave,
    required this.absent,
    required this.hours,
  });

  /// [today] is the current UTC calendar day; days from today on are never absent.
  factory MonthAttendanceCounts.from({
    required DateTime month,
    required List<AttendanceRecord> records,
    required List<LeaveRecord> leaves,
    required DateTime today,
  }) {
    final summary = MonthSummary.from(records);
    final attended = {
      for (final r in records)
        if (!r.isRejected && const {'present', 'late', 'half-day'}.contains(r.status)) r.day,
    };
    final daysInMonth = DateTime.utc(month.year, month.month + 1, 0).day;
    var leave = 0;
    var absent = 0;
    for (var d = 1; d <= daysInMonth; d++) {
      final day = DateTime.utc(month.year, month.month, d);
      if (attended.contains(day) || day.weekday == DateTime.sunday) continue;
      if (leaves.any((l) => l.covers(day))) {
        leave++;
      } else if (day.isBefore(today)) {
        absent++;
      }
    }
    return MonthAttendanceCounts(
      present: summary.presentDays,
      halfDays: summary.halfDays,
      leave: leave,
      absent: absent,
      hours: summary.totalHours,
    );
  }
}
