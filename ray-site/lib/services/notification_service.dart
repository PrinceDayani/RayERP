import 'dart:async';

import 'package:flutter/foundation.dart';

import '../models/site_records.dart';
import 'api_client.dart';
import 'reminder_service.dart';

/// In-app notifications (approvals, requests, safety, announcements) from the RayERP notification
/// centre. While the app is open it checks every minute and on resume; new items also raise a phone
/// notification. Delivery while the app is closed needs Firebase Cloud Messaging (not set up).
class NotificationService {
  NotificationService(this._api, this._reminders);

  static const _pollEvery = Duration(minutes: 1);
  static const _alertId = 100;

  final ApiClient _api;
  final ReminderService _reminders;

  final ValueNotifier<int> unread = ValueNotifier(0);
  Timer? _timer;
  int? _lastSeen;

  void start() {
    _timer?.cancel();
    _timer = Timer.periodic(_pollEvery, (_) => refresh());
    refresh();
  }

  void stop() {
    _timer?.cancel();
    _timer = null;
    _lastSeen = null;
    unread.value = 0;
  }

  /// Updates the unread badge; if the count grew, shows the newest notification on the phone.
  Future<void> refresh() async {
    try {
      final data = await _api.get('/notifications/unread-count') as Map<String, dynamic>;
      final count = (data['count'] as num).toInt();
      final previous = _lastSeen;
      _lastSeen = count;
      unread.value = count;
      if (previous != null && count > previous) {
        final latest = await list(limit: 1);
        if (latest.isNotEmpty && !latest.first.read) {
          await _reminders.showNow(id: _alertId, title: latest.first.title, body: latest.first.message);
        }
      }
    } on Exception {
      // Offline or signed out: keep the last badge; the next tick or resume tries again.
    }
  }

  Future<List<AppNotification>> list({int limit = 50}) async {
    final data = await _api.get('/notifications', query: {'limit': '$limit'}) as Map<String, dynamic>;
    return (data['data'] as List).map((e) => AppNotification.fromJson(e as Map<String, dynamic>)).toList();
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
