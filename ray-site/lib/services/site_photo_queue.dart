import 'dart:convert';
import 'dart:io';
import 'dart:math' show min, pow;

import 'package:flutter/foundation.dart';
import 'package:path_provider/path_provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../models/attendance_record.dart';
import '../utils/errors.dart';
import 'api_client.dart';

enum SitePhotoTarget { report, incident }

/// A stamped photo of a daily report or safety incident waiting to reach the server.
class QueuedSitePhoto {
  /// Also the Idempotency-Key the photo is uploaded with.
  final String id;
  final SitePhotoTarget target;

  /// The report or incident the photo belongs to.
  final String recordId;

  /// The report's project (reports only; part of the upload URL).
  final String? projectId;

  /// File name of the JPEG in the queue's private folder.
  final String file;
  final DateTime takenAt;
  final AttendanceLocation? location;
  final int attempts;
  final DateTime? retryAt;

  /// The server refused the upload (e.g. the report already has 5 photos); kept, with the reason,
  /// until the user retries or dismisses it.
  final String? refusedReason;

  const QueuedSitePhoto({
    required this.id,
    required this.target,
    required this.recordId,
    this.projectId,
    required this.file,
    required this.takenAt,
    this.location,
    this.attempts = 0,
    this.retryAt,
    this.refusedReason,
  });

  static const _firstRetry = Duration(seconds: 30);
  static const _maxRetry = Duration(minutes: 15);

  factory QueuedSitePhoto.fromJson(Map<String, dynamic> json) {
    final location = json['location'];
    return QueuedSitePhoto(
      id: json['id'] as String,
      target: SitePhotoTarget.values.byName(json['target'] as String),
      recordId: json['recordId'] as String,
      projectId: json['projectId'] as String?,
      file: json['file'] as String,
      takenAt: DateTime.parse(json['takenAt'] as String).toLocal(),
      location: location is Map<String, dynamic> ? AttendanceLocation.fromJson(location) : null,
      attempts: (json['attempts'] as num?)?.toInt() ?? 0,
      retryAt: json['retryAt'] == null ? null : DateTime.parse(json['retryAt'] as String).toLocal(),
      refusedReason: json['refusedReason'] as String?,
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'target': target.name,
        'recordId': recordId,
        'projectId': ?projectId,
        'file': file,
        'takenAt': takenAt.toUtc().toIso8601String(),
        'location': ?location?.toRequestJson(),
        if (attempts > 0) 'attempts': attempts,
        if (retryAt != null) 'retryAt': retryAt!.toUtc().toIso8601String(),
        'refusedReason': ?refusedReason,
      };

  QueuedSitePhoto _copy({required int attempts, required DateTime? retryAt, String? refusedReason}) => QueuedSitePhoto(
        id: id,
        target: target,
        recordId: recordId,
        projectId: projectId,
        file: file,
        takenAt: takenAt,
        location: location,
        attempts: attempts,
        retryAt: retryAt,
        refusedReason: refusedReason,
      );

  /// Waits 30 s, doubling after each further failure up to 15 min, or longer if the server asked.
  QueuedSitePhoto retryLater(Object error, DateTime now) {
    final backoff = _firstRetry * pow(2, min(attempts, 5));
    final capped = backoff > _maxRetry ? _maxRetry : backoff;
    final asked = error is ApiException ? error.retryAfter : null;
    return _copy(attempts: attempts + 1, retryAt: now.add(asked != null && asked > capped ? asked : capped));
  }

  QueuedSitePhoto refused(String reason) => _copy(attempts: attempts, retryAt: null, refusedReason: reason);

  QueuedSitePhoto retryNow() => _copy(attempts: 0, retryAt: null);

  /// The upload path, with when and where the photo was taken for a report photo.
  String get uploadPath {
    if (target == SitePhotoTarget.incident) return '/incidents/$recordId/photos';
    final query = Uri(queryParameters: {
      'takenAt': takenAt.toUtc().toIso8601String(),
      if (location != null) ...{
        'lat': '${location!.lat}',
        'lng': '${location!.lng}',
        if (location!.accuracy != null) 'accuracy': '${location!.accuracy}',
      },
    }).query;
    return '/projects/$projectId/reports/$recordId/photos?$query';
  }
}

class SitePhotoSyncOutcome {
  final int uploaded;
  final int refused;

  const SitePhotoSyncOutcome({this.uploaded = 0, this.refused = 0});
}

/// Per-user queue of report and incident photos, persisted on the phone so uploads survive a lost
/// connection or an app restart. Photo files live in the app's private support folder, which is
/// not cleared on sign-out, so a user's queued photos wait for their next sign-in.
class SitePhotoQueue extends ChangeNotifier {
  SitePhotoQueue(this._api, {Future<Directory> Function()? photoRoot})
      : _photoRoot = photoRoot ?? getApplicationSupportDirectory;

  final ApiClient _api;
  final Future<Directory> Function() _photoRoot;
  List<QueuedSitePhoto> _items = [];
  String? _userId;
  bool _syncing = false;

  List<QueuedSitePhoto> get items => List.unmodifiable(_items);

  /// Photos still being sent automatically.
  Iterable<QueuedSitePhoto> get waiting => _items.where((p) => p.refusedReason == null);

  /// Photos the server refused, kept for the user to retry or dismiss.
  Iterable<QueuedSitePhoto> get refused => _items.where((p) => p.refusedReason != null);

  Iterable<QueuedSitePhoto> forRecord(String recordId) => _items.where((p) => p.recordId == recordId);

  String get _key => 'ray_site.site_photo_queue.$_userId';

  /// Loads [userId]'s queue; a no-op when it is already loaded.
  Future<void> loadFor(String userId) async {
    if (_userId == userId) return;
    _userId = userId;
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_key);
    _items = raw == null
        ? []
        : (jsonDecode(raw) as List).map((e) => QueuedSitePhoto.fromJson(e as Map<String, dynamic>)).toList();
    notifyListeners();
  }

  /// Keeps the stamped [jpeg] for upload to the report or incident [recordId].
  Future<void> add({
    required String id,
    required SitePhotoTarget target,
    required String recordId,
    String? projectId,
    required Uint8List jpeg,
    required DateTime takenAt,
    AttendanceLocation? location,
  }) async {
    final name = '$id.jpg';
    final file = await _photoFile(name);
    await file.parent.create(recursive: true);
    await file.writeAsBytes(jpeg, flush: true);
    _items = [
      ..._items,
      QueuedSitePhoto(
        id: id,
        target: target,
        recordId: recordId,
        projectId: projectId,
        file: name,
        takenAt: takenAt,
        location: location,
      ),
    ];
    await _save();
  }

  /// Uploads waiting photos oldest first. A failure worth retrying (no connection, timeout, rate
  /// limit, server error) keeps the photo and backs off; a refusal keeps it with the server's reason.
  /// Unless [force]d, nothing is sent before the backoff runs out.
  Future<SitePhotoSyncOutcome> sync({bool force = false}) async {
    if (_syncing || _userId == null) return const SitePhotoSyncOutcome();
    final now = DateTime.now();
    final due = waiting.where((p) => force || p.retryAt == null || !p.retryAt!.isAfter(now)).toList();
    if (due.isEmpty) return const SitePhotoSyncOutcome();
    _syncing = true;
    var uploaded = 0;
    var refusedCount = 0;
    try {
      for (final entry in due) {
        final file = await _photoFile(entry.file);
        if (!await file.exists()) {
          await _remove(entry.id);
          continue;
        }
        try {
          await _api.postFile(entry.uploadPath, field: 'file', filePath: file.path, headers: {'Idempotency-Key': entry.id});
          uploaded++;
          await _remove(entry.id);
        } on Exception catch (error) {
          // A session that could not be refreshed: the user is being signed out; try after sign-in.
          if (error is ApiException && error.statusCode == 401) break;
          if (isTransientFailure(error)) {
            await _replace(entry.retryLater(error, DateTime.now()));
            break;
          }
          if (error is! ApiException) rethrow;
          refusedCount++;
          await _replace(entry.refused(error.message));
        }
      }
    } finally {
      _syncing = false;
    }
    return SitePhotoSyncOutcome(uploaded: uploaded, refused: refusedCount);
  }

  /// Sends the photos with [ids] again now, refused ones included.
  Future<SitePhotoSyncOutcome> retry(Iterable<String> ids) async {
    final wanted = ids.toSet();
    _items = [for (final p in _items) wanted.contains(p.id) ? p.retryNow() : p];
    await _save();
    return sync(force: true);
  }

  /// Gives up on the photos with [ids] and deletes their files.
  Future<void> dismiss(Iterable<String> ids) async {
    for (final id in ids.toList()) {
      await _remove(id);
    }
  }

  QueuedSitePhoto? _find(String id) {
    for (final p in _items) {
      if (p.id == id) return p;
    }
    return null;
  }

  Future<void> _replace(QueuedSitePhoto photo) async {
    _items = [for (final p in _items) p.id == photo.id ? photo : p];
    await _save();
  }

  Future<void> _remove(String id) async {
    final entry = _find(id);
    if (entry == null) return;
    _items = _items.where((p) => p.id != id).toList();
    await _save();
    final file = await _photoFile(entry.file);
    try {
      if (await file.exists()) await file.delete();
    } on FileSystemException catch (error) {
      if (kDebugMode) debugPrint('Could not delete queued photo ${file.path}: $error');
    }
  }

  Future<File> _photoFile(String name) async => File('${(await _photoRoot()).path}/site_photos/$name');

  Future<void> _save() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_key, jsonEncode([for (final p in _items) p.toJson()]));
    notifyListeners();
  }
}
