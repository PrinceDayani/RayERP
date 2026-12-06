import 'package:flutter_test/flutter_test.dart';
import 'package:ray_site/models/attendance_record.dart';
import 'package:ray_site/models/leave.dart';
import 'package:ray_site/services/month_report.dart';
import 'package:ray_site/services/offline_queue.dart';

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
