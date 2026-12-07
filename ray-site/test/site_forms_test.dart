import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:image/image.dart' as img;
import 'package:intl/intl.dart' show Intl;
import 'package:ray_site/l10n/l10n.dart';
import 'package:ray_site/models/attendance_record.dart';
import 'package:ray_site/models/daily_report.dart';
import 'package:ray_site/models/project_ref.dart';
import 'package:ray_site/models/session_user.dart';
import 'package:ray_site/models/site_records.dart';
import 'package:ray_site/services/api_client.dart';
import 'package:ray_site/services/form_drafts.dart';
import 'package:ray_site/services/geo_stamp.dart';
import 'package:ray_site/services/report_service.dart';
import 'package:ray_site/services/session.dart';
import 'package:ray_site/services/site_photo_queue.dart';
import 'package:ray_site/widgets/ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// A signed-in API client whose every request is answered by [reply].
Future<ApiClient> apiReplying(Future<http.Response> Function(http.BaseRequest request) reply) async {
  SharedPreferences.setMockInitialValues({});
  FlutterSecureStorage.setMockInitialValues({});
  final session = Session();
  await session.start(
    token: 'access',
    refreshToken: 'refresh',
    user: const SessionUser(id: 'u1', name: 'Test User', email: 'user@example.test', role: 'Employee'),
  );
  return ApiClient(session, httpClient: MockClient.streaming((request, body) async {
    await body.drain<void>();
    final res = await reply(request);
    return http.StreamedResponse(Stream.value(res.bodyBytes), res.statusCode, headers: res.headers);
  }));
}

Uint8List solidPng(int width, int height) =>
    img.encodePng(img.Image(width: width, height: height)..clear(img.ColorRgb8(30, 60, 90)));

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  group('GeoStampDetails', () {
    test('stamps "location unavailable" instead of dropping a photo without a GPS fix', () {
      final details = GeoStampDetails(
        kind: StampKind.siteReport,
        personName: 'Test User',
        at: DateTime(2026, 12, 6, 9, 4, 12),
        location: null,
      );
      expect(details.stampLines, contains(GeoStampDetails.locationUnavailable));
      expect(details.shareCaption, contains('Location unavailable'));
      expect(details.shareCaption, isNot(contains('google.com/maps')));
    });

    test('dates stay English whatever the app language', () {
      final previous = Intl.defaultLocale;
      Intl.defaultLocale = 'hi';
      addTearDown(() => Intl.defaultLocale = previous);
      final details = GeoStampDetails(
        kind: StampKind.safety,
        personName: 'Test User',
        at: DateTime(2026, 12, 6, 9, 4, 12),
        location: const AttendanceLocation(lat: 1, lng: 2),
        extraStampLines: ['OCCURRED: ${GeoStampDetails.formatStampTime(DateTime(2026, 12, 5, 18, 30))}'],
      );
      expect(details.timestamp, startsWith('Sun, 6 Dec 2026  09:04:12'));
      expect(details.stampLines[1], startsWith('OCCURRED: Sat, 5 Dec 2026  18:30:00'));
      expect(details.fileName, 'ray-site_safety_20261206_090412.png');
      expect(details.uploadFileName, 'ray-site_safety_20261206_090412.jpg');
    });
  });

  group('GeoStamp', () {
    test('encodes the upload copy as JPEG', () {
      final pixels = Uint8List(8 * 6 * 4)..fillRange(0, 8 * 6 * 4, 200);
      final jpeg = GeoStamp.encodeJpeg(pixels, 8, 6);
      expect(jpeg.sublist(0, 3), [0xFF, 0xD8, 0xFF]);
      final decoded = img.decodeJpg(jpeg)!;
      expect([decoded.width, decoded.height], [8, 6]);
    });

    testWidgets('the stamped photo keeps its size and carries the logo top-left', (tester) async {
      final details = GeoStampDetails(
        kind: StampKind.checkIn,
        personName: 'Test User',
        at: DateTime(2026, 12, 6, 9, 0),
        location: const AttendanceLocation(lat: 23.03, lng: 72.58, accuracy: 8),
      );
      final png = await tester.runAsync(() => GeoStamp.render(solidPng(800, 600), details));
      final stamped = img.decodePng(png!)!;
      expect([stamped.width, stamped.height], [800, 600]);
      // The logo's light backing starts 3% in from the top-left corner; the photo there was dark.
      final backing = stamped.getPixel(30, 30);
      expect(backing.r, greaterThan(150));
      final corner = stamped.getPixel(5, 5);
      expect(corner.r, lessThan(60));
    });

    testWidgets('the upload copy is a JPEG at most 1024 px on its long side, logo included', (tester) async {
      final details = GeoStampDetails(
        kind: StampKind.siteReport,
        personName: 'Test User',
        at: DateTime(2026, 12, 6, 17, 0),
        location: null,
      );
      final jpeg = await tester.runAsync(() => GeoStamp.renderForUpload(solidPng(1600, 1200), details));
      expect(jpeg!.sublist(0, 3), [0xFF, 0xD8, 0xFF]);
      final decoded = img.decodeJpg(jpeg)!;
      expect([decoded.width, decoded.height], [1024, 768]);
      expect(decoded.getPixel(40, 40).r, greaterThan(150));
    });
  });

  group('daily report models', () {
    final json = {
      '_id': 'r1',
      'project': {'_id': 'p1', 'name': 'Test Project'},
      'reportDate': '2026-12-06T00:00:00.000Z',
      'status': 'acknowledged',
      'acknowledgedBy': {'name': 'Test Manager'},
      'activities': [
        {'description': 'PCC', 'category': 'construction', 'hoursSpent': 6, 'boqId': 'b1', 'boqItemId': 'i1', 'quantityDone': 20, 'unit': 'm3'},
      ],
      'blockers': [
        {'_id': 'k1', 'description': 'Pump down', 'severity': 'high', 'isResolved': true},
      ],
      'weather': {'condition': 'rain', 'remarks': 'Afternoon shower'},
      'manpower': [
        {'trade': 'mason', 'ownCount': 4, 'subcontractorCount': 6},
      ],
      'hindrances': [
        {'description': 'Rain', 'fromTime': '14:00', 'toTime': '15:30', 'cause': 'weather'},
      ],
      'photos': [
        {'_id': 'ph1', 'takenAt': '2026-12-06T10:00:00.000Z', 'lat': 23.0, 'lng': 72.5},
      ],
      'customFieldValues': {'pour': 'Slab 2'},
    };

    test('a report reads its site diary, photos and lock state', () {
      final report = DailyReport.fromJson(json);
      expect(report.day, DateTime(2026, 12, 6));
      expect(report.projectName, 'Test Project');
      expect(report.editable, isFalse);
      expect(report.activities.single.quantityDone, 20);
      expect(report.blockers.single.id, 'k1');
      expect(report.blockers.single.resolved, isTrue);
      expect(report.weather, 'rain');
      expect(report.workers, 10);
      expect(report.hindrances.single.toTime, '15:30');
      expect(report.photos.single.lat, 23.0);
      expect(report.customFieldValues['pour'], 'Slab 2');
    });

    test('the form sends every field so an edit can clear one, and keeps blocker ids', () {
      final body = DailyReportInput(
        day: DateTime(2026, 12, 6),
        activities: const [
          ReportActivity(description: 'PCC', category: 'construction', hoursSpent: 6, boqId: 'b1', boqItemId: 'i1', quantityDone: 20, unit: 'm3'),
          ReportActivity(description: 'Shuttering', category: 'construction', hoursSpent: 2, quantityCompleted: '40 sqm'),
        ],
        blockers: const [ReportBlocker(id: 'k1', description: 'Pump down', severity: 'high')],
        nextSteps: const [],
        notes: '',
        weather: null,
        weatherRemarks: '',
        manpower: const [ManpowerEntry(trade: 'mason', ownCount: 4, subcontractorCount: 6)],
        equipment: const [],
        materialsReceived: const [MaterialEntry(item: 'Cement', quantity: 50, unit: 'bags')],
        materialsConsumed: const [],
        hindrances: const [],
        safetyObservations: '',
        financials: null,
        customFieldValues: null,
      ).toJson();
      expect(body['reportDate'], '2026-12-06');
      expect(body['weather'], isNull);
      expect(body.containsKey('weather'), isTrue);
      expect(body.containsKey('financials'), isFalse);
      expect(body.containsKey('customFieldValues'), isFalse);
      final activities = body['activities'] as List;
      expect(activities[0], containsPair('boqItemId', 'i1'));
      expect(activities[1], isNot(contains('boqId')));
      expect(activities[1], containsPair('quantityCompleted', '40 sqm'));
      expect((body['blockers'] as List).single, containsPair('_id', 'k1'));
    });

    test('a template lists the required work categories still missing', () {
      final template = ReportTemplate.fromJson({
        'version': 2,
        'customFields': [
          {'key': 'pour', 'label': 'Pour', 'type': 'select', 'options': ['Slab 1', 'Slab 2'], 'required': true},
        ],
        'requiredActivityCategories': ['construction', 'inspection'],
        'requireNextSteps': true,
      });
      expect(template.fields.single.options, ['Slab 1', 'Slab 2']);
      expect(template.requireNextSteps, isTrue);
      expect(
        template.missingCategories(const [ReportActivity(description: 'x', category: 'construction', hoursSpent: 1)]),
        ['inspection'],
      );
    });
  });

  group('site records', () {
    test('incident statuses decide what is left to do', () {
      SafetyIncident incident(String status) => SafetyIncident.fromJson({
            '_id': 'i1',
            'category': 'hazard',
            'severity': 'high',
            'description': 'Open shaft',
            'status': status,
            'photos': [{}, {}],
          });
      expect(incident('investigating').finished, isFalse);
      expect(incident('closed').finished, isTrue);
      expect(incident('open').photoCount, 2);
    });

    test('requesters cancel pending requests and confirm approved or fulfilled ones', () {
      MaterialRequest request(String status) => MaterialRequest.fromJson({
            '_id': 'm1',
            'items': [
              {'name': 'Cement', 'quantity': 10},
            ],
            'status': status,
            'receivedNote': status == 'received' ? '2 bags short' : null,
          });
      expect(request('pending').cancellable, isTrue);
      expect(request('approved').cancellable, isFalse);
      expect(request('approved').receivable, isTrue);
      expect(request('fulfilled').receivable, isTrue);
      expect(request('received').receivable, isFalse);
      expect(request('received').receivedNote, '2 bags short');
    });

    test('incident and request statuses are translated in every language', () {
      for (final code in ['en', 'hi', 'gu']) {
        final l10n = lookupAppLocalizations(Locale(code));
        for (final status in ['investigating', 'closed', 'received', 'cancelled', 'submitted', 'draft']) {
          expect(statusWord(l10n, status), isNot(status), reason: '$code: $status');
        }
      }
    });
  });

  group('ReportService', () {
    test('lists open projects the user is on, leaving out department-only ones', () async {
      Uri? asked;
      final service = ReportService(await apiReplying((request) async {
        asked = request.url;
        return http.Response(
          jsonEncode([
            {'_id': 'p2', 'name': 'Zeta Tower'},
            {'_id': 'p3', 'name': 'Dept Project', 'isBasicView': true},
            {'_id': 'p1', 'name': 'alpha Mall'},
          ]),
          200,
        );
      }));
      final projects = await service.myProjects();
      expect(asked!.queryParameters['status'], 'planning,active,on-hold');
      expect(projects.map((p) => p.id), ['p1', 'p2']);
    });

    test('a create carries the form\'s Idempotency-Key', () async {
      String? key;
      final service = ReportService(await apiReplying((request) async {
        key = request.headers['Idempotency-Key'];
        return http.Response(
          jsonEncode({
            'data': {'_id': 'r1', 'project': 'p1', 'reportDate': '2026-12-06T00:00:00.000Z', 'status': 'submitted'},
          }),
          201,
        );
      }));
      final report = await service.submitDaily(
        'p1',
        DailyReportInput(
          day: DateTime(2026, 12, 6),
          activities: const [ReportActivity(description: 'x', category: 'other', hoursSpent: 1)],
          blockers: const [],
          nextSteps: const [],
          notes: '',
          weather: null,
          weatherRemarks: '',
          manpower: const [],
          equipment: const [],
          materialsReceived: const [],
          materialsConsumed: const [],
          hindrances: const [],
          safetyObservations: '',
          financials: null,
          customFieldValues: null,
        ),
        requestId: 'formkeyformkey01',
      );
      expect(key, 'formkeyformkey01');
      expect(report.projectId, 'p1');
    });
  });

  group('SitePhotoQueue', () {
    late Directory root;

    setUp(() async => root = await Directory.systemTemp.createTemp('ray_site_photo_queue_test'));
    tearDown(() => root.delete(recursive: true));

    Future<SitePhotoQueue> queueReplying(Future<http.Response> Function(http.BaseRequest request) reply) async {
      final queue = SitePhotoQueue(await apiReplying(reply), photoRoot: () async => root);
      await queue.loadFor('u1');
      return queue;
    }

    Future<void> addReportPhoto(SitePhotoQueue queue, String id) => queue.add(
          id: id,
          target: SitePhotoTarget.report,
          recordId: 'r1',
          projectId: 'p1',
          jpeg: Uint8List.fromList([0xFF, 0xD8, 0xFF, 0xD9]),
          takenAt: DateTime.utc(2026, 12, 6, 10),
          location: const AttendanceLocation(lat: 23.03, lng: 72.58, accuracy: 9),
        );

    test('uploads with when and where the photo was taken, under its key, then deletes the file', () async {
      final requests = <http.BaseRequest>[];
      final queue = await queueReplying((request) async {
        requests.add(request);
        return http.Response(jsonEncode({'success': true}), 201);
      });
      await addReportPhoto(queue, 'photokeyphotokey');
      final outcome = await queue.sync();
      expect(outcome.uploaded, 1);
      expect(queue.items, isEmpty);
      final url = requests.single.url;
      expect(url.path, endsWith('/projects/p1/reports/r1/photos'));
      expect(url.queryParameters['takenAt'], '2026-12-06T10:00:00.000Z');
      expect(url.queryParameters['lat'], '23.03');
      expect(requests.single.headers['Idempotency-Key'], 'photokeyphotokey');
      expect(File('${root.path}/site_photos/photokeyphotokey.jpg').existsSync(), isFalse);
    });

    test('keeps a photo on a network failure and backs off; a refusal is kept with its reason', () async {
      var status = 503;
      final queue = await queueReplying((request) async =>
          http.Response(jsonEncode({'message': status == 409 ? 'A report can hold at most 5 photos' : 'Down'}), status));
      await addReportPhoto(queue, 'photokeyphotokey');

      expect((await queue.sync()).uploaded, 0);
      expect(queue.waiting.single.attempts, 1);
      expect(queue.waiting.single.retryAt, isNotNull);
      expect((await queue.sync()).uploaded, 0, reason: 'still backing off');

      status = 409;
      final refused = await queue.sync(force: true);
      expect(refused.refused, 1);
      expect(queue.refused.single.refusedReason, 'A report can hold at most 5 photos');
      expect((await queue.sync(force: true)).refused, 0, reason: 'a refused photo is not resent on its own');

      await queue.dismiss([queue.refused.single.id]);
      expect(queue.items, isEmpty);
    });

    test('incident photos go to the incident endpoint and survive a restart', () async {
      final api = await apiReplying((request) async => http.Response('{}', 503));
      final queue = SitePhotoQueue(api, photoRoot: () async => root);
      await queue.loadFor('u1');
      await queue.add(
        id: 'incidentkey00001',
        target: SitePhotoTarget.incident,
        recordId: 'i1',
        jpeg: Uint8List.fromList([0xFF, 0xD8, 0xFF, 0xD9]),
        takenAt: DateTime.utc(2026, 12, 6, 10),
      );
      final restored = SitePhotoQueue(api, photoRoot: () async => root);
      await restored.loadFor('u1');
      expect(restored.items.single.uploadPath, '/incidents/i1/photos');
      expect(restored.items.single.location, isNull);
    });
  });

  group('FormDrafts', () {
    late Directory root;

    setUp(() async {
      SharedPreferences.setMockInitialValues({});
      root = await Directory.systemTemp.createTemp('ray_site_drafts_test');
    });
    tearDown(() => root.delete(recursive: true));

    test('keeps photos with the draft, by file name, and clears them with it', () async {
      final drafts = FormDrafts(root: () async => root);
      final source = File('${root.path}/camera.jpg')..writeAsBytesSync([1, 2, 3]);
      final photo = (await drafts.keepPhoto('u1', source.path, DateTime.utc(2026, 12, 6, 9)))
          .withLocation(const AttendanceLocation(lat: 1, lng: 2));
      await drafts.save('u1', 'dpr', {
        'notes': 'half done',
        'photos': [FormDrafts.photoToJson(photo)],
      });

      final draft = (await drafts.load('u1', 'dpr'))!;
      expect(draft['notes'], 'half done');
      final photos = await drafts.photosFromJson('u1', draft['photos']);
      expect(photos.single.file.path, photo.file.path);
      expect(photos.single.location!.lat, 1);
      expect(await drafts.load('u2', 'dpr'), isNull, reason: 'drafts are per user');

      await drafts.clear('u1', 'dpr', photos);
      expect(await drafts.load('u1', 'dpr'), isNull);
      expect(photo.file.existsSync(), isFalse);
    });

    test('ignores photo names that try to leave the drafts folder', () async {
      final drafts = FormDrafts(root: () async => root);
      final photos = await drafts.photosFromJson('u1', [
        {'name': '../../secret.jpg', 'takenAt': '2026-12-06T09:00:00.000Z'},
      ]);
      expect(photos, isEmpty);
    });
  });
}
