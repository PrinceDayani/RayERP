import 'package:flutter/foundation.dart';

class ApiConfig {
  // Override per build: flutter run --dart-define=API_BASE_URL=http://192.168.1.20:5000/api
  // Debug default targets the backend on the host machine from the Android emulator.
  static const String baseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: kReleaseMode
        ? 'https://api.rayinfra.in/api'
        : 'http://10.0.2.2:5000/api',
  );

  // Public pages of the RayERP website, readable without signing in
  static const String _webUrl = 'https://erp.rayinfra.in';
  static const String privacyUrl = '$_webUrl/privacy';
  static const String termsUrl = '$_webUrl/terms';
  static const String supportUrl = '$_webUrl/support';
  static const String accountDeletionUrl = '$_webUrl/account-deletion';

  static const Duration timeout = Duration(seconds: 30);
}
