import 'dart:convert';
import 'dart:io';
import 'dart:math' as math;

import 'package:flutter/widgets.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// A random id made on the phone's first launch and kept in the keystore, sent as X-Device-Id on
/// every request. The server locks each account to one phone by it; reinstalling the app makes a new one.
class DeviceId {
  static const _key = 'ray_site.device_id';
  static String? _value;

  /// Unsaved for this run only when the keystore could not be read at startup.
  static String get value => _value ??= _generate();

  /// Called once at startup, before any request.
  static Future<void> load({FlutterSecureStorage storage = const FlutterSecureStorage()}) async {
    final saved = await storage.read(key: _key);
    if (saved != null && saved.isNotEmpty) {
      _value = saved;
      return;
    }
    final fresh = _generate();
    await storage.write(key: _key, value: fresh);
    _value = fresh;
  }

  /// 32 hex characters.
  static String _generate() {
    final random = math.Random.secure();
    return [for (var i = 0; i < 16; i++) random.nextInt(256).toRadixString(16).padLeft(2, '0')].join();
  }
}

/// Same payload shape as rayapp, which the backend binds sessions to.
/// Screen size is orientation-independent so rotating the phone does not look like a device change.
class DeviceFingerprint {
  static String generate() {
    final size = WidgetsBinding.instance.platformDispatcher.views.first.physicalSize;
    final shortSide = math.min(size.width, size.height).toInt();
    final longSide = math.max(size.width, size.height).toInt();
    final fingerprint = {
      'screenResolution': '${shortSide}x$longSide',
      'timezone': DateTime.now().timeZoneOffset.inHours.toString(),
      'platform': Platform.operatingSystem,
      'colorDepth': '24',
      'deviceMemory': '4',
      'hardwareConcurrency': Platform.numberOfProcessors.toString(),
    };
    return base64Encode(utf8.encode(jsonEncode(fingerprint)));
  }
}
