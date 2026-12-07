import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';

/// Uncaught errors kept on the phone, so a field problem can be shared with support (Profile >
/// Share error log). There is no crash-reporting service; nothing leaves the phone unless the
/// person shares the file. Holds no tokens or form contents: only the error and the top of its stack.
class ErrorLog {
  ErrorLog._();

  static const _maxBytes = 200 * 1024;
  static const _stackLines = 8;
  static Future<File>? _file;

  static Future<File> _logFile() => _file ??= () async {
        final dir = await getApplicationSupportDirectory();
        return File('${dir.path}/error_log.txt');
      }();

  /// Appends one error; keeps the newest part of the log within [_maxBytes]. Never throws.
  static Future<void> record(Object error, StackTrace? stack) async {
    try {
      final file = await _logFile();
      final top = (stack?.toString() ?? '').split('\n').take(_stackLines).join('\n');
      await file.writeAsString('${DateTime.now().toIso8601String()}  $error\n$top\n\n', mode: FileMode.append, flush: true);
      final length = await file.length();
      if (length > _maxBytes) {
        final bytes = await file.readAsBytes();
        await file.writeAsBytes(bytes.sublist(bytes.length - _maxBytes ~/ 2), flush: true);
      }
    } on Object catch (e) {
      if (kDebugMode) debugPrint('Could not write the error log: $e');
    }
  }

  static Future<bool> hasEntries() async {
    try {
      final file = await _logFile();
      return await file.exists() && await file.length() > 0;
    } on Object {
      return false;
    }
  }

  /// Opens the share sheet with the log file; false when there is nothing to share.
  static Future<bool> share() async {
    if (!await hasEntries()) return false;
    final file = await _logFile();
    await SharePlus.instance.share(
      ShareParams(files: [XFile(file.path, mimeType: 'text/plain')], text: 'Ray Site error log'),
    );
    return true;
  }
}
