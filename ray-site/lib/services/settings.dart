import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// On-device preferences. The app language is for the whole phone; reminder choices belong to the
/// signed-in person (see [useAccount]), so on a shared phone each person keeps their own.
class Settings extends ChangeNotifier {
  static const supportedLanguages = ['en', 'hi', 'gu'];
  static const _languageKey = 'ray_site.language';
  static const _checkoutReminder = 'reminder.checkout';
  static const _checkinReminder = 'reminder.checkin';
  static const _checkinMinute = 'reminder.checkin_minute';
  static const _notificationsAsked = 'notifications_asked';

  /// `system` follows the phone's language; otherwise one of [supportedLanguages].
  String languageCode = 'system';
  bool checkoutReminder = false;
  bool checkinReminder = false;
  int checkinMinuteOfDay = 9 * 60;

  /// Whether the app has already asked this person to allow notifications.
  bool notificationsAsked = false;

  String? _account;

  Locale? get locale => languageCode == 'system' ? null : Locale(languageCode);

  TimeOfDay get checkinTime => TimeOfDay(hour: checkinMinuteOfDay ~/ 60, minute: checkinMinuteOfDay % 60);

  /// [accountId] is the signed-in user's id, if a session was restored.
  Future<void> load({String? accountId}) async {
    final prefs = await SharedPreferences.getInstance();
    languageCode = prefs.getString(_languageKey) ?? 'system';
    _account = accountId;
    _readAccount(prefs);
  }

  /// Switches to [accountId]'s reminder choices (null when signed out). A person's first use falls
  /// back to the choices this phone had before they were kept per person.
  Future<void> useAccount(String? accountId) async {
    if (accountId == _account) return;
    final prefs = await SharedPreferences.getInstance();
    _account = accountId;
    _readAccount(prefs);
    notifyListeners();
  }

  String _key(String name) => _account == null ? 'ray_site.$name' : 'ray_site.account.$_account.$name';

  void _readAccount(SharedPreferences prefs) {
    bool? flag(String name) => prefs.getBool(_key(name)) ?? prefs.getBool('ray_site.$name');
    checkoutReminder = flag(_checkoutReminder) ?? false;
    checkinReminder = flag(_checkinReminder) ?? false;
    checkinMinuteOfDay = prefs.getInt(_key(_checkinMinute)) ?? prefs.getInt('ray_site.$_checkinMinute') ?? 9 * 60;
    notificationsAsked = prefs.getBool(_key(_notificationsAsked)) ?? false;
  }

  Future<void> update({
    String? language,
    bool? checkout,
    bool? checkin,
    TimeOfDay? checkinAt,
    bool? askedForNotifications,
  }) async {
    final prefs = await SharedPreferences.getInstance();
    if (language != null) {
      languageCode = language;
      await prefs.setString(_languageKey, language);
    }
    if (checkout != null) {
      checkoutReminder = checkout;
      await prefs.setBool(_key(_checkoutReminder), checkout);
    }
    if (checkin != null) {
      checkinReminder = checkin;
      await prefs.setBool(_key(_checkinReminder), checkin);
    }
    if (checkinAt != null) {
      checkinMinuteOfDay = checkinAt.hour * 60 + checkinAt.minute;
      await prefs.setInt(_key(_checkinMinute), checkinMinuteOfDay);
    }
    if (askedForNotifications != null) {
      notificationsAsked = askedForNotifications;
      await prefs.setBool(_key(_notificationsAsked), askedForNotifications);
    }
    notifyListeners();
  }
}
