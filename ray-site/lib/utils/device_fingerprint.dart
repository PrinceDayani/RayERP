import 'dart:convert';
import 'dart:io';
import 'dart:math' as math;

import 'package:flutter/widgets.dart';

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
