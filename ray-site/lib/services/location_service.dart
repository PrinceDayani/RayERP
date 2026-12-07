import 'dart:async';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:geocoding/geocoding.dart';
import 'package:geolocator/geolocator.dart';

import '../models/attendance_record.dart';

enum LocationProblem { gpsOff, blocked, permissionNeeded, preciseNeeded, noFix, unverified, tooCoarse }

enum LocationFix { none, locationSettings, appSettings }

/// Why a location could not be recorded. The screen turns [problem] into a message in the user's language.
class LocationFailure implements Exception {
  final LocationProblem problem;

  /// Measured radius, set for [LocationProblem.tooCoarse].
  final int? accuracyMeters;

  const LocationFailure(this.problem, {this.accuracyMeters});

  LocationFix get fix => switch (problem) {
        LocationProblem.gpsOff => LocationFix.locationSettings,
        LocationProblem.blocked || LocationProblem.preciseNeeded => LocationFix.appSettings,
        _ => LocationFix.none,
      };

  @override
  String toString() => 'LocationFailure($problem)';
}

class LocationService {
  /// Stop listening once a fix is at least this precise.
  static const double targetAccuracyMeters = 30;

  /// Coarser fixes are rejected: at this radius the address could belong to a neighbouring site.
  static const double maxAccuracyMeters = 150;

  /// Upper bound on how long a check-in waits for GPS to settle.
  static const Duration fixBudget = Duration(seconds: 20);

  static final _plusCode = RegExp(r'^[23456789CFGHJMPQRVWX]{2,8}\+[23456789CFGHJMPQRVWX]{0,3}$');

  /// Created on first use: the constructor binds to the platform plugin immediately.
  late final Geocoding _geocoding = Geocoding();

  Future<AttendanceLocation> capture() async {
    if (!await Geolocator.isLocationServiceEnabled()) {
      throw const LocationFailure(LocationProblem.gpsOff);
    }

    var permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.denied) {
      permission = await Geolocator.requestPermission();
    }
    if (permission == LocationPermission.deniedForever) throw const LocationFailure(LocationProblem.blocked);
    if (permission == LocationPermission.denied) throw const LocationFailure(LocationProblem.permissionNeeded);
    // "Approximate location" (Android 12+, iOS 14+) is kilometres wide and can never pass the policy.
    if (await Geolocator.getLocationAccuracy() == LocationAccuracyStatus.reduced) {
      throw const LocationFailure(LocationProblem.preciseNeeded);
    }

    final position = await _bestFix();
    final accuracy = measuredAccuracy(position);
    final problem = rejectionFor(accuracy);
    if (problem != null) throw problem;

    return AttendanceLocation(
      lat: position.latitude,
      lng: position.longitude,
      accuracy: accuracy,
      address: await _addressFor(position.latitude, position.longitude),
      isMocked: position.isMocked,
    );
  }

  /// Why a fix cannot be recorded, or null when it is precise enough. [accuracyMeters] is null
  /// when the platform did not measure accuracy, which is unverifiable rather than exact.
  @visibleForTesting
  static LocationFailure? rejectionFor(double? accuracyMeters) {
    if (accuracyMeters == null) return const LocationFailure(LocationProblem.unverified);
    if (accuracyMeters > maxAccuracyMeters) {
      return LocationFailure(LocationProblem.tooCoarse, accuracyMeters: accuracyMeters.round());
    }
    return null;
  }

  /// Accuracy radius in metres, or null when the platform did not measure it. `accuracy` is a 0.0
  /// placeholder when unmeasured, and iOS reports a negative value for an invalid fix.
  @visibleForTesting
  static double? measuredAccuracy(Position fix) => fix.hasAccuracy && fix.accuracy >= 0 ? fix.accuracy : null;

  /// Most precise measured fix of two; a fix without measured accuracy never wins over one with it.
  @visibleForTesting
  static bool isBetterFix({required Position candidate, required Position current}) {
    final candidateAccuracy = measuredAccuracy(candidate);
    if (candidateAccuracy == null) return false;
    final currentAccuracy = measuredAccuracy(current);
    return currentAccuracy == null || candidateAccuracy < currentAccuracy;
  }

  /// Joins geocoder fields into one readable line. Android often puts a Plus Code in `name` and the
  /// whole address line in `street`, so Plus Codes are dropped and parts already contained in a
  /// longer part are skipped.
  @visibleForTesting
  static String? formatAddress(Iterable<String?> parts) {
    final kept = <String>[];
    for (final part in parts) {
      final value = (part ?? '')
          .split(',')
          .map((segment) => segment.trim())
          .where((segment) => segment.isNotEmpty && !_plusCode.hasMatch(segment))
          .join(', ');
      if (value.isEmpty) continue;
      final lower = value.toLowerCase();
      if (kept.any((k) => k.toLowerCase().contains(lower))) continue;
      kept
        ..removeWhere((k) => lower.contains(k.toLowerCase()))
        ..add(value);
    }
    return kept.isEmpty ? null : kept.join(', ');
  }

  /// Listens for up to [fixBudget] and keeps the best fix, stopping early at [targetAccuracyMeters].
  /// The first fix is often a coarse cell/Wi-Fi estimate taken before satellites lock on.
  Future<Position> _bestFix() async {
    Position? best;
    final settled = Completer<void>();
    final subscription = Geolocator.getPositionStream(locationSettings: _streamSettings()).listen(
      (fix) {
        final current = best;
        if (current == null || isBetterFix(candidate: fix, current: current)) best = fix;
        final accuracy = measuredAccuracy(best!);
        if (accuracy != null && accuracy <= targetAccuracyMeters && !settled.isCompleted) {
          settled.complete();
        }
      },
      onError: (Object error, StackTrace stackTrace) {
        if (!settled.isCompleted) settled.completeError(error, stackTrace);
      },
      onDone: () {
        if (!settled.isCompleted) settled.complete();
      },
      cancelOnError: true,
    );

    try {
      await settled.future.timeout(fixBudget, onTimeout: () {});
    } finally {
      await subscription.cancel();
    }

    final fix = best;
    if (fix == null) throw const LocationFailure(LocationProblem.noFix);
    return fix;
  }

  static LocationSettings _streamSettings() => Platform.isAndroid
      ? AndroidSettings(accuracy: LocationAccuracy.best, intervalDuration: const Duration(seconds: 1))
      : AppleSettings(accuracy: LocationAccuracy.best);

  Future<void> openFix(LocationFix fix) async {
    switch (fix) {
      case LocationFix.locationSettings:
        await Geolocator.openLocationSettings();
      case LocationFix.appSettings:
        await Geolocator.openAppSettings();
      case LocationFix.none:
        break;
    }
  }

  Future<String?> _addressFor(double lat, double lng) async {
    try {
      // The address is a nicety on the stamp; a weak data link must not hold up the mark
      final placemarks = await _geocoding.placemarkFromCoordinates(lat, lng).timeout(const Duration(seconds: 4));
      if (placemarks.isEmpty) return null;
      final p = placemarks.first;
      return formatAddress([p.name, p.street, p.subLocality, p.locality, p.administrativeArea, p.postalCode]);
    } on Exception {
      // Reverse geocoding needs network and a platform geocoder (so it fails offline). The coordinates
      // are the record; the address is a readability extra, so attendance is never blocked on it.
      return null;
    }
  }
}
