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

  /// Project a check-in's hours are booked to; null for office attendance.
  final String? projectId;

  /// Set on an extra site photo: the id of the check-in/out it belongs to (this entry's own id is
  /// the photo's). Such an entry waits until that mark has reached the server.
  final String? extraOf;

  /// File name of the stamped photo in the queue's private folder; null when there is none.
  final String? photoFile;

  /// The check-in/out itself reached the server; only the photo is left to upload.
  final bool markSent;

  /// Failed attempts so far, and when the next automatic attempt may run.
  final int attempts;
  final DateTime? retryAt;

  /// Set when the server refused the mark: it is no longer sent automatically and waits for the
  /// user to send it as a manual request or discard it.
  final String? refusedReason;

  const QueuedMark({
    required this.id,
    required this.kind,
    required this.capturedAt,
    required this.location,
    this.projectId,
    this.extraOf,
    this.photoFile,
    this.markSent = false,
    this.attempts = 0,
    this.retryAt,
    this.refusedReason,
  });

  bool get needsAction => refusedReason != null;

  static const _firstRetry = Duration(seconds: 30);
  static const _maxRetry = Duration(minutes: 15);

  factory QueuedMark.fromJson(Map<String, dynamic> json) => QueuedMark(
        id: json['id'] as String,
        kind: MarkKind.values.byName(json['kind'] as String),
        capturedAt: DateTime.parse(json['capturedAt'] as String).toLocal(),
        location: AttendanceLocation.fromJson(json['location'] as Map<String, dynamic>),
        projectId: json['projectId'] as String?,
        extraOf: json['extraOf'] as String?,
        photoFile: json['photoFile'] as String?,
        markSent: json['markSent'] == true,
        attempts: (json['attempts'] as num?)?.toInt() ?? 0,
        retryAt: json['retryAt'] == null ? null : DateTime.parse(json['retryAt'] as String).toLocal(),
        refusedReason: json['refusedReason'] as String?,
      );

  Map<String, dynamic> toJson() => {
        'id': id,
        'kind': kind.name,
        'capturedAt': capturedAt.toUtc().toIso8601String(),
        'location': location.toRequestJson(),
        'projectId': ?projectId,
        'extraOf': ?extraOf,
        'photoFile': ?photoFile,
        if (markSent) 'markSent': true,
        if (attempts > 0) 'attempts': attempts,
        if (retryAt != null) 'retryAt': retryAt!.toUtc().toIso8601String(),
        'refusedReason': ?refusedReason,
      };

  QueuedMark _copy({
    String? photoFile,
    bool? markSent,
    required int attempts,
    required DateTime? retryAt,
    String? refusedReason,
  }) =>
      QueuedMark(
        id: id,
        kind: kind,
        capturedAt: capturedAt,
        location: location,
        projectId: projectId,
        extraOf: extraOf,
        photoFile: photoFile ?? this.photoFile,
        markSent: markSent ?? this.markSent,
        attempts: attempts,
        retryAt: retryAt,
        refusedReason: refusedReason ?? this.refusedReason,
      );

  QueuedMark withPhoto(String file) => _copy(photoFile: file, attempts: attempts, retryAt: retryAt);

  /// The mark reached the server; the photo is next, with a fresh retry count.
  QueuedMark sent() => _copy(markSent: true, attempts: 0, retryAt: null);

  /// The server refused the mark; it waits for the user instead of being retried.
  QueuedMark refused(String reason) => _copy(attempts: attempts, retryAt: null, refusedReason: reason);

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

  /// Days sent as manual attendance requests because their marks reached the server after 24 hours.
  final int requested;

  /// Marks the server refused that now wait for the user (see [OfflineQueue.needsAction]).
  final int needsAction;

  /// Server messages for photos it refused; those photos are dropped.
  final List<String> rejectedPhotos;

  const SyncOutcome({this.synced = 0, this.requested = 0, this.needsAction = 0, this.rejectedPhotos = const []});
}

/// Per-user queue persisted on the phone, so entries survive app restarts and are never sent
/// under a different account that signs in on the same phone. Photos waiting to upload are kept in
/// the app's private support folder, which, unlike the cache, is not cleared on sign-out.
class OfflineQueue extends ChangeNotifier {
  OfflineQueue({Future<Directory> Function()? photoRoot}) : _photoRoot = photoRoot ?? getApplicationSupportDirectory;

  /// The server's code for an offline mark older than its 24-hour limit.
  static const tooOldCode = 'CAPTURED_TOO_OLD';

  final Future<Directory> Function() _photoRoot;
  List<QueuedMark> _items = [];
  String? _userId;
  bool _syncing = false;

  List<QueuedMark> get items => List.unmodifiable(_items);

  Iterable<QueuedMark> get _active => _items.where((m) => !m.needsAction);

  /// Check-ins/outs the server has not received yet and that are still sent automatically.
  Iterable<QueuedMark> get unsentMarks => _active.where((m) => !m.markSent);

  /// Photos whose check-in/out the server already has.
  Iterable<QueuedMark> get photosOnly => _active.where((m) => m.markSent);

  /// Marks the server refused; each waits for the user to send it as a request or discard it.
  Iterable<QueuedMark> get needsAction => _items.where((m) => m.needsAction);

  /// When the next automatic attempt is due; null when nothing is waiting on a retry.
  DateTime? get retryAt {
    DateTime? earliest;
    for (final m in _active) {
      final at = m.retryAt;
      if (at != null && (earliest == null || at.isBefore(earliest))) earliest = at;
    }
    return earliest;
  }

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

  /// Keeps the stamped [jpeg] for upload with [mark]: joins that entry while the mark itself is still
  /// queued, otherwise queues the photo alone for a mark the server already has.
  Future<void> addPhoto(QueuedMark mark, Uint8List jpeg, {String extension = 'jpg'}) async {
    final name = '${mark.id}.$extension';
    final file = await _photoFile(name);
    await file.parent.create(recursive: true);
    await file.writeAsBytes(jpeg, flush: true);
    final queued = _items.any((m) => m.id == mark.id);
    _items = queued
        ? [for (final m in _items) m.id == mark.id ? m.withPhoto(name) : m]
        : [..._items, mark.withPhoto(name).sent()];
    await _save();
  }

  /// Queues one more site photo for [mark]; it uploads once the mark is on the server.
  Future<void> addExtraPhoto(QueuedMark mark, Uint8List bytes, {String extension = 'jpg'}) async {
    final id = AttendanceService.newRequestId();
    final name = '$id.$extension';
    final file = await _photoFile(name);
    await file.parent.create(recursive: true);
    await file.writeAsBytes(bytes, flush: true);
    _items = [
      ..._items,
      QueuedMark(
        id: id,
        kind: mark.kind,
        capturedAt: DateTime.now(),
        location: mark.location,
        extraOf: mark.id,
        photoFile: name,
        markSent: true,
      ),
    ];
    await _save();
  }

  /// Removes entries the user has dealt with (sent as a request, or chose to discard).
  Future<void> dismiss(Iterable<String> ids) async {
    for (final id in ids.toList()) {
      await _remove(id);
    }
  }

  /// Sends what is due. Marks go strictly oldest first, so a check-out never overtakes its
  /// check-in; a mark worth retrying holds back the marks after it. Photos follow, each on its own
  /// schedule, so a slow upload never holds back attendance. A mark refused for being older than
  /// 24 hours is sent as a manual request instead; any other refusal waits for the user. Unless
  /// [force]d, nothing is sent before its backoff runs out.
  Future<SyncOutcome> sync(AttendanceService attendance, {bool force = false}) async {
    if (_syncing || _active.isEmpty) return const SyncOutcome();
    _syncing = true;
    var synced = 0;
    var requested = 0;
    var parked = 0;
    var photosUploaded = false;
    final rejectedPhotos = <String>[];
    final now = DateTime.now();
    bool due(QueuedMark m) => force || m.retryAt == null || !m.retryAt!.isAfter(now);
    try {
      for (final entry in unsentMarks.toList()) {
        if (_find(entry.id)?.markSent != false || _find(entry.id)?.needsAction == true) continue;
        if (!due(entry)) break;
        try {
          await attendance.mark(
            entry.kind,
            entry.location,
            requestId: entry.id,
            capturedAt: entry.capturedAt,
            projectId: entry.projectId,
          );
          synced++;
          // The photo may have been attached while the mark was on its way.
          final current = _find(entry.id);
          if (current?.photoFile != null) {
            await _replace(current!.sent());
          } else {
            await _remove(entry.id);
          }
        } on Object catch (error) {
          // A session that could not be refreshed: the user is being signed out; try again after sign-in.
          if (error is ApiException && error.statusCode == 401) return _outcome(synced, requested, parked, rejectedPhotos);
          if (isTransientFailure(error)) {
            await _replace((_find(entry.id) ?? entry).retryLater(error, DateTime.now()));
            break;
          }
          if (error is ApiException && error.code == tooOldCode && await _sendAsRequest(attendance, entry)) {
            requested++;
            continue;
          }
          await _replace((_find(entry.id) ?? entry).refused(error is ApiException ? error.message : '$error'));
          parked++;
        }
      }

      for (final entry in photosOnly.toList()) {
        if (!due(entry)) continue;
        // An extra photo needs its check-in/out on the server first
        final parent = entry.extraOf == null ? null : _find(entry.extraOf!);
        if (parent != null && !parent.markSent) continue;
        try {
          final photo = entry.photoFile == null ? null : await _photoFile(entry.photoFile!);
          if (photo != null && await photo.exists()) {
            if (entry.extraOf != null) {
              await attendance.uploadSitePhoto(photo.path, markId: entry.extraOf!, photoId: entry.id);
            } else {
              await attendance.uploadPhoto(photo.path, requestId: entry.id);
            }
            photosUploaded = true;
          }
          await _remove(entry.id);
        } on Object catch (error) {
          if (error is ApiException && error.statusCode == 401) break;
          if (isTransientFailure(error)) {
            await _replace((_find(entry.id) ?? entry).retryLater(error, DateTime.now()));
            continue;
          }
          rejectedPhotos.add(error is ApiException ? error.message : '$error');
          await _remove(entry.id);
        }
      }
    } finally {
      _syncing = false;
      // Open screens show the new photos.
      if (photosUploaded) attendance.revision.value++;
    }
    return _outcome(synced, requested, parked, rejectedPhotos);
  }

  SyncOutcome _outcome(int synced, int requested, int parked, List<String> rejectedPhotos) =>
      SyncOutcome(synced: synced, requested: requested, needsAction: parked, rejectedPhotos: rejectedPhotos);

  /// Sends [entry]'s day as a manual attendance request: the check-in time, and the check-out time
  /// when that mark is queued too. Both entries leave the queue on success. A check-out without its
  /// check-in cannot form a request, and is left for the user.
  Future<bool> _sendAsRequest(AttendanceService attendance, QueuedMark entry) async {
    final sameDay = _items.where((m) => !m.markSent && m.isOn(entry.capturedAt)).toList();
    QueuedMark? checkIn;
    QueuedMark? checkOut;
    for (final m in sameDay) {
      if (m.kind == MarkKind.checkIn) checkIn ??= m;
      if (m.kind == MarkKind.checkOut) checkOut ??= m;
    }
    if (checkIn == null) return false;
    try {
      await attendance.request(
        day: DateTime(checkIn.capturedAt.year, checkIn.capturedAt.month, checkIn.capturedAt.day),
        checkIn: checkIn.capturedAt,
        checkOut: checkOut != null && checkOut.capturedAt.isAfter(checkIn.capturedAt) ? checkOut.capturedAt : null,
        status: 'present',
        notes: 'Marked offline in the Ray Site app; it reached the server after 24 hours, so it was sent as a request.',
        projectId: checkIn.projectId,
      );
    } on Object catch (error) {
      if (kDebugMode) debugPrint('Could not send an expired mark as a request: $error');
      return false;
    }
    await dismiss([checkIn.id, if (checkOut != null) checkOut.id]);
    return true;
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
