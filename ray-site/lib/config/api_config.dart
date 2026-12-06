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

  static const Duration timeout = Duration(seconds: 30);
}
