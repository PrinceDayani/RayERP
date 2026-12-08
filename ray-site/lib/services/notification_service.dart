import 'dart:async';

import 'package:flutter/widgets.dart';

import '../models/site_records.dart';
import 'api_client.dart';
import 'leave_service.dart';
import 'reminder_service.dart';

/// In-app notifications (approvals, requests, safety, announcements) from the RayERP notification
/// centre. While the app is in the foreground it checks every minute, and again whenever it comes
/// back; nothing runs in the background. New items also raise a phone notification. Delivery while
/// the app is closed comes from push messages (PushService) when the build has Firebase; this
/// polling stays on either way.
class NotificationService {
  NotificationService(this._api, this._reminders) {
    // The check-in reminder stays quiet on the signed-in person's days off.
    _reminders.offDays ??= WorkCalendar.of(_api).daysOff;
  }

  static const _pollEvery = Duration(minutes: 1);
  static const _alertId = 100;
  static const pageSize = 30;

  final ApiClient _api;
  final ReminderService _reminders;

  final ValueNotifier<int> unread = ValueNotifier(0);

  /// Set while this phone is registered for push: what arrived while the app was away was already
  /// shown by Android, so coming back only updates the badge.
  bool pushActive = false;

  AppLifecycleListener? _lifecycle;
  Timer? _timer;
  int? _lastSeen;
  Future<void>? _refreshing;

  /// Starts polling for the signed-in person; polling pauses while the app is in the background.
  void start() {
    _lifecycle?.dispose();
    _lifecycle = AppLifecycleListener(onShow: _resume, onHide: _pause);
    _poll();
  }

  void _resume() {
    if (pushActive) _lastSeen = null;
    _poll();
  }

  /// A push that arrived while the app is open: Android does not show those, so it is shown here
  /// and the badge updated without showing it a second time.
  Future<void> showPush({required String title, required String body}) async {
    await _reminders.showNow(id: _alertId, title: title, body: body);
    _lastSeen = null;
    await refresh();
  }

  /// At sign-out: stops polling and forgets the person's badge and working calendar.
  void stop() {
    _lifecycle?.dispose();
    _lifecycle = null;
    _pause();
    _lastSeen = null;
    unread.value = 0;
    WorkCalendar.of(_api).clear();
  }

  void _poll() {
    _timer?.cancel();
    _timer = Timer.periodic(_pollEvery, (_) => refresh());
    refresh();
  }

  void _pause() {
    _timer?.cancel();
    _timer = null;
  }

  /// Updates the unread badge; if the count grew, shows the newest notification on the phone.
  /// Calls made while one is running share it.
  Future<void> refresh() => _refreshing ??= _refresh().whenComplete(() => _refreshing = null);

  Future<void> _refresh() async {
    try {
      final data = await _api.get('/notifications/unread-count') as Map<String, dynamic>;
      final count = (data['count'] as num).toInt();
      final previous = _lastSeen;
      _lastSeen = count;
      unread.value = count;
      if (previous != null && count > previous) {
        final latest = (await list(limit: 1)).items;
        if (latest.isNotEmpty && !latest.first.read) {
          await _reminders.showNow(id: _alertId, title: latest.first.title, body: latest.first.message);
        }
      }
    } on Exception {
      // Offline or signed out: keep the last badge; the next tick or resume tries again.
    }
  }

  /// One page of notifications, newest first.
  Future<Paged<AppNotification>> list({int page = 1, int limit = pageSize}) async {
    final data = await _api.get('/notifications', query: {'page': '$page', 'limit': '$limit'}) as Map<String, dynamic>;
    return Paged.fromResponse(data, AppNotification.fromJson);
  }

  Future<void> markRead(String id) async {
    await _api.patch('/notifications/$id/read');
    if (unread.value > 0) unread.value--;
    _lastSeen = unread.value;
  }

  Future<void> markAllRead() async {
    await _api.patch('/notifications/mark-all-read');
    unread.value = 0;
    _lastSeen = 0;
  }
}
