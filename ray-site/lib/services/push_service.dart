import 'dart:async';

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';

import 'api_client.dart';
import 'error_log.dart';
import 'notification_service.dart';
import 'phone_auth.dart';
import 'reminder_service.dart';

/// Push messages from the server (Firebase Cloud Messaging), so notifications reach the phone while
/// the app is closed. Off unless the build was given the Firebase values, as for SMS sign-in; the
/// one-minute polling in [NotificationService] keeps running either way.
class PushService {
  PushService(this._api, this._notifications, this._reminders);

  static bool get available =>
      PhoneAuth.available && firebaseOptions.appId.isNotEmpty && firebaseOptions.messagingSenderId.isNotEmpty;

  final ApiClient _api;
  final NotificationService _notifications;
  final ReminderService _reminders;
  final _subscriptions = <StreamSubscription<Object?>>[];

  /// This phone's token as registered for the signed-in person.
  String? _token;

  /// For the signed-in person: opens the screen of a push the app was launched from, asks to show
  /// notifications and registers this phone. [onOpen] gets the data of a tapped push.
  Future<void> start({required void Function(Map<String, dynamic> data) onOpen}) async {
    if (!available) return;
    try {
      await ensureFirebase();
      final messaging = FirebaseMessaging.instance;
      await _cancelSubscriptions();
      _subscriptions.addAll([
        // Registration tokens, not the newer installation ids: the server sends to tokens (pushSender.ts).
        // ignore: deprecated_member_use
        messaging.onTokenRefresh.listen(_register),
        FirebaseMessaging.onMessage.listen(_showInApp),
        FirebaseMessaging.onMessageOpenedApp.listen((message) => onOpen(message.data)),
      ]);
      final initial = await messaging.getInitialMessage();
      if (initial != null) onOpen(initial.data);
      await _reminders.createAlertsChannel();
      await _reminders.requestPermission();
      // ignore: deprecated_member_use
      final token = await messaging.getToken();
      if (token != null) await _register(token);
    } on Object catch (error, stack) {
      // No push on this phone (no Play services, offline): polling still brings notifications.
      unawaited(ErrorLog.record(error, stack));
    }
  }

  Future<void> _register(String token) async {
    try {
      await _api.post('/push/token', {'token': token, 'platform': 'android'});
      _token = token;
      _notifications.pushActive = true;
    } on Exception {
      // Offline: the next launch or token refresh registers it.
    }
  }

  void _showInApp(RemoteMessage message) {
    final notification = message.notification;
    if (notification == null) return;
    unawaited(_notifications.showPush(title: notification.title ?? '', body: notification.body ?? ''));
  }

  /// Before the server session ends (it must still be valid): the server stops pushing to this phone.
  Future<void> unregister() async {
    final token = _token;
    if (token == null) return;
    try {
      await _api.delete('/push/token', {'token': token}).timeout(const Duration(seconds: 10));
    } on Exception {
      // stop() deletes the token itself; the server drops it at its next send.
    }
  }

  /// At sign-out or when the session ends: this phone's token is deleted, so the next person on it
  /// gets none of the previous one's notifications.
  Future<void> stop() async {
    _token = null;
    _notifications.pushActive = false;
    await _cancelSubscriptions();
    if (!available || Firebase.apps.isEmpty) return;
    try {
      // ignore: deprecated_member_use
      await FirebaseMessaging.instance.deleteToken();
    } on Object catch (error, stack) {
      unawaited(ErrorLog.record(error, stack));
    }
  }

  Future<void> _cancelSubscriptions() async {
    final subscriptions = [..._subscriptions];
    _subscriptions.clear();
    await Future.wait(subscriptions.map((subscription) => subscription.cancel()));
  }
}
