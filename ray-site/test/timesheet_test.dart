import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:ray_site/l10n/l10n.dart';
import 'package:ray_site/models/attendance_record.dart';
import 'package:ray_site/models/leave.dart';
import 'package:ray_site/models/timesheet.dart';
import 'package:ray_site/screens/approvals_screen.dart';
import 'package:ray_site/screens/team_work_hours_view.dart';
import 'package:ray_site/screens/timesheet_day_screen.dart';
import 'package:ray_site/screens/timesheet_screen.dart';

import 'l10n_smoke_test.dart' show harness;

Map<String, dynamic> day(String date, {List<Map<String, dynamic>> entries = const [], double? attended, bool over = false}) => {
      'date': date,
      'entries': entries,
      'loggedHours': entries.fold<double>(0, (sum, e) => sum + (e['hours'] as num).toDouble()),
      'attendedHours': attended,
      'overAttended': over,
    };

final weekJson = <String, dynamic>{
  'week': {
    '_id': 'w1',
    'weekStart': '2026-11-30',
    'status': 'rejected',
    'totalHours': 37.5,
    'submittedAt': '2026-12-05T12:00:00.000Z',
    'decidedAt': '2026-12-06T05:30:00.000Z',
    'decidedBy': {'_id': 'u9', 'name': 'Test Leader'},
    'rejectionReason': 'Split the slab work by task',
  },
  'days': [
    day('2026-11-30', attended: 8, over: true, entries: [
      {
        '_id': 'e1',
        'project': {'_id': 'p1', 'name': 'Test Tower', 'code': 'JOB-0001'},
        'task': {'_id': 't1', 'title': 'Slab casting'},
        'hours': 7.5,
        'description': 'Level 3 slab',
      },
      {
        '_id': 'e2',
        'project': {'_id': 'p2', 'name': 'Test Road', 'code': null},
        'task': null,
        'hours': 2,
      },
    ]),
    day('2026-12-01', over: true, entries: [
      {'_id': 'e3', 'project': {'_id': 'p1', 'name': 'Test Tower', 'code': 'JOB-0001'}, 'hours': 8},
    ]),
    day('2026-12-02', attended: 9, entries: [
      {'_id': 'e4', 'project': {'_id': 'p1', 'name': 'Test Tower', 'code': 'JOB-0001'}, 'hours': 9},
    ]),
    day('2026-12-03', attended: 9, entries: [
      {'_id': 'e5', 'project': {'_id': 'p1', 'name': 'Test Tower', 'code': 'JOB-0001'}, 'hours': 11},
    ]),
    day('2026-12-04'),
    day('2026-12-05'),
    day('2026-12-06'),
  ],
  'editable': true,
};

final teamWeeksJson = <String, dynamic>{
  'success': true,
  'data': [
    {
      '_id': 'w2',
      'weekStart': '2026-11-30',
      'status': 'submitted',
      'totalHours': 48,
      'submittedAt': '2026-12-05T12:00:00.000Z',
      'user': {'_id': 'u1', 'name': 'Test Account'},
      'employee': {'_id': 'e1', 'firstName': 'Test', 'lastName': 'User', 'employeeId': 'EMP0001'},
    },
  ],
  'pagination': {'page': 1, 'limit': 50, 'total': 1},
};

final attendanceJson = <String, dynamic>{
  'success': true,
  'data': {
    'today': '${isoToday()}T00:00:00.000Z',
    'records': [
      {
        '_id': 'a1',
        'date': '${isoToday()}T00:00:00.000Z',
        'checkIn': '${isoToday()}T03:30:00.000Z',
        'checkOut': '${isoToday()}T12:00:00.000Z',
        'totalHours': 8.5,
        'status': 'present',
        'approvalStatus': 'approved',
      },
    ],
  },
};

String isoToday() => todayUtc().toIso8601String().substring(0, 10);

/// Serves the week, the team's submitted weeks and this month's attendance; anything else is a 404.
MockClient weekServer() => MockClient((request) async {
      final path = request.url.path;
      final body = path.endsWith('/timesheets/me/week') || path.endsWith('/timesheets/team/weeks/w2')
          ? {'success': true, 'data': weekJson}
          : path.endsWith('/timesheets/team/weeks')
              ? teamWeeksJson
              : path.endsWith('/attendance/me')
                  ? attendanceJson
                  : null;
      if (body == null) {
        return http.Response(jsonEncode({'success': false, 'message': 'Not found', 'code': 'NOT_FOUND'}), 404);
      }
      return http.Response(jsonEncode(body), 200, headers: {'content-type': 'application/json; charset=utf-8'});
    });

/// A phone 360 dp wide, tall enough that every list item is built and checked for overflow.
void phoneView(WidgetTester tester) {
  tester.view.devicePixelRatio = 3;
  tester.view.physicalSize = const Size(360 * 3, 4000 * 3);
  addTearDown(tester.view.reset);
}

Widget scaled(double scale, Widget child) => Builder(
      builder: (context) => MediaQuery(
        data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(scale)),
        child: child,
      ),
    );

void main() {
  group('timesheet models', () {
    test('week view parses the week, its days, entries and attendance', () {
      final view = TimesheetWeekView.fromJson(weekJson);
      expect(view.editable, isTrue);
      expect(view.week.id, 'w1');
      expect(view.week.weekStart, DateTime.utc(2026, 11, 30));
      expect(view.week.weekEnd, DateTime.utc(2026, 12, 6));
      expect(view.week.isRejected, isTrue);
      expect(view.week.totalHours, 37.5);
      expect(view.week.decidedBy, 'Test Leader');
      expect(view.week.rejectionReason, 'Split the slab work by task');
      expect(view.week.submittedAt!.toUtc(), DateTime.utc(2026, 12, 5, 12));
      expect(view.days, hasLength(7));

      final monday = view.days.first;
      expect(monday.date, DateTime.utc(2026, 11, 30));
      expect(monday.loggedHours, 9.5);
      expect(monday.attendedHours, 8);
      expect(monday.overAttended, isTrue);
      expect(monday.entries.first.project!.code, 'JOB-0001');
      expect(monday.entries.first.task!.title, 'Slab casting');
      expect(monday.entries.first.description, 'Level 3 slab');
      // A project without a job number has an empty code
      expect(monday.entries.last.project!.code, '');
      expect(monday.entries.last.task, isNull);

      expect(view.days[1].attendedHours, isNull);
      expect(view.days.last.entries, isEmpty);
      expect(view.days.last.loggedHours, 0);
    });

    test('a team week carries the person; a flat week with its own days also parses', () {
      final view = TimesheetWeekView.fromJson({
        'week': {
          '_id': 'w2',
          'weekStart': '2026-11-30T00:00:00.000Z',
          'status': 'submitted',
          'totalHours': 40,
          'user': {'_id': 'u1', 'name': 'Test Account'},
          'employee': {'_id': 'e1', 'firstName': 'Test', 'lastName': 'User', 'employeeId': 'EMP0001'},
        },
        'days': [day('2026-11-30')],
        'editable': false,
      });
      expect(view.week.personName, 'Test User');
      expect(view.week.userName, 'Test Account');
      expect(view.week.employeeCode, 'EMP0001');
      expect(view.week.weekStart, DateTime.utc(2026, 11, 30));
      expect(view.editable, isFalse);

      final flat = TimesheetWeekView.fromJson({
        '_id': 'w3',
        'weekStart': '2026-11-30',
        'status': 'draft',
        'totalHours': 0,
        'user': {'_id': 'u1', 'name': 'Test Account'},
        'days': [day('2026-11-30'), day('2026-12-01')],
      });
      expect(flat.week.personName, 'Test Account');
      expect(flat.days, hasLength(2));
      expect(flat.editable, isFalse);
    });

    test('an entry is sent with the project and task ids and hours as a number', () {
      const entry = TimesheetEntry(
        project: TimesheetProject(id: 'p1', name: 'Test Tower'),
        task: TimesheetTask(id: 't1', title: 'Slab casting'),
        hours: 7.5,
        description: 'Level 3',
      );
      expect(entry.toRequestJson(), {'project': 'p1', 'task': 't1', 'hours': 7.5, 'description': 'Level 3'});
      const bare = TimesheetEntry(project: TimesheetProject(id: 'p2', name: ''), hours: 2);
      expect(bare.toRequestJson(), {'project': 'p2', 'hours': 2.0});
    });

    test('work without a project is sent and read back by its label alone', () {
      const entry = TimesheetEntry(label: 'Site survey', hours: 3);
      expect(entry.toRequestJson(), {'label': 'Site survey', 'hours': 3.0});
      // A task only travels with a project
      const stray = TimesheetEntry(label: 'Drawings', task: TimesheetTask(id: 't1', title: 'x'), hours: 1);
      expect(stray.toRequestJson(), {'label': 'Drawings', 'hours': 1.0});

      final read = TimesheetEntry.fromJson({'_id': 'e1', 'project': null, 'label': ' Office work ', 'task': null, 'hours': 2.5, 'description': ''});
      expect(read.project, isNull);
      expect(read.label, 'Office work');
      final labelled = TimesheetEntry.fromJson({'_id': 'e2', 'project': {'_id': 'p1', 'name': 'Tower', 'code': null}, 'label': 'Shuttering', 'hours': 4});
      expect(labelled.project!.name, 'Tower');
      expect(labelled.label, 'Shuttering');
    });

    test('projects keep their tasks; a missing job number is an empty code', () {
      final project = TimesheetProject.fromJson({
        '_id': 'p1',
        'name': 'Test Tower',
        'code': null,
        'tasks': [
          {'_id': 't1', 'title': 'Slab casting'},
          {'_id': 't2', 'title': 'Shuttering'},
        ],
      });
      expect(project.code, '');
      expect(project.tasks.map((t) => t.title), ['Slab casting', 'Shuttering']);
    });

    test('a saved day replaces its day and the week total', () {
      final view = TimesheetWeekView.fromJson(weekJson);
      final saved = SavedDay.fromJson({
        ...day('2026-12-04', attended: 8, entries: [
          {'_id': 'e9', 'project': {'_id': 'p1', 'name': 'Test Tower'}, 'hours': 8},
        ]),
        'weekTotal': 45.5,
      });
      final updated = view.withSaved(saved);
      expect(updated.week.totalHours, 45.5);
      expect(updated.week.status, 'rejected');
      expect(updated.days[4].loggedHours, 8);
      expect(updated.days[3].loggedHours, 11);

      final nested = SavedDay.fromJson({'day': day('2026-12-05'), 'weekTotal': 37.5});
      expect(nested.day.date, DateTime.utc(2026, 12, 5));
      expect(nested.weekTotal, 37.5);
    });

    test('hours are shown as decimals and typed with a dot or a comma', () {
      expect(formatDecimalHours(7.5), '7.5 h');
      expect(formatDecimalHours(8), '8 h');
      expect(formatDecimalHours(7.25), '7.25 h');
      expect(formatDecimalHours(0), '0 h');
      expect(parseHours('7,5'), 7.5);
      expect(parseHours(' 8 '), 8);
      expect(parseHours('2.333'), 2.33);
      expect(parseHours('abc'), isNull);
      expect(parseHours(''), isNull);
    });

    test('weeks start on Monday; days edit from 31 days back up to today', () {
      expect(mondayOf(DateTime.utc(2026, 12, 6)), DateTime.utc(2026, 11, 30));
      expect(mondayOf(DateTime(2026, 11, 30, 18)), DateTime.utc(2026, 11, 30));
      final today = DateTime.utc(2026, 12, 7);
      expect(isDayInEditWindow(today, today: today), isTrue);
      expect(isDayInEditWindow(DateTime.utc(2026, 12, 8), today: today), isFalse);
      expect(isDayInEditWindow(DateTime.utc(2026, 11, 6), today: today), isTrue);
      expect(isDayInEditWindow(DateTime.utc(2026, 11, 5), today: today), isFalse);
    });

    test('month counts: half days are present, Sundays are off, past gaps are absent', () {
      AttendanceRecord rec(String date, String status, {String approval = 'approved', double hours = 9}) =>
          AttendanceRecord.fromJson({
            '_id': date,
            'date': '${date}T00:00:00.000Z',
            'checkIn': '${date}T03:30:00.000Z',
            'checkOut': '${date}T12:30:00.000Z',
            'totalHours': hours,
            'status': status,
            'approvalStatus': approval,
          });
      final counts = MonthAttendanceCounts.from(
        month: DateTime(2026, 12),
        records: [
          rec('2026-12-01', 'present'),
          rec('2026-12-02', 'half-day', hours: 4.5),
          rec('2026-12-03', 'late', approval: 'rejected'),
        ],
        leaves: [
          LeaveRecord.fromJson({
            '_id': 'l1',
            'leaveType': 'sick',
            'startDate': '2026-12-04',
            'endDate': '2026-12-05',
            'totalDays': 2,
            'status': 'approved',
          }),
        ],
        today: DateTime.utc(2026, 12, 10),
      );
      expect(counts.present, 2);
      expect(counts.halfDays, 1);
      expect(counts.leave, 2);
      // 3 Dec (rejected), 7, 8 and 9 Dec; Sunday 6 Dec and days from today on are not absent
      expect(counts.absent, 4);
      expect(counts.hours, 13.5);
    });
  });

  for (final code in ['en', 'hi', 'gu']) {
    final locale = Locale(code);
    final l10n = lookupAppLocalizations(locale);

    for (final scale in [1.3, 2.0]) {
      testWidgets('week view renders in $code at 360 dp, text x$scale', (tester) async {
        phoneView(tester);
        await tester.pumpWidget(
          harness(locale, scaled(scale, const Scaffold(body: MyWorkWeekView())), httpClient: weekServer()),
        );
        await tester.pumpAndSettle();
        expect(find.text('37.5 h'), findsOneWidget);
        expect(find.text(l10n.wordRejected), findsOneWidget);
        expect(find.text(l10n.rejectedReason('Split the slab work by task')), findsOneWidget);
        expect(find.text(l10n.tsOverAttended('8 h')), findsOneWidget);
        expect(find.text(l10n.tsLoggedWithoutAttendance), findsOneWidget);
        expect(find.text('Test Tower (JOB-0001)'), findsNWidgets(4));
        expect(find.text(l10n.tsSubmitWeek), findsOneWidget);
        expect(tester.takeException(), isNull);
      });

      testWidgets('day editor renders in $code at 360 dp, text x$scale', (tester) async {
        phoneView(tester);
        final monday = TimesheetWeekView.fromJson(weekJson).days.first;
        await tester.pumpWidget(harness(locale, scaled(scale, TimesheetDayScreen(day: monday))));
        await tester.pumpAndSettle();
        expect(find.text('9.5 h'), findsOneWidget);
        expect(find.text('Slab casting'), findsOneWidget);
        expect(find.text(l10n.tsNoTask), findsOneWidget);
        expect(find.text(l10n.tsOverAttended('8 h')), findsOneWidget);
        expect(find.byTooltip(l10n.tsMoreHours), findsNWidgets(2));
        expect(tester.takeException(), isNull);

        // A step of half an hour, then the day can be saved
        await tester.tap(find.byTooltip(l10n.tsMoreHours).first);
        await tester.pumpAndSettle();
        expect(find.text('10 h'), findsOneWidget);
        expect(tester.takeException(), isNull);
      });

      testWidgets('timesheet tabs and the attendance month summary render in $code, text x$scale', (tester) async {
        phoneView(tester);
        await tester.pumpWidget(
          harness(locale, scaled(scale, const Scaffold(body: TimesheetScreen())), httpClient: weekServer()),
        );
        await tester.pumpAndSettle();
        expect(find.text(l10n.tsTabHours), findsOneWidget);
        await tester.tap(find.text(l10n.tabAttendance));
        await tester.pumpAndSettle();
        expect(find.text(l10n.tsHoursWorked), findsOneWidget);
        expect(find.text('8.5 h'), findsOneWidget);
        expect(find.text(l10n.tsAbsentHint), findsOneWidget);
        expect(tester.takeException(), isNull);
      });

      testWidgets('submitted timesheets list renders in $code, text x$scale', (tester) async {
        phoneView(tester);
        await tester.pumpWidget(
          harness(locale, scaled(scale, const Scaffold(body: TimesheetApprovalsView())), httpClient: weekServer()),
        );
        await tester.pumpAndSettle();
        expect(find.text('Test User'), findsOneWidget);
        expect(find.text('48 h'), findsOneWidget);
        expect(find.text(l10n.approve), findsOneWidget);
        expect(find.text(l10n.reject), findsOneWidget);
        expect(tester.takeException(), isNull);
      });

      testWidgets('team work hours and a week detail render in $code, text x$scale', (tester) async {
        phoneView(tester);
        await tester.pumpWidget(
          harness(locale, scaled(scale, const Scaffold(body: TeamWorkHoursView())), httpClient: weekServer()),
        );
        await tester.pumpAndSettle();
        expect(find.text(l10n.tsThisWeek), findsNothing);
        expect(find.text('Test User'), findsOneWidget);
        expect(tester.takeException(), isNull);

        await tester.tap(find.text('Test User'));
        await tester.pumpAndSettle();
        expect(find.text('37.5 h'), findsOneWidget);
        expect(find.text(l10n.tsOverAttended('8 h')), findsOneWidget);
        expect(tester.takeException(), isNull);
      });
    }
  }
}
