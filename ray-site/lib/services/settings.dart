import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// On-device preferences: app language and reminder choices.
class Settings extends ChangeNotifier {
  static const supportedLanguages = ['en', 'hi', 'gu'];
  static const _languageKey = 'ray_site.language';
  static const _checkoutReminderKey = 'ray_site.reminder.checkout';
  static const _checkinReminderKey = 'ray_site.reminder.checkin';
  static const _checkinMinuteKey = 'ray_site.reminder.checkin_minute';

  /// `system` follows the phone's language; otherwise one of [supportedLanguages].
  String languageCode = 'system';
  bool checkoutReminder = true;
  bool checkinReminder = false;
  int checkinMinuteOfDay = 9 * 60;

  Locale? get locale => languageCode == 'system' ? null : Locale(languageCode);

  TimeOfDay get checkinTime => TimeOfDay(hour: checkinMinuteOfDay ~/ 60, minute: checkinMinuteOfDay % 60);

  Future<void> load() async {
    final prefs = await SharedPreferences.getInstance();
    languageCode = prefs.getString(_languageKey) ?? 'system';
    checkoutReminder = prefs.getBool(_checkoutReminderKey) ?? true;
    checkinReminder = prefs.getBool(_checkinReminderKey) ?? false;
    checkinMinuteOfDay = prefs.getInt(_checkinMinuteKey) ?? 9 * 60;
  }

  Future<void> update({String? language, bool? checkout, bool? checkin, TimeOfDay? checkinAt}) async {
    final prefs = await SharedPreferences.getInstance();
    if (language != null) {
      languageCode = language;
      await prefs.setString(_languageKey, language);
    }
    if (checkout != null) {
      checkoutReminder = checkout;
      await prefs.setBool(_checkoutReminderKey, checkout);
    }
    if (checkin != null) {
      checkinReminder = checkin;
      await prefs.setBool(_checkinReminderKey, checkin);
    }
    if (checkinAt != null) {
      checkinMinuteOfDay = checkinAt.hour * 60 + checkinAt.minute;
      await prefs.setInt(_checkinMinuteKey, checkinMinuteOfDay);
    }
    notifyListeners();
  }
}
