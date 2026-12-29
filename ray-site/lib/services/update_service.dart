import 'dart:async';
import 'dart:io';

import 'package:flutter/services.dart';
import 'package:http/http.dart' as http;
import 'package:path_provider/path_provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../config/api_config.dart';
import 'api_client.dart';

/// A newer published version of the app, as GET /app-releases/ray-site/latest returns it.
class AppUpdate {
  const AppUpdate({
    required this.version,
    required this.build,
    required this.notes,
    required this.size,
    required this.sha256,
    required this.path,
  });

  factory AppUpdate.fromJson(Map<String, dynamic> json) => AppUpdate(
        version: json['version'] as String,
        build: (json['build'] as num).toInt(),
        notes: json['notes'] as String?,
        size: (json['size'] as num).toInt(),
        sha256: json['sha256'] as String,
        path: json['path'] as String,
      );

  final String version;
  final int build;
  final String? notes;
  final int size;
  final String sha256;

  /// Server path of the APK for this phone's CPU type.
  final String path;
}

/// Full releases published to the server are offered here and never forced: "Later" hides one for
/// a day. Smaller changes reach phones without a prompt as Shorebird patches.
class UpdateService {
  UpdateService(this._api);

  final ApiClient _api;

  // Implemented in MainActivity
  static const _channel = MethodChannel('ray_site/update');
  static const _snoozedKey = 'ray_site.update.snoozed';
  static const _snooze = Duration(days: 1);
  static const _checkEvery = Duration(hours: 6);
  static const _stallTimeout = Duration(seconds: 60);

  DateTime? _lastCheck;

  /// The update to offer, or null when the app is up to date, the update was snoozed, or the
  /// server was asked recently. Throws when offline.
  Future<AppUpdate?> check() async {
    if (!Platform.isAndroid) return null;
    final now = DateTime.now();
    if (_lastCheck != null && now.difference(_lastCheck!) < _checkEvery) return null;
    _lastCheck = now;

    final info = await _channel.invokeMapMethod<String, Object?>('info');
    // Google Play updates its own copies of the app
    if (info?['selfUpdate'] == false) return null;
    final current = (info?['build'] as num?)?.toInt() ?? 0;
    final abi = info?['abi'] as String?;
    final reply = await _api.get('/app-releases/ray-site/latest', query: {'abi': ?abi});
    final data = reply is Map<String, dynamic> ? reply['data'] : null;
    if (data is! Map<String, dynamic>) return null;
    final update = AppUpdate.fromJson(data);
    if (update.build <= current) return null;

    final snoozed = (await SharedPreferences.getInstance()).getString(_snoozedKey)?.split(':');
    if (snoozed != null && snoozed.length == 2 && int.tryParse(snoozed[0]) == update.build) {
      final at = DateTime.fromMillisecondsSinceEpoch(int.tryParse(snoozed[1]) ?? 0);
      if (now.difference(at) < _snooze) return null;
    }
    return update;
  }

  /// Hides [update] for a day.
  Future<void> snooze(AppUpdate update) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_snoozedKey, '${update.build}:${DateTime.now().millisecondsSinceEpoch}');
  }

  /// True when Android lets this app install updates. When not, opens the setting that allows it.
  Future<bool> canInstall() async => await _channel.invokeMethod<bool>('canInstall') ?? false;

  /// Downloads the APK (reporting progress from 0 to 1), checks it against the published
  /// checksum and opens Android's installer. False when the download did not match.
  Future<bool> install(AppUpdate update, {required void Function(double progress) onProgress}) async {
    final dir = Directory('${(await getTemporaryDirectory()).path}/updates');
    // Earlier downloads are not needed again
    if (await dir.exists()) await dir.delete(recursive: true);
    await dir.create(recursive: true);
    final file = File('${dir.path}/ray-site-${update.build}.apk');

    final client = http.Client();
    try {
      final response = await client.send(http.Request('GET', Uri.parse(ApiConfig.baseUrl).resolve(update.path)));
      if (response.statusCode != 200) {
        throw HttpException('Update download failed with status ${response.statusCode}');
      }
      final total = response.contentLength ?? update.size;
      var received = 0;
      final sink = file.openWrite();
      try {
        await for (final chunk in response.stream.timeout(_stallTimeout)) {
          sink.add(chunk);
          received += chunk.length;
          if (total > 0) onProgress(received / total);
        }
      } finally {
        await sink.close();
      }
    } finally {
      client.close();
    }

    final outcome = await _channel.invokeMethod<String>('install', {'path': file.path, 'sha256': update.sha256});
    return outcome == 'started';
  }
}
