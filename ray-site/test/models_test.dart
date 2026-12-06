import 'package:flutter_test/flutter_test.dart';
import 'package:ray_site/models/attendance_record.dart';
import 'package:ray_site/services/attendance_service.dart';
import 'package:ray_site/services/geo_stamp.dart';

Map<String, dynamic> recordJson({
  String id = 'a1',
  String date = '2026-12-06T00:00:00.000Z',
  String status = 'present',
  String approvalStatus = 'approved',
  double totalHours = 8,
}) =>
    {
      '_id': id,
      'date': date,
      'checkIn': '2026-12-06T03:34:00.000Z',
      'checkOut': '2026-12-06T12:34:00.000Z',
      'totalHours': totalHours,
      'status': status,
      'approvalStatus': approvalStatus,
    };

void main() {
  group('AttendanceRecord.fromJson', () {
    test('reads uploaded photos and the geofence flags approvers see', () {
      final record = AttendanceRecord.fromJson({
        ...recordJson(),
        'checkInPhoto': 'attendance/0123456789abcdef01234567-in-0123456789abcdef.png',
        'checkInLocation': {'lat': 23.03, 'lng': 72.58, 'isMocked': true, 'distanceMeters': 812.4, 'outsideGeofence': true},
      });
      expect(record.hasCheckInPhoto, isTrue);
      expect(record.hasCheckOutPhoto, isFalse);
      expect(record.checkInLocation!.distanceMeters, 812);
      expect(record.checkInLocation!.outsideGeofence, isTrue);
      expect(record.checkInLocation!.isMocked, isTrue);
      // Server-computed fields are never sent back
      expect(record.checkInLocation!.toRequestJson().keys, isNot(contains('distanceMeters')));
    });

    test('keeps the attendance day as a UTC calendar date', () {
      final record = AttendanceRecord.fromJson(recordJson());
      expect(record.day.isUtc, isTrue);
      expect([record.day.year, record.day.month, record.day.day], [2026, 12, 6]);
      expect(record.checkIn.isUtc, isFalse);
    });

    test('reads a day stored as midnight in the business timezone', () {
      // 6 Dec in Asia/Kolkata is stored as 2026-12-05T18:30Z
      final ist = AttendanceRecord.fromJson(recordJson(date: '2026-12-05T18:30:00.000Z'));
      expect([ist.day.year, ist.day.month, ist.day.day], [2026, 12, 6]);
      // 1 Jan in Asia/Kolkata crosses the year boundary in UTC
      final newYear = AttendanceRecord.fromJson(recordJson(date: '2026-12-31T18:30:00.000Z'));
      expect([newYear.day.year, newYear.day.month, newYear.day.day], [2027, 1, 1]);
    });

    test('reads populated employee and captured locations', () {
      final record = AttendanceRecord.fromJson({
        ...recordJson(),
        'employee': {'_id': 'e1', 'firstName': 'Asha', 'lastName': 'Verma', 'employeeId': 'EMP-0042'},
        'checkInLocation': {'lat': 19.07609, 'lng': 72.87766, 'accuracy': 8.4, 'address': 'Site A', 'isMocked': true},
      });
      expect(record.employeeName, 'Asha Verma');
      expect(record.employeeCode, 'EMP-0042');
      expect(record.checkInLocation!.isMocked, isTrue);
      expect(record.checkInLocation!.accuracyLabel, '±8 m');
      expect(record.checkOutLocation, isNull);
    });
  });

  test('MonthSummary counts late and half-day as present and leaves out rejected days', () {
    final summary = MonthSummary.from([
      AttendanceRecord.fromJson(recordJson(id: '1', status: 'present', totalHours: 8)),
      AttendanceRecord.fromJson(recordJson(id: '2', status: 'late', totalHours: 7)),
      AttendanceRecord.fromJson(recordJson(id: '3', status: 'half-day', totalHours: 3, approvalStatus: 'pending')),
      AttendanceRecord.fromJson(recordJson(id: '4', status: 'present', totalHours: 9, approvalStatus: 'rejected')),
    ]);
    expect(summary.presentDays, 3);
    expect(summary.lateDays, 1);
    expect(summary.halfDays, 1);
    expect(summary.pendingCount, 1);
    expect(summary.rejectedCount, 1);
    expect(summary.totalHours, 18);
    expect(summary.averageHours, 6);
  });

  test("MyAttendance.todayRecord follows the server's attendance day", () {
    final mine = MyAttendance(
      records: [
        AttendanceRecord.fromJson(recordJson(id: 'yesterday', date: '2026-12-05T00:00:00.000Z')),
        AttendanceRecord.fromJson(recordJson(id: 'today', date: '2026-12-06T00:00:00.000Z')),
      ],
      today: DateTime.utc(2026, 12, 6),
    );
    expect(mine.todayRecord?.id, 'today');
  });

  test('PendingPage.hasMore reflects the server total', () {
    expect(const PendingPage(records: [], page: 1, total: 51, limit: 50).hasMore, isTrue);
    expect(const PendingPage(records: [], page: 2, total: 51, limit: 50).hasMore, isFalse);
  });

  group('overtime (beyond 9h/day)', () {
    test('per record', () {
      expect(AttendanceRecord.fromJson(recordJson(totalHours: 8.5)).overtimeHours, 0);
      expect(AttendanceRecord.fromJson(recordJson(totalHours: 10.25)).overtimeHours, 1.25);
    });

    test('month total leaves out rejected days', () {
      final summary = MonthSummary.from([
        AttendanceRecord.fromJson(recordJson(id: '1', totalHours: 11)),
        AttendanceRecord.fromJson(recordJson(id: '2', totalHours: 9.5)),
        AttendanceRecord.fromJson(recordJson(id: '3', totalHours: 12, approvalStatus: 'rejected')),
      ]);
      expect(summary.overtimeHours, 2.5);
    });
  });

  test('capturedOffline is read from the record', () {
    expect(AttendanceRecord.fromJson({...recordJson(), 'capturedOffline': true}).capturedOffline, isTrue);
    expect(AttendanceRecord.fromJson(recordJson()).capturedOffline, isFalse);
  });

  group('GeoStampDetails', () {
    final details = GeoStampDetails(
      kind: StampKind.checkIn,
      personName: 'Asha Verma',
      at: DateTime(2026, 12, 6, 9, 4, 12),
      location: const AttendanceLocation(lat: 19.07609, lng: 72.87766, accuracy: 8, address: 'Site A, Mumbai'),
    );

    test('caption carries who, when, where and a maps link', () {
      final caption = details.shareCaption;
      expect(caption, startsWith('*CHECK IN*  |  Asha Verma'));
      expect(caption, contains('Sun, 6 Dec 2026  09:04:12  GMT'));
      expect(caption, contains('Site A, Mumbai'));
      expect(caption, contains('19.076090, 72.877660  (±8 m)'));
      expect(caption, endsWith('https://www.google.com/maps/search/?api=1&query=19.076090,72.877660'));
      expect(caption, isNot(contains('Mock')));
    });

    test('flags a mocked location on the stamp', () {
      final mocked = GeoStampDetails(
        kind: StampKind.checkOut,
        personName: 'Asha Verma',
        at: DateTime(2026, 12, 6, 18, 0),
        location: const AttendanceLocation(lat: 1, lng: 2, isMocked: true),
      );
      expect(mocked.stampLines, contains('MOCK LOCATION REPORTED BY DEVICE'));
      expect(mocked.fileName, 'ray-site_checkOut_20261206_180000.png');
    });

    test('offline entries say so on the stamp and in the caption', () {
      final offline = GeoStampDetails(
        kind: StampKind.checkIn,
        personName: 'Asha Verma',
        at: DateTime(2026, 12, 6, 9, 0),
        location: const AttendanceLocation(lat: 1, lng: 2),
        offline: true,
      );
      expect(offline.stampLines, contains('RECORDED OFFLINE - SYNC PENDING'));
      expect(offline.shareCaption, contains('Recorded offline'));
    });

    test('site report caption includes the report lines', () {
      final report = GeoStampDetails(
        kind: StampKind.siteReport,
        personName: 'Asha Verma',
        at: DateTime(2026, 12, 6, 17, 0),
        location: const AttendanceLocation(lat: 1, lng: 2),
        extraCaption: const ['Project: Test Project', 'Work: Slab casting (construction, 6.0h)'],
      );
      expect(report.shareCaption, startsWith('*SITE REPORT*'));
      expect(report.shareCaption, contains('Work: Slab casting (construction, 6.0h)'));
    });
  });
}
