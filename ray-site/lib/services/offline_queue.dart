import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../models/attendance_record.dart';
import '../utils/errors.dart';
import 'api_client.dart';
import 'attendance_service.dart';

/// A check-in/out recorded with no connection, waiting to be sent with its original time.
class QueuedMark {
  final String id;
  final MarkKind kind;
  final DateTime capturedAt;
  final AttendanceLocation location;

  const QueuedMark({required this.id, required this.kind, required this.capturedAt, required this.location});

  factory QueuedMark.fromJson(Map<String, dynamic> json) => QueuedMark(
        id: json['id'] as String,
        kind: MarkKind.values.byName(json['kind'] as String),
        capturedAt: DateTime.parse(json['capturedAt'] as String).toLocal(),
        location: AttendanceLocation.fromJson(json['location'] as Map<String, dynamic>),
      );

  Map<String, dynamic> toJson() => {
        'id': id,
        'kind': kind.name,
        'capturedAt': capturedAt.toUtc().toIso8601String(),
        'location': location.toRequestJson(),
      };

  bool isOn(DateTime localDay) =>
      capturedAt.year == localDay.year && capturedAt.month == localDay.month && capturedAt.day == localDay.day;
}

class SyncOutcome {
  final int synced;

  /// Server messages for entries it refused (e.g. older than 24 h); those entries are dropped.
  final List<String> rejected;

  const SyncOutcome({this.synced = 0, this.rejected = const []});
}

/// Per-user queue persisted on the phone, so entries survive app restarts and are never sent
/// under a different account that signs in on the same phone.
class OfflineQueue extends ChangeNotifier {
  List<QueuedMark> _items = [];
  String? _userId;
  bool _syncing = false;

  List<QueuedMark> get items => List.unmodifiable(_items);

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

  /// Sends entries oldest first. Stops at the first connection problem (the rest stay queued);
  /// drops entries the server refuses with a 4xx, reporting why.
  Future<SyncOutcome> sync(AttendanceService attendance) async {
    if (_syncing || _items.isEmpty) return const SyncOutcome();
    _syncing = true;
    var synced = 0;
    final rejected = <String>[];
    try {
      while (_items.isNotEmpty) {
        final mark = _items.first;
        try {
          if (mark.kind == MarkKind.checkIn) {
            await attendance.checkIn(mark.location, capturedAt: mark.capturedAt);
          } else {
            await attendance.checkOut(mark.location, capturedAt: mark.capturedAt);
          }
          synced++;
        } on ApiException catch (e) {
          final refused = e.statusCode >= 400 && e.statusCode < 500 && e.statusCode != 401;
          if (!refused) break;
          rejected.add(e.message);
        } on Exception catch (e) {
          if (isNetworkError(e)) break;
          rethrow;
        }
        _items = _items.sublist(1);
        await _save();
      }
    } finally {
      _syncing = false;
    }
    return SyncOutcome(synced: synced, rejected: rejected);
  }

  Future<void> _save() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_key, jsonEncode([for (final m in _items) m.toJson()]));
    notifyListeners();
  }
}
