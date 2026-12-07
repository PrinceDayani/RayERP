import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../utils/device_fingerprint.dart';
import 'api_client.dart';

/// Someone HR has on record, offered on "Who are you?".
class JoinPerson {
  final String employeeId;
  final String name;
  final String designation;

  /// Null when HR has no phone for them.
  final String? phoneLast4;

  /// Name of their reporting authority, so the person can confirm they picked themselves.
  final String? reportsTo;

  const JoinPerson({
    required this.employeeId,
    required this.name,
    required this.designation,
    this.phoneLast4,
    this.reportsTo,
  });

  factory JoinPerson.fromJson(Map<String, dynamic> json) => JoinPerson(
        employeeId: json['employeeId'].toString(),
        name: (json['name'] ?? '').toString(),
        designation: (json['designation'] ?? '').toString(),
        phoneLast4: json['phoneLast4'] as String?,
        reportsTo: json['reportsTo'] is String && (json['reportsTo'] as String).isNotEmpty ? json['reportsTo'] as String : null,
      );
}

/// A new joiner's account waiting for a reviewer to confirm who they are.
class JoinClaim {
  final String userId;
  final String employeeId;
  final String name;
  final String designation;
  final String email;
  final DateTime? requestedAt;

  const JoinClaim({
    required this.userId,
    required this.employeeId,
    required this.name,
    required this.designation,
    required this.email,
    this.requestedAt,
  });

  factory JoinClaim.fromJson(Map<String, dynamic> json) => JoinClaim(
        userId: json['userId'].toString(),
        employeeId: (json['employeeId'] ?? '').toString(),
        name: (json['name'] ?? '').toString(),
        designation: (json['designation'] ?? '').toString(),
        email: (json['email'] ?? '').toString(),
        requestedAt: DateTime.tryParse((json['requestedAt'] ?? '').toString())?.toLocal(),
      );
}

/// First-time joining: the shared HR joining login gives a short-lived join token (kept in memory by
/// the caller), the person picks themselves and sets their own login, and a reviewer confirms it.
class JoinService {
  JoinService(this._api);

  final ApiClient _api;

  /// Bumped after a reviewer decides on a joiner.
  final revision = ValueNotifier(0);

  /// The email of an account set up on this phone and still waiting for approval. Never the password.
  static const _pendingEmailKey = 'ray_site.pending_join_email';

  /// Returns the join token (valid for 30 minutes).
  Future<String> start(String email, String password) async {
    final reply = await _api.sendWithoutSession('POST', '/auth/join/start', body: {'email': email, 'password': password});
    return _field(reply, 'joinToken') as String;
  }

  Future<List<JoinPerson>> people(String joinToken, String query) async {
    final reply = await _api.sendWithoutSession('GET', '/auth/join/people', bearer: joinToken, query: {'q': query});
    return [for (final e in (reply as Map<String, dynamic>)['data'] as List) JoinPerson.fromJson(e as Map<String, dynamic>)];
  }

  /// Creates the person's own login on this phone; it works once their team leader approves.
  /// Returns that approver's name when the server sends it.
  Future<String?> claim(String joinToken, {required String employeeId, required String email, required String password}) async {
    final reply = await _api.sendWithoutSession(
      'POST',
      '/auth/join/claim',
      bearer: joinToken,
      body: {'employeeId': employeeId, 'email': email, 'password': password, 'deviceId': DeviceId.value},
    );
    final approver = _field(reply, 'approverName');
    return approver is String && approver.trim().isNotEmpty ? approver.trim() : null;
  }

  Future<String?> pendingEmail() async => (await SharedPreferences.getInstance()).getString(_pendingEmailKey);

  Future<void> savePendingEmail(String email) async =>
      (await SharedPreferences.getInstance()).setString(_pendingEmailKey, email);

  Future<void> clearPendingEmail() async => (await SharedPreferences.getInstance()).remove(_pendingEmailKey);

  /// Joiners waiting on the caller. A 403 means the caller does not review joiners.
  Future<List<JoinClaim>> pendingClaims() async {
    final reply = await _api.get('/auth/join/claims') as Map<String, dynamic>;
    return [for (final e in reply['data'] as List) JoinClaim.fromJson(e as Map<String, dynamic>)];
  }

  Future<void> decide(String userId, {required bool approve, String? reason}) async {
    await _api.post('/auth/join/claims/$userId/decide', {
      'action': approve ? 'approve' : 'reject',
      if (reason != null && reason.isNotEmpty) 'reason': reason,
    });
    revision.value++;
  }

  /// [key] at the top of the reply, or inside its `data` object.
  static Object? _field(Object? reply, String key) {
    if (reply is! Map) return null;
    final data = reply['data'];
    return reply[key] ?? (data is Map ? data[key] : null);
  }
}
