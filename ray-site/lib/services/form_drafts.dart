import 'dart:convert';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:path_provider/path_provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../models/attendance_record.dart';
import 'attendance_service.dart';

/// A photo taken for a form, kept with the form's draft until the form is sent.
class DraftPhoto {
  final File file;

  /// When the camera returned the photo, and where the phone was then; null when no GPS fix could
  /// be had (the stamp then says the location is unavailable).
  final DateTime takenAt;
  final AttendanceLocation? location;

  const DraftPhoto({required this.file, required this.takenAt, this.location});

  DraftPhoto withLocation(AttendanceLocation? location) => DraftPhoto(file: file, takenAt: takenAt, location: location);
}

/// Unsent DPR and incident forms, saved per user so they survive going back, an app restart or
/// Android closing the app while the camera is open. Photos are copied into the app's private
/// support folder (not the cache, which is cleared on sign-out and under storage pressure).
class FormDrafts {
  FormDrafts({Future<Directory> Function()? root}) : _root = root ?? getApplicationSupportDirectory;

  final Future<Directory> Function() _root;

  static String _key(String userId, String form) => 'ray_site.draft.$userId.$form';

  Future<Directory> _folder(String userId) async => Directory('${(await _root()).path}/form_drafts/$userId');

  Future<Map<String, dynamic>?> load(String userId, String form) async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_key(userId, form));
    if (raw == null) return null;
    try {
      return jsonDecode(raw) as Map<String, dynamic>;
    } on FormatException catch (error) {
      if (kDebugMode) debugPrint('Discarding unreadable $form draft: $error');
      await prefs.remove(_key(userId, form));
      return null;
    }
  }

  Future<void> save(String userId, String form, Map<String, dynamic> draft) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_key(userId, form), jsonEncode(draft));
  }

  /// Forgets the draft and deletes its [photos].
  Future<void> clear(String userId, String form, Iterable<DraftPhoto> photos) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_key(userId, form));
    for (final photo in photos) {
      await discardPhoto(photo);
    }
  }

  /// Copies the camera's photo at [sourcePath] into the drafts folder.
  Future<DraftPhoto> keepPhoto(String userId, String sourcePath, DateTime takenAt) async {
    final folder = await _folder(userId);
    await folder.create(recursive: true);
    final dot = sourcePath.lastIndexOf('.');
    final extension = dot > sourcePath.lastIndexOf(Platform.pathSeparator) ? sourcePath.substring(dot) : '.jpg';
    final copy = await File(sourcePath).copy('${folder.path}/${AttendanceService.newRequestId()}$extension');
    return DraftPhoto(file: copy, takenAt: takenAt);
  }

  Future<void> discardPhoto(DraftPhoto photo) async {
    try {
      if (await photo.file.exists()) await photo.file.delete();
    } on FileSystemException catch (error) {
      if (kDebugMode) debugPrint('Could not delete draft photo ${photo.file.path}: $error');
    }
  }

  /// Draft JSON for [photo]: the file name only, since the app folder's path can change on update.
  static Map<String, dynamic> photoToJson(DraftPhoto photo) => {
        'name': photo.file.uri.pathSegments.last,
        'takenAt': photo.takenAt.toUtc().toIso8601String(),
        'location': ?photo.location?.toRequestJson(),
      };

  /// The draft's photos whose files are still there.
  Future<List<DraftPhoto>> photosFromJson(String userId, dynamic raw) async {
    if (raw is! List) return [];
    final folder = await _folder(userId);
    final photos = <DraftPhoto>[];
    for (final entry in raw.whereType<Map<String, dynamic>>()) {
      final name = entry['name'];
      final takenAt = DateTime.tryParse('${entry['takenAt']}');
      final location = entry['location'];
      if (name is! String || name.contains('/') || name.contains(r'\') || takenAt == null) continue;
      final file = File('${folder.path}/$name');
      if (!await file.exists()) continue;
      photos.add(DraftPhoto(
        file: file,
        takenAt: takenAt.toLocal(),
        location: location is Map<String, dynamic> ? AttendanceLocation.fromJson(location) : null,
      ));
    }
    return photos;
  }
}
