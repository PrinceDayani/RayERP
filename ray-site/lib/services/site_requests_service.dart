import 'package:flutter/foundation.dart';

import '../models/attendance_record.dart';
import '../models/site_records.dart';
import 'api_client.dart';

/// Material / equipment requests, safety incidents and announcements.
class SiteRequestsService {
  SiteRequestsService(this._api);

  final ApiClient _api;

  /// Bumped after every successful write so open lists reload.
  final ValueNotifier<int> revision = ValueNotifier(0);

  // Material requests

  /// [requestId] is reused by every retry of the same form, so a request the server saved before
  /// the reply was lost is not raised twice.
  Future<void> requestMaterials({
    required List<MaterialItem> items,
    String? projectId,
    DateTime? neededBy,
    required bool urgent,
    String? notes,
    required String requestId,
  }) async {
    await _api.post(
      '/material-requests',
      {
        'items': [for (final i in items) i.toJson()],
        'project': ?projectId,
        if (neededBy != null) 'neededBy': neededBy.toUtc().toIso8601String(),
        'priority': urgent ? 'urgent' : 'normal',
        if (notes != null && notes.isNotEmpty) 'notes': notes,
      },
      headers: {'Idempotency-Key': requestId},
    );
    revision.value++;
  }

  /// Withdraws the caller's own pending request.
  Future<void> cancelMaterialRequest(String id) async {
    await _api.put('/material-requests/$id/cancel', const {});
    revision.value++;
  }

  /// Confirms the caller's own approved or fulfilled request reached site.
  Future<void> markMaterialsReceived(String id, {String? note}) async {
    await _api.put('/material-requests/$id/received', {if (note != null && note.isNotEmpty) 'note': note});
    revision.value++;
  }

  Future<Paged<MaterialRequest>> myMaterialRequests({int page = 1}) async {
    final data = await _api.get('/material-requests/mine', query: {'page': '$page'}) as Map<String, dynamic>;
    return Paged.fromResponse(data, MaterialRequest.fromJson);
  }

  /// Team (leaders, read-only) or everyone's (management) requests in [status]; also says
  /// whether the caller may decide.
  Future<({Paged<MaterialRequest> page, bool canDecide})> materialRequestsToReview({
    String status = 'pending',
    int page = 1,
  }) async {
    final data = await _api.get('/material-requests', query: {'status': status, 'page': '$page'}) as Map<String, dynamic>;
    return (page: Paged.fromResponse(data, MaterialRequest.fromJson), canDecide: data['canDecide'] == true);
  }

  /// [action] is approve, reject or fulfil.
  Future<void> decideMaterialRequest(String id, String action, {String? note}) async {
    await _api.put('/material-requests/$id/decision', {
      'action': action,
      if (note != null && note.isNotEmpty) 'note': note,
    });
    revision.value++;
  }

  // Safety incidents

  /// [requestId] is reused by every retry of the same form, so an incident the server saved before
  /// the reply was lost is not reported twice.
  Future<SafetyIncident> reportIncident({
    required String category,
    required String severity,
    required String description,
    required DateTime occurredAt,
    String? projectId,
    AttendanceLocation? location,
    required String requestId,
  }) async {
    final data = await _api.post(
      '/incidents',
      {
        'category': category,
        'severity': severity,
        'description': description,
        'occurredAt': occurredAt.toUtc().toIso8601String(),
        'project': ?projectId,
        if (location != null)
          'location': {
            'lat': location.lat,
            'lng': location.lng,
            if (location.accuracy != null) 'accuracy': location.accuracy,
            if (location.address != null) 'address': location.address,
          },
      },
      headers: {'Idempotency-Key': requestId},
    ) as Map<String, dynamic>;
    revision.value++;
    return SafetyIncident.fromJson(data['data'] as Map<String, dynamic>);
  }

  Future<Paged<SafetyIncident>> myIncidents({int page = 1}) async {
    final data = await _api.get('/incidents/mine', query: {'page': '$page'}) as Map<String, dynamic>;
    return Paged.fromResponse(data, SafetyIncident.fromJson);
  }

  /// [status] is active (open, acknowledged, investigating), resolved (resolved, closed), or one status.
  Future<Paged<SafetyIncident>> incidentsToReview({String status = 'active', int page = 1}) async {
    final data = await _api.get('/incidents', query: {'status': status, 'page': '$page'}) as Map<String, dynamic>;
    return Paged.fromResponse(data, SafetyIncident.fromJson);
  }

  Future<void> updateIncident(String id, String status, {String? note}) async {
    await _api.put('/incidents/$id/status', {
      'status': status,
      if (note != null && note.isNotEmpty) 'note': note,
    });
    revision.value++;
  }

  // Announcements

  Future<({Paged<Announcement> page, bool canAnnounce})> announcements({int page = 1}) async {
    final data = await _api.get('/announcements', query: {'page': '$page'}) as Map<String, dynamic>;
    return (page: Paged.fromResponse(data, Announcement.fromJson), canAnnounce: data['canAnnounce'] == true);
  }

  Future<List<TeamOption>> announcementTeams() async {
    final data = await _api.get('/announcements/teams') as Map<String, dynamic>;
    return (data['data'] as List).map((e) => TeamOption.fromJson(e as Map<String, dynamic>)).toList();
  }

  Future<void> announce({required String title, required String body, String? teamLeaderUserId}) async {
    await _api.post('/announcements', {
      'title': title,
      'body': body,
      'audience': teamLeaderUserId == null ? 'all' : 'team',
      'teamLeader': ?teamLeaderUserId,
    });
    revision.value++;
  }

  Future<void> deleteAnnouncement(String id) async {
    await _api.delete('/announcements/$id');
    revision.value++;
  }
}
