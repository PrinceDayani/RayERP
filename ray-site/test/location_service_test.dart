import 'package:flutter_test/flutter_test.dart';
import 'package:geolocator/geolocator.dart';
import 'package:ray_site/services/location_service.dart';

Position fix({required double accuracy, bool hasAccuracy = true}) => Position(
      latitude: 19.07609,
      longitude: 72.87766,
      timestamp: DateTime.utc(2026, 12, 6, 3, 34),
      accuracy: accuracy,
      hasAccuracy: hasAccuracy,
      altitude: 0,
      altitudeAccuracy: 0,
      heading: 0,
      headingAccuracy: 0,
      speed: 0,
      speedAccuracy: 0,
    );

void main() {
  group('rejectionFor', () {
    test('accepts fixes up to the maximum radius', () {
      expect(LocationService.rejectionFor(8), isNull);
      expect(LocationService.rejectionFor(LocationService.maxAccuracyMeters), isNull);
    });

    test('rejects coarser fixes and reports the measured radius', () {
      final failure = LocationService.rejectionFor(151)!;
      expect(failure.problem, LocationProblem.tooCoarse);
      expect(failure.accuracyMeters, 151);
      expect(LocationService.rejectionFor(2400)!.accuracyMeters, 2400);
    });

    test('rejects a fix whose accuracy was not measured', () {
      expect(LocationService.rejectionFor(null)!.problem, LocationProblem.unverified);
    });
  });

  group('formatAddress', () {
    test('drops Plus Codes and parts already inside the full address line', () {
      expect(
        LocationService.formatAddress([
          '7JFJ+2C',
          '7JFJ+2C, Test Road, Test Area, Test City, Test State 000000, India',
          'Test Area',
          'Test City',
          'Test State',
          '000000',
        ]),
        'Test Road, Test Area, Test City, Test State 000000, India',
      );
    });

    test('joins separate components when there is no full line', () {
      expect(
        LocationService.formatAddress(['Gate 2', 'Test Road', null, 'Test City', '', 'Test City']),
        'Gate 2, Test Road, Test City',
      );
    });

    test('returns null when nothing readable is left', () {
      expect(LocationService.formatAddress(['8FVC+9G', null, '']), isNull);
    });
  });

  group('measuredAccuracy', () {
    test('treats the unmeasured 0.0 placeholder as unknown, not perfect', () {
      expect(LocationService.measuredAccuracy(fix(accuracy: 0, hasAccuracy: false)), isNull);
    });

    test('treats a negative iOS accuracy (invalid fix) as unknown', () {
      expect(LocationService.measuredAccuracy(fix(accuracy: -1)), isNull);
    });

    test('returns the radius for a measured fix', () {
      expect(LocationService.measuredAccuracy(fix(accuracy: 12.5)), 12.5);
    });
  });

  group('isBetterFix', () {
    test('prefers the smaller measured radius', () {
      expect(LocationService.isBetterFix(candidate: fix(accuracy: 12), current: fix(accuracy: 40)), isTrue);
      expect(LocationService.isBetterFix(candidate: fix(accuracy: 40), current: fix(accuracy: 12)), isFalse);
    });

    test('a measured fix beats an unmeasured one, never the other way round', () {
      final unmeasured = fix(accuracy: 0, hasAccuracy: false);
      expect(LocationService.isBetterFix(candidate: fix(accuracy: 90), current: unmeasured), isTrue);
      expect(LocationService.isBetterFix(candidate: unmeasured, current: fix(accuracy: 90)), isFalse);
    });
  });
}
