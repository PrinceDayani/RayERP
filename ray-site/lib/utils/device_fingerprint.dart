import 'dart:convert';
import 'dart:io';
import 'dart:math' as math;

import 'package:flutter/services.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import '../services/error_log.dart';

/// The phone's id, sent as X-Device-Id on every request; the server locks each account to one phone
/// by it. On Android it comes from ANDROID_ID, so reinstalling the app keeps it. Only when that is
/// unavailable is a random id made and kept in the keystore, which a reinstall loses.
class DeviceId {
  static const _key = 'ray_site.device_id';
  static const _channel = MethodChannel('ray_site/device');
  static String? _value;
  static String? _previous;

  /// Unsaved for this run only when the keystore could not be read at startup.
  static String get value => _value ??= _generate();

  /// The random id an earlier version saved, sent alongside so the server can move an account
  /// locked to it over to the stable id.
  static Map<String, String> get headers => {
        'X-Device-Id': value,
        'X-Previous-Device-Id': ?_previous,
      };

  /// Called once at startup, before any request.
  static Future<void> load({FlutterSecureStorage storage = const FlutterSecureStorage()}) async {
    final saved = await storage.read(key: _key);
    final stable = await _stableId();
    if (stable != null && stable.isNotEmpty) {
      _value = stable;
      _previous = saved != null && saved.isNotEmpty && saved != stable ? saved : null;
      return;
    }
    if (saved != null && saved.isNotEmpty) {
      _value = saved;
      return;
    }
    final fresh = _generate();
    await storage.write(key: _key, value: fresh);
    _value = fresh;
  }

  /// 64 hex characters from MainActivity, or null off Android or when the phone does not give one.
  static Future<String?> _stableId() async {
    if (!Platform.isAndroid) return null;
    try {
      return await _channel.invokeMethod<String>('stableId');
    } on PlatformException catch (error, stack) {
      // The saved random id is used instead, as in earlier versions.
      await ErrorLog.record(error, stack);
      return null;
    }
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
