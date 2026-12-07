import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:ray_site/l10n/l10n.dart';
import 'package:ray_site/models/leave.dart';
import 'package:ray_site/models/site_records.dart';
import 'package:ray_site/models/team_reports.dart';
import 'package:ray_site/screens/approvals_screen.dart';
import 'package:ray_site/screens/leave_screen.dart';
import 'package:ray_site/screens/team_screen.dart';
import 'package:ray_site/services/bulk_actions.dart';
import 'package:ray_site/widgets/review_queue.dart';

import 'l10n_smoke_test.dart' show harness;

Map<String, dynamic> _leave(String id, {required String status, required String start, String? end, num days = 1, String? halfDay}) => {
      '_id': id,
      'leaveType': 'sick',
      'startDate': '${start}T00:00:00.000Z',
      'endDate': '${end ?? start}T00:00:00.000Z',
      'totalDays': days,
      'halfDay': ?halfDay,
      'reason': 'Fever',
      'status': status,
      'employee': {'_id': 'e1', 'firstName': 'Test', 'lastName': 'Worker', 'employeeId': 'EMP0001'},
    };

String _day(DateTime d) => d.toIso8601String().substring(0, 10);

http.Response _json(Object body) => http.Response(jsonEncode(body), 200, headers: {'content-type': 'application/json'});

void main() {
  group('leave models', () {
    test('half-day leave keeps its half and a fractional day count', () {
      final leave = LeaveRecord.fromJson(_leave('l1', status: 'pending', start: '2026-12-08', days: 0.5, halfDay: 'first'));
      expect(leave.totalDays, 0.5);
      expect(leave.halfDay, 'first');
    });

    test('own leave can be cancelled while pending, or approved and not started', () {
      final today = DateTime.utc(2026, 12, 10);
      LeaveRecord leave(String status, String start) => LeaveRecord.fromJson(_leave('l', status: status, start: start));
      expect(leave('pending', '2026-12-01').cancellableOn(today), isTrue);
      expect(leave('approved', '2026-12-11').cancellableOn(today), isTrue);
      expect(leave('approved', '2026-12-10').cancellableOn(today), isFalse);
      expect(leave('rejected', '2026-12-20').cancellableOn(today), isFalse);
    });

    test('own leaves page through the pagination the server sends', () {
      final page = MyLeaves.fromResponse({
        'data': {
          'employee': {'_id': 'e1', 'employeeId': 'EMP0001'},
          'leaves': [_leave('l1', status: 'approved', start: '2026-12-08')],
        },
        'pagination': {'page': 1, 'limit': 1, 'total': 3},
      });
      expect(page.hasMore, isTrue);
      expect(page.approved.single.id, 'l1');
    });

    test('a server without pagination is a single page', () {
      final page = MyLeaves.fromResponse({
        'data': {
          'employee': {'_id': 'e1', 'employeeId': 'EMP0001'},
          'leaves': [_leave('l1', status: 'approved', start: '2026-12-08')],
        },
      });
      expect(page.hasMore, isFalse);
    });

    test('balance per type: remaining excludes approved leave only', () {
      final balance = LeaveBalance.mapFromJson({
        'sick': {'used': 2.5, 'pending': 1, 'total': 12, 'carriedForward': 0},
        'unknown': {'used': 1, 'pending': 0, 'total': 1, 'carriedForward': 0},
      });
      expect(balance.keys, ['sick']);
      expect(balance['sick']!.remaining, 9.5);
    });

    test('preview lists the holidays and weekly offs left out', () {
      final preview = LeavePreview.fromJson({
        'totalDays': 3,
        'calendarDays': 5,
        'workingDays': 3,
        'weeklyOffs': 1,
        'holidays': [
          {'date': '2026-11-08', 'name': 'Diwali'},
        ],
        'excludesNonWorkingDays': true,
        'balance': {'used': 0, 'pending': 0, 'total': 21, 'carriedForward': 0},
      });
      expect(preview.totalDays, 3);
      expect(preview.holidays.single.name, 'Diwali');
      expect(preview.holidays.single.day, DateTime.utc(2026, 11, 8));
      expect(preview.balance!.remaining, 21);
    });

    test('optional holidays are not days off; public ones and weekly offs are', () {
      final month = WorkMonth.fromJson({
        'holidays': [
          {'date': '2026-12-25', 'name': 'Christmas', 'type': 'public'},
          {'date': '2026-12-24', 'name': 'Christmas Eve', 'type': 'optional'},
        ],
        'weeklyOffs': ['2026-12-06'],
      });
      expect(month.isOff(DateTime.utc(2026, 12, 25)), isTrue);
      expect(month.isOff(DateTime.utc(2026, 12, 24)), isFalse);
      expect(month.isOff(DateTime.utc(2026, 12, 6)), isTrue);
      expect(month.isOff(DateTime.utc(2026, 12, 7)), isFalse);
    });
  });

  group('team and notifications', () {
    test('team board separates people away from people still expected', () {
      final board = TeamBoard.fromJson({
        'records': <Object>[],
        'missing': [
          {'_id': 'e1', 'firstName': 'Asha', 'lastName': 'Patel', 'employeeId': 'EMP1'},
        ],
        'onLeave': [
          {'_id': 'e2', 'firstName': 'Ravi', 'leaveType': 'sick', 'halfDay': null},
        ],
        'off': [
          {'_id': 'e3', 'firstName': 'Meena', 'reason': 'holiday', 'holiday': 'Diwali'},
        ],
        'totalActive': 3,
      });
      expect(board.missing.single.id, 'e1');
      expect(board.onLeave.single.leaveType, 'sick');
      expect(board.off.single.holiday, 'Diwali');
      expect(board.expected, 1);
    });

    test('an older server without away lists still parses', () {
      final board = TeamBoard.fromJson({'records': <Object>[], 'missing': <Object>[], 'totalActive': 4});
      expect(board.onLeave, isEmpty);
      expect(board.expected, 4);
    });

    test('notifications carry what they are about', () {
      final n = AppNotification.fromJson({
        '_id': 'n1',
        'title': 'Leave request to review',
        'metadata': {'kind': 'leave', 'id': 'l1', 'review': true},
        'createdAt': '2026-12-06T04:00:00.000Z',
      });
      expect(n.kind, 'leave');
      expect(n.refId, 'l1');
      expect(n.forReview, isTrue);
      expect(AppNotification.fromJson({'_id': 'n2'}).kind, isNull);
    });

    test('announcements say whether they may be removed', () {
      expect(Announcement.fromJson({'_id': 'a', 'title': 't', 'body': 'b', 'canDelete': true}).canDelete, isTrue);
      expect(Announcement.fromJson({'_id': 'a', 'title': 't', 'body': 'b'}).canDelete, isFalse);
    });
  });

  test('bulk actions try every item and report each failure', () async {
    final seen = <String>[];
    final outcome = await runForEach(['a', 'b', 'c', 'd'], (id) async {
      seen.add(id);
      if (id == 'b') throw Exception('refused');
    });
    expect(seen, ['a', 'b', 'c', 'd']);
    expect(outcome.done, ['a', 'c', 'd']);
    expect(outcome.failed.keys, ['b']);
  });

  for (final code in ['en', 'hi', 'gu']) {
    final locale = Locale(code);
    final l10n = lookupAppLocalizations(locale);

    testWidgets('leave screen shows the balance and cancels only cancellable leave in $code', (tester) async {
      final now = DateTime.now();
      final future = _day(now.add(const Duration(days: 10)));
      final past = _day(now.subtract(const Duration(days: 10)));
      final client = MockClient((request) async {
        final path = request.url.path;
        if (path.endsWith('/leaves/me/balance')) {
          return _json({
            'success': true,
            'data': {
              'sick': {'used': 2, 'pending': 0.5, 'total': 12, 'carriedForward': 0},
            },
          });
        }
        if (path.endsWith('/leaves/me')) {
          return _json({
            'success': true,
            'data': {
              'employee': {'_id': 'e1', 'employeeId': 'EMP0001'},
              'leaves': [
                _leave('l1', status: 'approved', start: future),
                _leave('l2', status: 'approved', start: past),
                _leave('l3', status: 'pending', start: future, days: 0.5, halfDay: 'second'),
              ],
            },
            'pagination': {'page': 1, 'limit': 50, 'total': 3},
          });
        }
        return http.Response('{}', 404);
      });
      await tester.pumpWidget(harness(locale, const LeaveScreen(), httpClient: client));
      await tester.pumpAndSettle();
      expect(find.text(l10n.leaveBalanceTitle), findsOneWidget);
      expect(find.text(l10n.leaveBalanceLeft('10', '12')), findsOneWidget);
      expect(find.text(l10n.cancelLeave), findsNWidgets(2));
      expect(find.textContaining(l10n.halfDaySecondLabel), findsOneWidget);
      expect(tester.takeException(), isNull);
    });

    testWidgets('team today lists who is away and offers marking in $code', (tester) async {
      final client = MockClient((request) async {
        if (request.url.path.endsWith('/attendance/team-today')) {
          return _json({
            'success': true,
            'data': {
              'records': [
                {
                  '_id': 'a1',
                  'employee': {'_id': 'e9', 'firstName': 'Kiran', 'lastName': 'Shah', 'employeeId': 'EMP9'},
                  'date': '2026-12-06T18:30:00.000Z',
                  'checkIn': '2026-12-07T03:30:00.000Z',
                  'totalHours': 0,
                  'status': 'present',
                  'approvalStatus': 'pending',
                },
              ],
              'missing': [
                {'_id': 'e1', 'firstName': 'Asha', 'lastName': 'Patel', 'employeeId': 'EMP1'},
              ],
              'onLeave': [
                {'_id': 'e2', 'firstName': 'Ravi', 'lastName': 'Rao', 'leaveType': 'sick'},
              ],
              'off': [
                {'_id': 'e3', 'firstName': 'Meena', 'lastName': 'Joshi', 'reason': 'weekly_off'},
              ],
              'totalActive': 4,
            },
          });
        }
        return http.Response('{}', 404);
      });
      await tester.pumpWidget(harness(locale, const Scaffold(body: TeamTodayView()), httpClient: client));
      await tester.pumpAndSettle();
      expect(find.text(l10n.markAttendance), findsOneWidget);
      expect(find.text(l10n.correctAttendance), findsOneWidget);
      await tester.scrollUntilVisible(find.text(l10n.teamWeeklyOff), 200);
      expect(find.text(l10n.teamOnLeave), findsOneWidget);
      expect(find.text(l10n.teamOff), findsOneWidget);
      expect(tester.takeException(), isNull);
    });

    testWidgets('bulk approve sends the selected ids once in $code', (tester) async {
      final client = MockClient((request) async {
        if (request.url.path.endsWith('/leaves/pending')) {
          return _json({
            'success': true,
            'data': [
              _leave('l1', status: 'pending', start: '2026-12-20'),
              _leave('l2', status: 'pending', start: '2026-12-21', end: '2026-12-22', days: 2),
            ],
            'pagination': {'page': 1, 'limit': 50, 'total': 2},
          });
        }
        return http.Response('{}', 404);
      });
      final decided = <List<String>>[];
      await tester.pumpWidget(
        harness(
          locale,
          Scaffold(
            body: Builder(
              builder: (context) => ReviewQueue<LeaveRecord>(
                load: (page) async => Paged(
                  items: [
                    LeaveRecord.fromJson(_leave('l1', status: 'pending', start: '2026-12-20')),
                    LeaveRecord.fromJson(_leave('l2', status: 'pending', start: '2026-12-21')),
                  ],
                  page: 1,
                  total: 2,
                  limit: 50,
                ),
                idOf: (leave) => leave.id,
                decideOne: (leave, {required approve, reason}) async {},
                decideMany: (ids, {required approve, reason}) async {
                  decided.add(ids);
                  return BulkOutcome(done: ids, failed: const {});
                },
                itemBuilder: (context, leave, state) => Card(child: ReviewButtons(state: state)),
                emptyIcon: Icons.task_alt,
                emptyText: l10n.noLeaveToReview,
                approvedText: l10n.leaveApproved,
                rejectedText: l10n.leaveRejected,
              ),
            ),
          ),
          httpClient: client,
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text(l10n.selectForBulk));
      await tester.pumpAndSettle();
      await tester.tap(find.byType(Checkbox).first);
      await tester.pumpAndSettle();
      final approveAll = find.text(l10n.approveSelected(2));
      expect(approveAll, findsOneWidget);
      await tester.tap(approveAll);
      await tester.tap(approveAll, warnIfMissed: false);
      await tester.pumpAndSettle();
      expect(decided, [
        ['l1', 'l2'],
      ]);
      expect(find.text(l10n.noLeaveToReview), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  }

  testWidgets('leave approvals tab renders its own empty text', (tester) async {
    final client = MockClient((request) async {
      if (request.url.path.endsWith('/leaves/pending')) {
        return _json({'success': true, 'data': <Object>[], 'pagination': {'page': 1, 'limit': 50, 'total': 0}});
      }
      return http.Response('{}', 404);
    });
    const locale = Locale('en');
    await tester.pumpWidget(harness(locale, const Scaffold(body: LeaveApprovalsView()), httpClient: client));
    await tester.pumpAndSettle();
    expect(find.text(lookupAppLocalizations(locale).noLeaveToReview), findsOneWidget);
  });
}
