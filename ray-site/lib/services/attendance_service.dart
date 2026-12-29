import 'dart:math' show Random;

import 'package:flutter/foundation.dart';

import '../models/attendance_record.dart';
import '../utils/dates.dart';
import 'api_client.dart';

class MyAttendance {
  final List<AttendanceRecord> records;

  /// The server's current attendance day (UTC midnight), which may differ from the device's date.
  final DateTime today;

  const MyAttendance({required this.records, required this.today});

  AttendanceRecord? get todayRecord {
    for (final record in records) {
      if (record.day == today) return record;
    }
    return null;
  }
}

class PendingPage {
  final List<AttendanceRecord> records;
  final int page;
  final int total;
  final int limit;

  const PendingPage({required this.records, required this.page, required this.total, required this.limit});

  bool get hasMore => page * limit < total;
}

class AttendanceService {
  AttendanceService(this._api);

  final ApiClient _api;

  /// Bumped after every successful write so open screens can reload.
  final ValueNotifier<int> revision = ValueNotifier(0);

  Future<MyAttendance> mine(DateTime from, DateTime to) async {
    final data = await _api.get('/attendance/me', query: {
      'startDate': isoDay(from),
      'endDate': isoDay(to),
    }) as Map<String, dynamic>;
    final payload = data['data'] as Map<String, dynamic>;
    return MyAttendance(
      records: (payload['records'] as List)
          .map((json) => AttendanceRecord.fromJson(json as Map<String, dynamic>))
          .toList(),
      today: serverDay(payload['today'] as String),
    );
  }

  static final _random = Random.secure();

  /// A fresh key for one check-in or check-out. Retries reuse it, so a mark the server already saved
  /// (say the reply timed out) is answered with that record instead of "Already checked in".
  static String newRequestId() =>
      List.generate(16, (_) => _random.nextInt(256).toRadixString(16).padLeft(2, '0')).join();

  /// [capturedAt] marks an entry recorded without network; the server then uses that time.
  /// [projectId] books a check-in's hours to that project's man-hours.
  Future<AttendanceRecord> mark(
    MarkKind kind,
    AttendanceLocation location, {
    required String requestId,
    DateTime? capturedAt,
    String? projectId,
  }) async {
    final data = await _api.post(
      kind == MarkKind.checkIn ? '/attendance/checkin' : '/attendance/checkout',
      {
        'location': location.toRequestJson(),
        if (capturedAt != null) 'capturedAt': capturedAt.toUtc().toIso8601String(),
        if (kind == MarkKind.checkIn && projectId != null) 'project': projectId,
      },
      headers: {'Idempotency-Key': requestId},
    ) as Map<String, dynamic>;
    revision.value++;
    return AttendanceRecord.fromJson(data['attendance'] as Map<String, dynamic>);
  }

  /// Attaches the stamped photo at [filePath] to the check-in or check-out sent with [requestId].
  Future<void> uploadPhoto(String filePath, {required String requestId}) async {
    await _api.postFile(
      '/attendance/photo',
      field: 'photo',
      filePath: filePath,
      headers: {'Idempotency-Key': requestId},
    );
  }

  /// One more site photo for the check-in/out sent with [markId]; [photoId] makes a retry a no-op.
  Future<void> uploadSitePhoto(String filePath, {required String markId, required String photoId}) async {
    await _api.postFile(
      '/attendance/site-photos',
      field: 'photo',
      filePath: filePath,
      headers: {'Idempotency-Key': markId, 'X-Photo-Id': photoId},
    );
  }

  /// Attendance photos of the days the server keeps: the user's own and, unless [mine], their team's.
  Future<AttendancePhotoPage> photoGallery({required int page, required bool mine}) async {
    final data = await _api.get('/attendance/photos', query: {'page': '$page', if (mine) 'mine': 'true'});
    return AttendancePhotoPage.fromJson(data as Map<String, dynamic>);
  }

  /// A stored photo as JPEG; [thumb] asks for a small copy.
  Future<Uint8List> photoBytes(AttendancePhoto photo, {bool thumb = false}) =>
      _api.getBytes(thumb ? '${photo.path}?size=thumb' : photo.path);

  /// An extra site photo on a record, for approvers.
  Future<Uint8List> sitePhoto(String recordId, String photoId) => _api.getBytes('/attendance/$recordId/site-photos/$photoId');

  /// The photo sent with a record's check-in or check-out, for approvers.
  Future<Uint8List> photo(String recordId, MarkKind kind) =>
      _api.getBytes('/attendance/$recordId/photo/${kind == MarkKind.checkIn ? 'checkin' : 'checkout'}');

  Future<void> request({
    required DateTime day,
    required DateTime checkIn,
    DateTime? checkOut,
    required String status,
    required String notes,
    String? projectId,
  }) async {
    await _api.post('/attendance/request', {
      'date': isoDay(day),
      'checkIn': checkIn.toUtc().toIso8601String(),
      if (checkOut != null) 'checkOut': checkOut.toUtc().toIso8601String(),
      'status': status,
      'notes': notes,
      'project': ?projectId,
    });
    revision.value++;
  }

  Future<PendingPage> pending({int page = 1}) async {
    final data = await _api.get('/attendance/pending', query: {'page': '$page'}) as Map<String, dynamic>;
    final pagination = data['pagination'] as Map<String, dynamic>;
    return PendingPage(
      records: (data['data'] as List)
          .map((json) => AttendanceRecord.fromJson(json as Map<String, dynamic>))
          .toList(),
      page: pagination['page'] as int,
      total: pagination['total'] as int,
      limit: pagination['limit'] as int,
    );
  }


  /// Projects this person can book attendance to, their own first.
  Future<List<({String id, String name, String code})>> projects() async {
    final data = await _api.get('/timesheets/me/projects') as Map<String, dynamic>;
    return [
      for (final p in (data['data'] as List).cast<Map<String, dynamic>>())
        (id: p['_id'] as String, name: (p['name'] as String?) ?? '', code: (p['code'] as String?) ?? ''),
    ];
  }

  Future<void> decide(String id, {required bool approve, String? reason}) async {
    await _api.put('/attendance/$id/approve', {
      'action': approve ? 'approve' : 'reject',
      if (!approve && reason != null) 'rejectionReason': reason,
    });
    revision.value++;
  }
}
