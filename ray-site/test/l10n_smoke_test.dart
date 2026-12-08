import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:ray_site/app_scope.dart';
import 'package:ray_site/config/theme.dart';
import 'package:ray_site/l10n/l10n.dart';
import 'package:ray_site/models/attendance_record.dart';
import 'package:ray_site/models/site_records.dart';
import 'package:ray_site/screens/announcements_screen.dart';
import 'package:ray_site/screens/incidents_screen.dart';
import 'package:ray_site/screens/login_screen.dart';
import 'package:ray_site/screens/material_requests_screen.dart';
import 'package:ray_site/services/account_service.dart';
import 'package:ray_site/services/api_client.dart';
import 'package:ray_site/services/attendance_service.dart';
import 'package:ray_site/services/leave_service.dart';
import 'package:ray_site/services/location_service.dart';
import 'package:ray_site/services/notification_service.dart';
import 'package:ray_site/services/offline_queue.dart';
import 'package:ray_site/services/push_service.dart';
import 'package:ray_site/services/camera_recovery.dart';
import 'package:ray_site/services/join_service.dart';
import 'package:ray_site/services/reminder_service.dart';
import 'package:ray_site/services/report_service.dart';
import 'package:ray_site/services/session.dart';
import 'package:ray_site/services/settings.dart';
import 'package:ray_site/services/site_requests_service.dart';
import 'package:ray_site/services/team_service.dart';
import 'package:ray_site/services/timesheet_service.dart';
import 'package:ray_site/widgets/month_calendar.dart';

/// [httpClient] answers the app's API calls (e.g. a MockClient serving fixtures).
Widget harness(Locale locale, Widget child, {http.Client? httpClient}) {
  final session = Session();
  final api = ApiClient(session, httpClient: httpClient);
  final reminders = ReminderService();
  final notifications = NotificationService(api, reminders);
  return AppScope(
    session: session,
    settings: Settings(),
    api: api,
    attendance: AttendanceService(api),
    leaves: LeaveService(api),
    reports: ReportService(api),
    account: AccountService(api),
    team: TeamService(api),
    siteRequests: SiteRequestsService(api),
    notifications: notifications,
    push: PushService(api, notifications, reminders),
    location: LocationService(),
    offlineQueue: OfflineQueue(),
    reminders: reminders,
    cameraRecovery: CameraRecovery(),
    timesheets: TimesheetService(api),
    join: JoinService(api),
    child: MaterialApp(
      theme: AppTheme.light(),
      locale: locale,
      supportedLocales: AppLocalizations.supportedLocales,
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      home: child,
    ),
  );
}

final material = MaterialRequest.fromJson({
  '_id': 'm1',
  'requestedBy': {'name': 'Test User'},
  'project': {'name': 'Test Project'},
  'items': [
    {'name': 'Cement bags', 'quantity': 20, 'unit': 'bags'},
    {'name': 'TMT bar 12mm', 'quantity': 50.5, 'unit': 'pcs'},
  ],
  'neededBy': '2026-12-10T00:00:00.000Z',
  'priority': 'urgent',
  'status': 'approved',
  'decidedBy': {'name': 'Test Manager'},
  'decisionNote': 'Dispatching tomorrow',
  'createdAt': '2026-12-06T04:30:00.000Z',
});

final incident = SafetyIncident.fromJson({
  '_id': 'i1',
  'reportedBy': {'name': 'Test User'},
  'category': 'near_miss',
  'severity': 'critical',
  'description': 'Loose scaffolding plank on level 2 near the north stair.',
  'occurredAt': '2026-12-06T05:00:00.000Z',
  'location': {'lat': 23.0225, 'lng': 72.5714, 'accuracy': 9, 'address': 'Gate 2, Test Road'},
  'status': 'acknowledged',
  'acknowledgedBy': {'name': 'Test Leader'},
});

final announcement = Announcement.fromJson({
  '_id': 'a1',
  'title': 'Safety drill at 4 PM',
  'body': 'All site staff assemble at the main gate.',
  'audience': 'team',
  'teamLeader': {'name': 'Test Leader'},
  'createdBy': {'name': 'Test Manager'},
  'createdAt': '2026-12-06T04:00:00.000Z',
});

void main() {
  for (final code in ['en', 'hi', 'gu']) {
    final locale = Locale(code);
    final l10n = lookupAppLocalizations(locale);

    testWidgets('login screen renders in $code', (tester) async {
      await tester.pumpWidget(harness(locale, const LoginScreen()));
      await tester.pumpAndSettle();
      // Email + password only (phone sign-in is turned off), with the way in for new staff
      expect(find.text(l10n.email), findsOneWidget);
      expect(find.text(l10n.password), findsOneWidget);
      expect(find.text(l10n.signIn), findsOneWidget);
      expect(find.text(l10n.joinButton), findsOneWidget);
      expect(find.text(l10n.sendCode), findsNothing);
      expect(tester.takeException(), isNull);
    });

    testWidgets('month calendar renders in $code', (tester) async {
      final record = AttendanceRecord.fromJson({
        '_id': 'a',
        'date': '2026-12-01T00:00:00.000Z',
        'checkIn': '2026-12-01T03:30:00.000Z',
        'checkOut': '2026-12-01T13:00:00.000Z',
        'totalHours': 9.5,
        'status': 'late',
        'approvalStatus': 'pending',
        'capturedOffline': true,
      });
      await tester.pumpWidget(
        harness(
          locale,
          Scaffold(
            body: SingleChildScrollView(
              child: Column(
                children: [
                  MonthCalendar(
                    month: DateTime(2026, 12),
                    records: [record],
                    leaves: const [],
                    selected: DateTime.utc(2026, 12, 1),
                    onDayTap: (_) {},
                  ),
                  const CalendarLegend(),
                ],
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('31'), findsOneWidget);
      expect(find.text('9.5h'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });

    testWidgets('request, safety and announcement cards render in $code', (tester) async {
      await tester.pumpWidget(
        harness(
          locale,
          Scaffold(
            body: ListView(
              children: [
                MaterialRequestCard(request: material, showRequester: true),
                IncidentCard(incident: incident, showReporter: true),
                AnnouncementCard(item: announcement),
              ],
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('20 bags Cement bags'), findsOneWidget);
      expect(find.text('50.5 pcs TMT bar 12mm'), findsOneWidget);
      expect(find.text(l10n.urgent), findsOneWidget);
      expect(find.text(l10n.sevCritical), findsOneWidget);
      expect(find.text(l10n.audienceTeamOf('Test Leader')), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  }
}
