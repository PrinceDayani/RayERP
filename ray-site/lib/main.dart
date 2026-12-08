import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart' show Intl;

import 'app_scope.dart';
import 'config/theme.dart';
import 'l10n/l10n.dart';
import 'screens/home_shell.dart';
import 'screens/login_screen.dart';
import 'services/account_service.dart';
import 'services/api_client.dart';
import 'services/attendance_service.dart';
import 'services/camera_recovery.dart';
import 'services/error_log.dart';
import 'services/join_service.dart';
import 'services/leave_service.dart';
import 'services/location_service.dart';
import 'services/notification_service.dart';
import 'services/offline_queue.dart';
import 'services/push_service.dart';
import 'services/reminder_service.dart';
import 'services/report_service.dart';
import 'services/session.dart';
import 'services/settings.dart';
import 'services/site_requests_service.dart';
import 'services/team_service.dart';
import 'services/timesheet_service.dart';
import 'utils/device_fingerprint.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  // No crash-reporting service: uncaught errors go to an on-phone log (Profile > Share error log)
  // and are printed in debug builds; they never close the app.
  FlutterError.onError = (details) {
    if (kDebugMode) FlutterError.dumpErrorToConsole(details);
    unawaited(ErrorLog.record(details.exception, details.stack));
  };
  PlatformDispatcher.instance.onError = (error, stack) {
    if (kDebugMode) debugPrint('Uncaught error: $error\n$stack');
    unawaited(ErrorLog.record(error, stack));
    return true;
  };

  final session = Session();
  final settings = Settings();
  final reminders = ReminderService();
  final cameraRecovery = CameraRecovery();
  await Future.wait([
    session.restore().then((_) => settings.load(accountId: session.user?.id)),
    _guarded('reminders', reminders.init),
    // On failure requests carry an id made for this run only.
    _guarded('device id', DeviceId.load),
    cameraRecovery.init(),
  ]);
  // Also covers a sign-out whose clean-up was cut short by the app closing.
  if (!session.isSignedIn) unawaited(deleteSessionFiles());
  final api = ApiClient(session);
  final notifications = NotificationService(api, reminders);
  runApp(
    AppScope(
      session: session,
      settings: settings,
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
      cameraRecovery: cameraRecovery,
      timesheets: TimesheetService(api),
      join: JoinService(api),
      child: const RaySiteApp(),
    ),
  );
}

/// Startup steps whose failure must not keep the app on the splash screen.
Future<void> _guarded(String what, Future<void> Function() step) async {
  try {
    await step();
  } on Object catch (error) {
    if (kDebugMode) debugPrint('Startup step "$what" failed: $error');
  }
}

class RaySiteApp extends StatelessWidget {
  const RaySiteApp({super.key});

  @override
  Widget build(BuildContext context) {
    final settings = AppScope.of(context).settings;
    return ListenableBuilder(
      listenable: settings,
      builder: (context, _) => MaterialApp(
        onGenerateTitle: (context) => context.l10n.appTitle,
        debugShowCheckedModeBanner: false,
        theme: AppTheme.light(),
        locale: settings.locale,
        supportedLocales: AppLocalizations.supportedLocales,
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        scaffoldMessengerKey: AppScope.messengerKey,
        // Dates and month names follow the app language, not just the phone's.
        builder: (context, child) {
          Intl.defaultLocale = Localizations.localeOf(context).toLanguageTag();
          return child!;
        },
        home: const _AuthGate(),
      ),
    );
  }
}

/// Swaps between login and the app as the session changes. On sign-out or an expired session
/// it also pops any pushed screens and dialogs so the user lands on the login screen.
class _AuthGate extends StatefulWidget {
  const _AuthGate();

  @override
  State<_AuthGate> createState() => _AuthGateState();
}

class _AuthGateState extends State<_AuthGate> {
  late final Session _session = AppScope.of(context).session;

  @override
  void initState() {
    super.initState();
    _session.addListener(_onSessionChanged);
  }

  @override
  void dispose() {
    _session.removeListener(_onSessionChanged);
    super.dispose();
  }

  void _onSessionChanged() {
    final scope = AppScope.of(context);
    if (!_session.isSignedIn) {
      Navigator.of(context).popUntil((route) => route.isFirst);
      unawaited(deleteSessionFiles());
      // The next person on this phone must not get this person's reminders or settings
      unawaited(scope.reminders.cancelAll());
      // Nor their push messages: the token is deleted (the server copy was removed before sign-out)
      unawaited(scope.push.stop());
      unawaited(scope.settings.useAccount(null));
    } else {
      unawaited(scope.settings.useAccount(_session.user!.id));
    }
    setState(() {});
  }

  @override
  Widget build(BuildContext context) {
    return _session.isSignedIn ? HomeShell(key: ValueKey(_session.user!.id)) : const LoginScreen();
  }
}
