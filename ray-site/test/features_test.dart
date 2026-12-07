import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:ray_site/models/attendance_record.dart';
import 'package:ray_site/models/leave.dart';
import 'package:ray_site/models/session_user.dart';
import 'package:ray_site/services/api_client.dart';
import 'package:ray_site/services/attendance_service.dart';
import 'package:ray_site/services/month_report.dart';
import 'package:ray_site/services/offline_queue.dart';
import 'package:ray_site/services/session.dart';
import 'package:ray_site/utils/errors.dart';
import 'package:shared_preferences/shared_preferences.dart';

AttendanceRecord record({
  required String id,
  required String date,
  double hours = 8,
  String status = 'present',
  String approval = 'approved',
  Map<String, dynamic>? checkInLocation,
}) =>
    AttendanceRecord.fromJson({
      '_id': id,
      'date': date,
      'checkIn': '${date.substring(0, 10)}T03:30:00.000Z',
      'checkOut': '${date.substring(0, 10)}T13:30:00.000Z',
      'totalHours': hours,
      'status': status,
      'approvalStatus': approval,
      'checkInLocation': ?checkInLocation,
    });

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test('QueuedMark survives a save/restore round trip', () {
    final mark = QueuedMark(
      id: '42',
      kind: MarkKind.checkOut,
      capturedAt: DateTime.utc(2026, 12, 6, 12, 30),
      location: const AttendanceLocation(lat: 23.03, lng: 72.58, accuracy: 12, isMocked: false),
    );
    final restored = QueuedMark.fromJson(mark.toJson());
    expect(restored.kind, MarkKind.checkOut);
    expect(restored.capturedAt.toUtc(), DateTime.utc(2026, 12, 6, 12, 30));
    expect(restored.location.lat, 23.03);
    expect(restored.location.accuracy, 12);
  });

  test('QueuedMark keeps its photo, sync state and backoff across a restart', () {
    final mark = QueuedMark(
      id: 'abcdef0123456789',
      kind: MarkKind.checkIn,
      capturedAt: DateTime.utc(2026, 12, 6, 3, 30),
      location: const AttendanceLocation(lat: 23.03, lng: 72.58, isMocked: true),
    ).withPhoto('abcdef0123456789.png').sent().retryLater(const ApiException(503, 'Down'), DateTime.utc(2026, 12, 6, 4));
    final restored = QueuedMark.fromJson(jsonDecode(jsonEncode(mark.toJson())) as Map<String, dynamic>);
    expect(restored.photoFile, 'abcdef0123456789.png');
    expect(restored.markSent, isTrue);
    expect(restored.attempts, 1);
    expect(restored.retryAt!.toUtc(), DateTime.utc(2026, 12, 6, 4, 0, 30));
    expect(restored.location.isMocked, isTrue);
  });

  test('backoff doubles, is capped, and honours a longer Retry-After', () {
    final start = DateTime.utc(2026, 12, 6);
    var mark = QueuedMark(id: 'k' * 16, kind: MarkKind.checkIn, capturedAt: start, location: const AttendanceLocation(lat: 0, lng: 0));
    final waits = <Duration>[];
    for (var i = 0; i < 7; i++) {
      mark = mark.retryLater(TimeoutException('slow'), start);
      waits.add(mark.retryAt!.difference(start));
    }
    expect(waits.take(3), [const Duration(seconds: 30), const Duration(minutes: 1), const Duration(minutes: 2)]);
    expect(waits.last, const Duration(minutes: 15));
    final asked = mark.retryLater(const ApiException(429, 'Slow down', retryAfter: Duration(hours: 1)), start);
    expect(asked.retryAt!.difference(start), const Duration(hours: 1));
  });

  test('only real refusals are final; rate limits, timeouts and server errors are retried', () {
    expect(isTransientFailure(const SocketException('offline')), isTrue);
    expect(isTransientFailure(TimeoutException('slow')), isTrue);
    for (final status in [200, 408, 429, 500, 502, 503]) {
      expect(isTransientFailure(ApiException(status, 'x')), isTrue, reason: '$status');
    }
    for (final status in [400, 403, 404, 409, 413]) {
      expect(isTransientFailure(ApiException(status, 'x')), isFalse, reason: '$status');
    }
  });

  group('OfflineQueue.sync', () {
    late Directory photoRoot;

    setUp(() async {
      SharedPreferences.setMockInitialValues({});
      FlutterSecureStorage.setMockInitialValues({});
      photoRoot = await Directory.systemTemp.createTemp('ray_site_queue_test');
    });

    tearDown(() => photoRoot.delete(recursive: true));

    Future<(OfflineQueue, AttendanceService)> setup(Future<http.Response> Function(http.BaseRequest) reply) async {
      final session = Session();
      await session.start(
        token: 'access',
        refreshToken: 'refresh',
        user: const SessionUser(id: 'u1', name: 'Test User', email: 'user@example.test', role: 'Employee'),
      );
      final queue = OfflineQueue(photoRoot: () async => photoRoot);
      await queue.loadFor('u1');
      return (queue, AttendanceService(ApiClient(session, httpClient: MockClient.streaming((request, body) async {
        await body.drain<void>();
        final res = await reply(request);
        return http.StreamedResponse(Stream.value(res.bodyBytes), res.statusCode, headers: res.headers);
      }))));
    }

    QueuedMark mark(String id, {MarkKind kind = MarkKind.checkIn}) => QueuedMark(
          id: id,
          kind: kind,
          capturedAt: DateTime.now().subtract(const Duration(minutes: 5)),
          location: const AttendanceLocation(lat: 23.03, lng: 72.58, accuracy: 10),
        );

    final saved = jsonEncode({
      'attendance': {'_id': 'a1', 'date': '2026-12-06T00:00:00.000Z', 'checkIn': '2026-12-06T03:30:00.000Z'},
    });

    test('keeps an entry on 429 and backs off; a later forced sync sends it with the same key', () async {
      final keys = <String?>[];
      var limited = true;
      final (queue, attendance) = await setup((request) async {
        keys.add(request.headers['Idempotency-Key']);
        return limited
            ? http.Response(jsonEncode({'message': 'Too many requests'}), 429)
            : http.Response(saved, 201);
      });
      await queue.add(mark('aaaaaaaaaaaaaaaa'));

      final first = await queue.sync(attendance);
      expect(first.synced, 0);
      expect(first.needsAction, 0);
      expect(queue.items.single.attempts, 1);
      expect(queue.retryAt, isNotNull);

      limited = false;
      expect((await queue.sync(attendance)).synced, 0, reason: 'still backing off');
      expect((await queue.sync(attendance, force: true)).synced, 1);
      expect(queue.items, isEmpty);
      expect(keys, ['aaaaaaaaaaaaaaaa', 'aaaaaaaaaaaaaaaa']);
    });

    test('keeps an entry the server refuses for the user, with the reason, and carries on', () async {
      final (queue, attendance) = await setup((request) async => request.headers['Idempotency-Key'] == 'refusedrefused00'
          ? http.Response(jsonEncode({'message': 'Already checked out today'}), 400)
          : http.Response(saved, 200));
      await queue.add(mark('refusedrefused00', kind: MarkKind.checkOut));
      await queue.add(mark('acceptedaccepted'));

      final outcome = await queue.sync(attendance);
      expect(outcome.needsAction, 1);
      expect(outcome.synced, 1);
      expect(queue.unsentMarks, isEmpty, reason: 'a refused mark is no longer sent automatically');
      expect(queue.needsAction.single.refusedReason, 'Already checked out today');
      expect(queue.retryAt, isNull);

      await queue.dismiss([queue.needsAction.single.id]);
      expect(queue.items, isEmpty);
    });

    test('sends a day that reached the server after 24 hours as a manual request', () async {
      final calls = <String>[];
      Map<String, dynamic>? requestBody;
      final (queue, attendance) = await setup((request) async {
        calls.add(request.url.path);
        if (request.url.path.endsWith('/attendance/request')) {
          requestBody = jsonDecode((request as http.Request).body) as Map<String, dynamic>;
          return http.Response(jsonEncode({'success': true}), 201);
        }
        return http.Response(
          jsonEncode({'message': 'Entries older than 24 hours must be sent as a manual attendance request', 'code': 'CAPTURED_TOO_OLD'}),
          400,
        );
      });
      final checkIn = mark('oldcheckinoldchk');
      await queue.add(checkIn);
      await queue.add(QueuedMark(
        id: 'oldcheckoutoldch',
        kind: MarkKind.checkOut,
        capturedAt: checkIn.capturedAt.add(const Duration(hours: 1)),
        location: checkIn.location,
      ));

      final outcome = await queue.sync(attendance);
      expect(outcome.requested, 1);
      expect(queue.items, isEmpty, reason: 'both marks of the day went out in one request');
      expect(calls.where((p) => p.endsWith('/attendance/request')), hasLength(1));
      expect(requestBody!['checkOut'], isNotNull);
    });

    test('a photo that keeps failing does not hold back a later check-in', () async {
      final (queue, attendance) = await setup((request) async => request.url.path.endsWith('/photo')
          ? http.Response('<html>Bad gateway</html>', 502)
          : http.Response(saved, 200));
      await queue.addPhoto(mark('onlinemarkonline'), Uint8List.fromList([1, 2, 3]));
      await queue.add(mark('laterlaterlater0'));

      final outcome = await queue.sync(attendance);
      expect(outcome.synced, 1);
      expect(queue.unsentMarks, isEmpty);
      expect(queue.photosOnly.single.attempts, 1);
    });

    test('uploads the photo after its mark with the same key, then deletes the local copy', () async {
      final calls = <String>[];
      final (queue, attendance) = await setup((request) async {
        calls.add('${request.url.path} ${request.headers['Idempotency-Key']}');
        return http.Response(saved, request.url.path.endsWith('/photo') ? 201 : 200);
      });
      final queued = mark('photophotophoto0');
      await queue.add(queued);
      await queue.addPhoto(queued, Uint8List.fromList([0x89, 0x50, 0x4e, 0x47]));
      final photo = File('${photoRoot.path}/attendance_photos/photophotophoto0.jpg');
      expect(photo.existsSync(), isTrue);
      expect(queue.unsentMarks, hasLength(1));

      await queue.sync(attendance);

      expect(calls, [endsWith('/attendance/checkin photophotophoto0'), endsWith('/attendance/photo photophotophoto0')]);
      expect(queue.items, isEmpty);
      expect(photo.existsSync(), isFalse);
    });

    test('a photo for a mark the server already has is queued on its own', () async {
      final (queue, attendance) = await setup((request) async => http.Response('<html>Bad gateway</html>', 502));
      await queue.addPhoto(mark('onlinemarkonline'), Uint8List.fromList([1, 2, 3]));

      expect(queue.unsentMarks, isEmpty);
      expect(queue.photosOnly, hasLength(1));
      await queue.sync(attendance);
      expect(queue.photosOnly.single.attempts, 1, reason: 'a 502 is retried later');
    });
  });

  group('MonthReport.toCsv', () {
    final report = MonthReport(
      personName: 'Test User',
      month: DateTime(2026, 12),
      records: [
        record(id: 'b', date: '2026-12-02T00:00:00.000Z', hours: 10.5),
        record(
          id: 'a',
          date: '2026-12-01T00:00:00.000Z',
          checkInLocation: {'lat': 1, 'lng': 2, 'address': 'Gate 2, Test Road', 'isMocked': false},
        ),
      ],
    );
    final lines = report.toCsv().split('\r\n');

    test('starts with a BOM and the header row', () {
      expect(lines.first, startsWith('﻿Date,Day,Check in,Check out,Hours,Overtime hours'));
    });

    test('rows are in date order with overtime and a quoted address', () {
      expect(lines[1], startsWith('2026-12-01,Tue,'));
      expect(lines[1], endsWith(',Present,Approved,No,"Gate 2, Test Road",'));
      expect(lines[2], contains(',10.50,1.50,Present,Approved,'));
    });
  });

  group('leave', () {
    final mine = MyLeaves.fromJson({
      'employee': {'_id': 'e1', 'employeeId': 'EMP0001'},
      'leaves': [
        {
          '_id': 'l1',
          'leaveType': 'sick',
          'startDate': '2026-12-08T00:00:00.000Z',
          'endDate': '2026-12-09T00:00:00.000Z',
          'totalDays': 2,
          'reason': 'Fever',
          'status': 'approved',
        },
        {
          '_id': 'l2',
          'leaveType': 'vacation',
          'startDate': '2026-12-20T00:00:00.000Z',
          'endDate': '2026-12-20T00:00:00.000Z',
          'totalDays': 1,
          'reason': 'Family function',
          'status': 'pending',
        },
      ],
    });

    test('parses employee and leaves (no allowance shown to employees)', () {
      expect(mine.employeeCode, 'EMP0001');
      expect(mine.leaves, hasLength(2));
      expect(mine.leaves.first.reason, 'Fever');
    });

    test('only approved leave counts for the calendar, and covers its whole range', () {
      final approved = mine.approved.single;
      expect(approved.covers(DateTime.utc(2026, 12, 8)), isTrue);
      expect(approved.covers(DateTime.utc(2026, 12, 9)), isTrue);
      expect(approved.covers(DateTime.utc(2026, 12, 10)), isFalse);
    });
  });
}
