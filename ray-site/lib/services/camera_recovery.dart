import 'dart:convert';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:image_picker/image_picker.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// What an interrupted camera session was for, and the photo Android handed back for it.
class RecoveredPhoto {
  /// Null when the camera session was interrupted but no photo came back.
  final XFile? photo;
  final Map<String, dynamic> context;

  const RecoveredPhoto({required this.photo, required this.context});
}

/// On low-memory phones Android often closes the app while the camera is open. The photo is then
/// delivered at the next launch, once, through ImagePicker.retrieveLostData. Screens call
/// [remember] with what the photo is for just before opening the camera and [forget] once they are
/// done; at launch [init] collects any lost photo, and the screen that asked for it [claim]s it.
class CameraRecovery {
  static const _key = 'ray_site.camera_session';

  String? _purpose;
  Map<String, dynamic> _context = const {};
  XFile? _photo;

  Future<void> init() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_key);
    if (raw == null) return;
    try {
      final saved = jsonDecode(raw) as Map<String, dynamic>;
      _purpose = saved['purpose'] as String;
      _context = (saved['context'] as Map<String, dynamic>?) ?? const {};
    } on Object catch (error) {
      if (kDebugMode) debugPrint('Discarding unreadable camera session: $error');
      await prefs.remove(_key);
      return;
    }
    if (!Platform.isAndroid) return;
    try {
      final lost = await ImagePicker().retrieveLostData();
      if (!lost.isEmpty) _photo = lost.file;
    } on Object catch (error) {
      if (kDebugMode) debugPrint('Could not retrieve a lost camera photo: $error');
    }
  }

  /// Records what the next camera photo is for; [context] must be JSON-encodable.
  Future<void> remember(String purpose, Map<String, dynamic> context) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_key, jsonEncode({'purpose': purpose, 'context': context}));
  }

  /// The camera session finished normally (or was abandoned); nothing to recover.
  Future<void> forget() async {
    _purpose = null;
    _context = const {};
    _photo = null;
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_key);
  }

  /// The interrupted session for [purpose], if there is one. It stays claimable until [forget].
  RecoveredPhoto? claim(String purpose) =>
      _purpose == purpose ? RecoveredPhoto(photo: _photo, context: _context) : null;
}
