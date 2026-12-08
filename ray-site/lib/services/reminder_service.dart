import 'package:flutter/widgets.dart' show Locale;
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:flutter_timezone/flutter_timezone.dart';
import 'package:intl/intl.dart' show Intl;
import 'package:timezone/data/latest_all.dart' as tz_data;
import 'package:timezone/timezone.dart' as tz;

import '../config/work_rules.dart';
import '../l10n/app_localizations.dart';

/// Local notifications only: nothing is sent to a server. Site staff have no fixed hours, so the
/// check-out reminder follows each person's own check-in, and the check-in reminder is opt-in and
/// stays quiet on their days off.
///
/// Reminders and alerts (new approvals, decisions, announcements) use separate Android channels, so
/// people can silence one without the other. Push messages from the server use the alerts channel
/// too (backend utils/pushSender.ts and AndroidManifest.xml name it, so keep the ids in step). The
/// small icon is the launcher icon: the app has no monochrome notification icon yet, so Android
/// shows it as a plain silhouette.
class ReminderService {
  /// The daily repeating check-in reminder of earlier builds; cancelled whenever reminders change.
  static const _legacyCheckInId = 1;
  static const _checkOutId = 2;

  /// One-off check-in reminders for the coming [_checkInDays] days use ids from here.
  static const _checkInBaseId = 10;
  static const _checkInDays = 14;

  static const _remindersChannel = 'attendance_reminders';
  static const _alertsChannel = 'ray_alerts';

  final FlutterLocalNotificationsPlugin _plugin = FlutterLocalNotificationsPlugin();

  /// The signed-in person's days off (weekly offs, holidays, approved leave) among UTC calendar days
  /// [from]..[to]. Without it, or while it can't be loaded, every day gets a check-in reminder.
  Future<Set<DateTime>> Function(DateTime from, DateTime to)? offDays;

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

  /// Channel names are shown in the phone's settings, so they follow the app language
  /// (MaterialApp keeps [Intl.defaultLocale] in step with it).
  static AppLocalizations _l10n() {
    final code = (Intl.defaultLocale ?? 'en').split(RegExp('[-_]')).first;
    final supported = AppLocalizations.supportedLocales.any((locale) => locale.languageCode == code);
    return lookupAppLocalizations(Locale(supported ? code : 'en'));
  }

  /// `update` renames an existing channel when the app language changes.
  static NotificationDetails _details({required bool alert}) {
    final l10n = _l10n();
    return NotificationDetails(
      android: AndroidNotificationDetails(
        alert ? _alertsChannel : _remindersChannel,
        alert ? l10n.channelAlerts : l10n.channelReminders,
        channelDescription: alert ? l10n.channelAlertsDescription : l10n.channelRemindersDescription,
        channelAction: AndroidNotificationChannelAction.update,
        importance: Importance.high,
        priority: Priority.high,
      ),
      iOS: const DarwinNotificationDetails(),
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
      notificationDetails: _details(alert: false),
      androidScheduleMode: AndroidScheduleMode.inexactAllowWhileIdle,
      title: title,
      body: body,
    );
  }

  Future<void> cancelCheckout() => _plugin.cancel(id: _checkOutId);

  /// At [minuteOfDay] on each working day of the next two weeks: weekly offs, holidays and approved
  /// leave (see [offDays]) stay quiet. With [skipToday] (already checked in) the first one is
  /// tomorrow. Replaces any earlier schedule; the app renews it each time it reconciles reminders.
  Future<void> scheduleDailyCheckIn({
    required int minuteOfDay,
    required bool skipToday,
    required String title,
    required String body,
  }) async {
    await cancelDailyCheckIn();
    final now = tz.TZDateTime.now(tz.local);
    final today = DateTime.utc(now.year, now.month, now.day);
    var off = const <DateTime>{};
    final source = offDays;
    if (source != null) {
      try {
        off = await source(today, today.add(const Duration(days: _checkInDays - 1)));
      } on Exception {
        // Calendar unknown (e.g. offline): remind every day rather than miss a working day.
      }
    }
    final details = _details(alert: false);
    for (var i = 0; i < _checkInDays; i++) {
      final day = today.add(Duration(days: i));
      final at = tz.TZDateTime(tz.local, day.year, day.month, day.day, minuteOfDay ~/ 60, minuteOfDay % 60);
      if ((i == 0 && skipToday) || !at.isAfter(now) || off.contains(day)) continue;
      await _plugin.zonedSchedule(
        id: _checkInBaseId + i,
        scheduledDate: at,
        notificationDetails: details,
        androidScheduleMode: AndroidScheduleMode.inexactAllowWhileIdle,
        title: title,
        body: body,
      );
    }
  }

  Future<void> cancelDailyCheckIn() async {
    await _plugin.cancel(id: _legacyCheckInId);
    for (var i = 0; i < _checkInDays; i++) {
      await _plugin.cancel(id: _checkInBaseId + i);
    }
  }

  /// Everything this app scheduled or is showing. Call at sign-out (or when the session expires) so
  /// the next person on a shared phone gets none of the previous one's reminders.
  Future<void> cancelAll() => _plugin.cancelAll();

  /// Push messages that arrive while the app is closed are shown by Android itself on the alerts
  /// channel, which has to exist by then.
  Future<void> createAlertsChannel() async {
    final android = _plugin.resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>();
    final l10n = _l10n();
    await android?.createNotificationChannel(
      AndroidNotificationChannel(
        _alertsChannel,
        l10n.channelAlerts,
        description: l10n.channelAlertsDescription,
        importance: Importance.high,
      ),
    );
  }

  /// Immediate phone notification for a new in-app notification, on the alerts channel.
  Future<void> showNow({required int id, required String title, required String body}) =>
      _plugin.show(id: id, title: title, body: body, notificationDetails: _details(alert: true));
}
