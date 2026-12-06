import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:flutter_timezone/flutter_timezone.dart';
import 'package:timezone/data/latest_all.dart' as tz_data;
import 'package:timezone/timezone.dart' as tz;

import '../config/work_rules.dart';

/// Local notifications only: nothing is sent to a server. Site staff have no fixed hours, so the
/// check-out reminder follows each person's own check-in, and the daily check-in reminder is opt-in.
class ReminderService {
  static const _checkInId = 1;
  static const _checkOutId = 2;

  final FlutterLocalNotificationsPlugin _plugin = FlutterLocalNotificationsPlugin();

  static const _details = NotificationDetails(
    android: AndroidNotificationDetails(
      'attendance_reminders',
      'Attendance reminders',
      channelDescription: 'Check-in and check-out reminders',
      importance: Importance.high,
      priority: Priority.high,
    ),
    iOS: DarwinNotificationDetails(),
  );

  Future<void> init() async {
    tz_data.initializeTimeZones();
    final zone = await FlutterTimezone.getLocalTimezone();
    tz.setLocalLocation(tz.getLocation(zone.identifier));
    await _plugin.initialize(
      settings: const InitializationSettings(
        android: AndroidInitializationSettings('@mipmap/ic_launcher'),
        iOS: DarwinInitializationSettings(
          requestAlertPermission: false,
          requestBadgePermission: false,
          requestSoundPermission: false,
        ),
      ),
    );
  }

  /// Android 13+ and iOS ask the user; returns whether notifications may be shown.
  Future<bool> requestPermission() async {
    final android = _plugin.resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>();
    if (android != null) return await android.requestNotificationsPermission() ?? false;
    final ios = _plugin.resolvePlatformSpecificImplementation<IOSFlutterLocalNotificationsPlugin>();
    if (ios != null) return await ios.requestPermissions(alert: true, sound: true) ?? false;
    return false;
  }

  /// "Still checked in?" [checkoutReminderAfter] after [checkIn]; replaces any earlier one.
  Future<void> scheduleCheckout({required DateTime checkIn, required String title, required String body}) async {
    final at = checkIn.add(checkoutReminderAfter);
    if (!at.isAfter(DateTime.now())) return cancelCheckout();
    await _plugin.zonedSchedule(
      id: _checkOutId,
      scheduledDate: tz.TZDateTime.from(at, tz.local),
      notificationDetails: _details,
      androidScheduleMode: AndroidScheduleMode.inexactAllowWhileIdle,
      title: title,
      body: body,
    );
  }

  Future<void> cancelCheckout() => _plugin.cancel(id: _checkOutId);

  /// Repeats daily at [minuteOfDay]. With [skipToday] (already checked in) the first one is tomorrow.
  Future<void> scheduleDailyCheckIn({
    required int minuteOfDay,
    required bool skipToday,
    required String title,
    required String body,
  }) async {
    final now = tz.TZDateTime.now(tz.local);
    var next = tz.TZDateTime(tz.local, now.year, now.month, now.day, minuteOfDay ~/ 60, minuteOfDay % 60);
    if (skipToday || !next.isAfter(now)) next = next.add(const Duration(days: 1));
    await _plugin.zonedSchedule(
      id: _checkInId,
      scheduledDate: next,
      notificationDetails: _details,
      androidScheduleMode: AndroidScheduleMode.inexactAllowWhileIdle,
      matchDateTimeComponents: DateTimeComponents.time,
      title: title,
      body: body,
    );
  }

  Future<void> cancelDailyCheckIn() => _plugin.cancel(id: _checkInId);

  /// Immediate phone notification, e.g. for a new in-app notification.
  Future<void> showNow({required int id, required String title, required String body}) =>
      _plugin.show(id: id, title: title, body: body, notificationDetails: _details);
}
