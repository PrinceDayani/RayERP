import 'dart:convert';
import 'dart:io';
import 'dart:math' show min, pow;

import 'package:flutter/foundation.dart';
import 'package:path_provider/path_provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../models/attendance_record.dart';
import '../utils/errors.dart';
import 'api_client.dart';
import 'attendance_service.dart';

/// A check-in/out waiting to reach the server with its original time, and/or the stamped photo that
/// goes with it.
class QueuedMark {
  /// Also the Idempotency-Key the mark and its photo are sent with.
  final String id;
  final MarkKind kind;
  final DateTime capturedAt;
  final AttendanceLocation location;

  /// File name of the stamped photo in the queue's private folder; null when there is none.
  final String? photoFile;

  /// The check-in/out itself reached the server; only the photo is left to upload.
  final bool markSent;

  /// Failed attempts so far, and when the next automatic attempt may run.
  final int attempts;
  final DateTime? retryAt;

  const QueuedMark({
    required this.id,
    required this.kind,
    required this.capturedAt,
    required this.location,
    this.photoFile,
    this.markSent = false,
    this.attempts = 0,
    this.retryAt,
  });

  static const _firstRetry = Duration(seconds: 30);
  static const _maxRetry = Duration(minutes: 15);

  factory QueuedMark.fromJson(Map<String, dynamic> json) => QueuedMark(
        id: json['id'] as String,
        kind: MarkKind.values.byName(json['kind'] as String),
        capturedAt: DateTime.parse(json['capturedAt'] as String).toLocal(),
        location: AttendanceLocation.fromJson(json['location'] as Map<String, dynamic>),
        photoFile: json['photoFile'] as String?,
        markSent: json['markSent'] == true,
        attempts: (json['attempts'] as num?)?.toInt() ?? 0,
        retryAt: json['retryAt'] == null ? null : DateTime.parse(json['retryAt'] as String).toLocal(),
      );

  Map<String, dynamic> toJson() => {
        'id': id,
        'kind': kind.name,
        'capturedAt': capturedAt.toUtc().toIso8601String(),
        'location': location.toRequestJson(),
        'photoFile': ?photoFile,
        if (markSent) 'markSent': true,
        if (attempts > 0) 'attempts': attempts,
        if (retryAt != null) 'retryAt': retryAt!.toUtc().toIso8601String(),
      };

  QueuedMark _copy({String? photoFile, bool? markSent, required int attempts, required DateTime? retryAt}) => QueuedMark(
        id: id,
        kind: kind,
        capturedAt: capturedAt,
        location: location,
        photoFile: photoFile ?? this.photoFile,
        markSent: markSent ?? this.markSent,
        attempts: attempts,
        retryAt: retryAt,
      );

  QueuedMark withPhoto(String file) => _copy(photoFile: file, attempts: attempts, retryAt: retryAt);

  /// The mark reached the server; the photo is next, with a fresh retry count.
  QueuedMark sent() => _copy(markSent: true, attempts: 0, retryAt: null);

  /// Waits 30 s, doubling after each further failure up to 15 min, or longer if the server asked
  /// for it (Retry-After).
  QueuedMark retryLater(Object error, DateTime now) {
    final backoff = _firstRetry * pow(2, min(attempts, 5));
    final capped = backoff > _maxRetry ? _maxRetry : backoff;
    final asked = error is ApiException ? error.retryAfter : null;
    return _copy(attempts: attempts + 1, retryAt: now.add(asked != null && asked > capped ? asked : capped));
  }

  bool isOn(DateTime localDay) =>
      capturedAt.year == localDay.year && capturedAt.month == localDay.month && capturedAt.day == localDay.day;
}

class SyncOutcome {
  /// Check-ins/outs that reached the server.
  final int synced;

  /// Server messages for entries it refused (e.g. older than 24 h); those entries are dropped.
  final List<String> rejected;

  const SyncOutcome({this.synced = 0, this.rejected = const []});
}

/// Per-user queue persisted on the phone, so entries survive app restarts and are never sent
/// under a different account that signs in on the same phone. Photos waiting to upload are kept in
/// the app's private support folder, which, unlike the cache, is not cleared on sign-out.
class OfflineQueue extends ChangeNotifier {
  OfflineQueue({Future<Directory> Function()? photoRoot}) : _photoRoot = photoRoot ?? getApplicationSupportDirectory;

  final Future<Directory> Function() _photoRoot;
  List<QueuedMark> _items = [];
  String? _userId;
  bool _syncing = false;

  List<QueuedMark> get items => List.unmodifiable(_items);

  /// Check-ins/outs the server has not received yet.
  Iterable<QueuedMark> get unsentMarks => _items.where((m) => !m.markSent);

  /// Photos whose check-in/out the server already has.
  Iterable<QueuedMark> get photosOnly => _items.where((m) => m.markSent);

  /// When the next automatic attempt may run; null when it may run now (or nothing is queued).
  DateTime? get retryAt => _items.isEmpty ? null : _items.first.retryAt;

  String get _key => 'ray_site.offline_queue.$_userId';

  Future<void> loadFor(String userId) async {
    _userId = userId;
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_key);
    _items = raw == null
        ? []
        : (jsonDecode(raw) as List).map((e) => QueuedMark.fromJson(e as Map<String, dynamic>)).toList();
    notifyListeners();
  }

  Future<void> add(QueuedMark mark) async {
    _items = [..._items, mark];
    await _save();
  }

  /// Keeps the stamped [png] for upload with [mark]: joins that entry while the mark itself is still
  /// queued, otherwise queues the photo alone for a mark the server already has.
  Future<void> addPhoto(QueuedMark mark, Uint8List png) async {
    final name = '${mark.id}.png';
    final file = await _photoFile(name);
    await file.parent.create(recursive: true);
    await file.writeAsBytes(png, flush: true);
    final queued = _items.any((m) => m.id == mark.id);
    _items = queued
        ? [for (final m in _items) m.id == mark.id ? m.withPhoto(name) : m]
        : [..._items, mark.withPhoto(name).sent()];
    await _save();
  }

  /// Sends entries oldest first: the mark, then its photo. A failure worth retrying (no connection,
  /// timeout, rate limit, server error) keeps the entry and backs off; the server refusing an entry
  /// drops it and reports why. Unless [force]d, nothing is sent before the backoff runs out.
  Future<SyncOutcome> sync(AttendanceService attendance, {bool force = false}) async {
    if (_syncing || _items.isEmpty) return const SyncOutcome();
    if (!force && (retryAt?.isAfter(DateTime.now()) ?? false)) return const SyncOutcome();
    _syncing = true;
    var synced = 0;
    final rejected = <String>[];
    try {
      while (_items.isNotEmpty) {
        final entry = _items.first;
        try {
          if (!entry.markSent) {
            await attendance.mark(entry.kind, entry.location, requestId: entry.id, capturedAt: entry.capturedAt);
            synced++;
            // The photo may have been attached while the mark was on its way.
            final current = _find(entry.id);
            if (current?.photoFile != null) {
              await _replace(current!.sent());
            } else {
              await _remove(entry.id);
            }
            continue;
          }
          final photo = entry.photoFile == null ? null : await _photoFile(entry.photoFile!);
          if (photo != null && await photo.exists()) {
            await attendance.uploadPhoto(photo.path, requestId: entry.id);
          }
          await _remove(entry.id);
        } on Exception catch (error) {
          // A session that could not be refreshed: the user is being signed out; try again after sign-in.
          if (error is ApiException && error.statusCode == 401) break;
          if (isTransientFailure(error)) {
            await _replace((_find(entry.id) ?? entry).retryLater(error, DateTime.now()));
            break;
          }
          if (error is! ApiException) rethrow;
          rejected.add(error.message);
          await _remove(entry.id);
        }
      }
    } finally {
      _syncing = false;
    }
    return SyncOutcome(synced: synced, rejected: rejected);
  }

  QueuedMark? _find(String id) {
    for (final m in _items) {
      if (m.id == id) return m;
    }
    return null;
  }

  Future<void> _replace(QueuedMark mark) async {
    _items = [for (final m in _items) m.id == mark.id ? mark : m];
    await _save();
  }

  Future<void> _remove(String id) async {
    final photoFile = _find(id)?.photoFile;
    _items = _items.where((m) => m.id != id).toList();
    await _save();
    if (photoFile == null) return;
    final file = await _photoFile(photoFile);
    try {
      if (await file.exists()) await file.delete();
    } on FileSystemException catch (error) {
      if (kDebugMode) debugPrint('Could not delete queued photo ${file.path}: $error');
    }
  }

  Future<File> _photoFile(String name) async => File('${(await _photoRoot()).path}/attendance_photos/$name');

  Future<void> _save() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_key, jsonEncode([for (final m in _items) m.toJson()]));
    notifyListeners();
  }
}
