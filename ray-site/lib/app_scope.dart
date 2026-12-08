import 'package:flutter/material.dart';

import 'services/account_service.dart';
import 'services/api_client.dart';
import 'services/attendance_service.dart';
import 'services/camera_recovery.dart';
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

/// App-wide services, created once in main() and looked up from any widget.
class AppScope extends InheritedWidget {
  const AppScope({
    super.key,
    required this.session,
    required this.settings,
    required this.api,
    required this.attendance,
    required this.leaves,
    required this.reports,
    required this.account,
    required this.team,
    required this.siteRequests,
    required this.notifications,
    required this.push,
    required this.location,
    required this.offlineQueue,
    required this.reminders,
    required this.cameraRecovery,
    required this.timesheets,
    required this.join,
    required super.child,
  });

  final Session session;
  final Settings settings;
  final ApiClient api;
  final AttendanceService attendance;
  final LeaveService leaves;
  final ReportService reports;
  final AccountService account;
  final TeamService team;
  final SiteRequestsService siteRequests;
  final NotificationService notifications;
  final PushService push;
  final LocationService location;
  final OfflineQueue offlineQueue;
  final ReminderService reminders;
  final CameraRecovery cameraRecovery;
  final TimesheetService timesheets;
  final JoinService join;

  /// Survives route changes (e.g. sign-out replacing the home screen), so messages still show.
  static final messengerKey = GlobalKey<ScaffoldMessengerState>();

  static AppScope of(BuildContext context) {
    final scope = context.getInheritedWidgetOfExactType<AppScope>();
    assert(scope != null, 'AppScope is missing above this widget');
    return scope!;
  }

  static void showMessage(String message) {
    messengerKey.currentState
      ?..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(message)));
  }

  @override
  bool updateShouldNotify(AppScope oldWidget) => false;
}
