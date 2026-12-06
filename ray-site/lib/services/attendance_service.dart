import 'dart:math' show Random;

import 'package:flutter/foundation.dart';

import '../models/attendance_record.dart';
import '../models/team_today.dart';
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
  Future<AttendanceRecord> mark(
    MarkKind kind,
    AttendanceLocation location, {
    required String requestId,
    DateTime? capturedAt,
  }) async {
    final data = await _api.post(
      kind == MarkKind.checkIn ? '/attendance/checkin' : '/attendance/checkout',
      {
        'location': location.toRequestJson(),
        if (capturedAt != null) 'capturedAt': capturedAt.toUtc().toIso8601String(),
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

  /// The photo sent with a record's check-in or check-out, for approvers.
  Future<Uint8List> photo(String recordId, MarkKind kind) =>
      _api.getBytes('/attendance/$recordId/photo/${kind == MarkKind.checkIn ? 'checkin' : 'checkout'}');

  Future<void> request({
    required DateTime day,
    required DateTime checkIn,
    DateTime? checkOut,
    required String status,
    required String notes,
  }) async {
    await _api.post('/attendance/request', {
      'date': isoDay(day),
      'checkIn': checkIn.toUtc().toIso8601String(),
      if (checkOut != null) 'checkOut': checkOut.toUtc().toIso8601String(),
      'status': status,
      'notes': notes,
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

  Future<TeamToday> teamToday() async {
    final data = await _api.get('/attendance/team-today') as Map<String, dynamic>;
    return TeamToday.fromJson(data['data'] as Map<String, dynamic>);
  }

  /// The approval queue is guarded by the backend's manager check; a 403 means "not a manager".
  Future<bool> canApprove() async {
    try {
      await pending();
      return true;
    } on ApiException catch (e) {
      if (e.statusCode == 403) return false;
      rethrow;
    }
  }

  Future<void> decide(String id, {required bool approve, String? reason}) async {
    await _api.put('/attendance/$id/approve', {
      'action': approve ? 'approve' : 'reject',
      if (!approve && reason != null) 'rejectionReason': reason,
    });
    revision.value++;
  }
}
