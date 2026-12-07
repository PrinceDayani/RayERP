import 'package:flutter/foundation.dart';

import '../models/daily_report.dart';
import '../models/project_ref.dart';
import '../models/site_records.dart';
import '../utils/dates.dart';
import 'api_client.dart';
import 'site_photo_queue.dart';

class ReportService {
  ReportService(this._api, {SitePhotoQueue? photoUploads}) : photoUploads = photoUploads ?? SitePhotoQueue(_api);

  final ApiClient _api;

  /// Daily report and safety incident photos waiting to upload.
  final SitePhotoQueue photoUploads;

  /// Bumped after every successful write so open lists reload.
  final ValueNotifier<int> revision = ValueNotifier(0);

  /// Project statuses a site can still report on.
  static const openProjectStatuses = 'planning,active,on-hold';

  /// Open projects the user is on (owner, manager, team or an explicit grant). Projects they only
  /// see through their department come back as a basic view and are left out: the server does not
  /// take reports for those.
  Future<List<ProjectRef>> myProjects() async {
    final data = await _api.get('/projects', query: {'status': openProjectStatuses});
    final list = data is List ? data : (data as Map<String, dynamic>)['data'] as List;
    return [
      for (final json in list.whereType<Map<String, dynamic>>())
        if (json['isBasicView'] != true) ProjectRef.fromJson(json),
    ]..sort((a, b) => a.name.toLowerCase().compareTo(b.name.toLowerCase()));
  }

  /// The project's report template; null when it has none.
  Future<ReportTemplate?> template(String projectId) async {
    final data = await _api.get('/projects/$projectId/report-template') as Map<String, dynamic>;
    final template = data['data'];
    return template is Map<String, dynamic> ? ReportTemplate.fromJson(template) : null;
  }

  /// Items of the project's active BOQ. Empty when it has none.
  Future<List<BoqItemRef>> boqItems(String projectId) async {
    final data = await _api.get('/boq/project/$projectId', query: {'status': 'active', 'limit': '1'})
        as Map<String, dynamic>;
    final boqs = (data['boqs'] as List?) ?? const [];
    if (boqs.isEmpty) return const [];
    final boq = boqs.first as Map<String, dynamic>;
    final boqId = boq['_id'].toString();
    return [
      for (final item in ((boq['items'] as List?) ?? const []).whereType<Map<String, dynamic>>())
        BoqItemRef.fromJson(boqId, item),
    ];
  }

  /// The user's own reports across their projects, newest first.
  Future<Paged<DailyReport>> myReports(String userId, {int page = 1}) async {
    final data = await _api.get('/reporting/feed', query: {'userIds': userId, 'page': '$page', 'limit': '20'})
        as Map<String, dynamic>;
    return Paged.fromResponse(data, DailyReport.fromJson);
  }

  /// The user's own report for [projectId] on [day], if they already sent one.
  Future<DailyReport?> myReportOn(String userId, String projectId, DateTime day) async {
    final data = await _api.get('/reporting/feed', query: {
      'userIds': userId,
      'projectIds': projectId,
      'from': isoDay(day),
      'to': '${isoDay(day)}T23:59:59.999Z',
      'limit': '1',
    }) as Map<String, dynamic>;
    final list = data['data'] as List;
    return list.isEmpty ? null : DailyReport.fromJson(list.first as Map<String, dynamic>);
  }

  /// Creates the report. [requestId] is reused by every retry of the same form, so a report the
  /// server saved before the reply was lost comes back instead of a duplicate-date refusal.
  Future<DailyReport> submitDaily(String projectId, DailyReportInput input, {required String requestId}) async {
    final data = await _api.post('/projects/$projectId/reports', input.toJson(), headers: {'Idempotency-Key': requestId})
        as Map<String, dynamic>;
    revision.value++;
    return DailyReport.fromJson(data['data'] as Map<String, dynamic>);
  }

  /// Replaces the content of the user's own, not yet acknowledged, report.
  Future<DailyReport> updateDaily(String projectId, String reportId, DailyReportInput input) async {
    final body = input.toJson()..remove('reportDate');
    final data = await _api.put('/projects/$projectId/reports/$reportId', body) as Map<String, dynamic>;
    revision.value++;
    return DailyReport.fromJson(data['data'] as Map<String, dynamic>);
  }

  Future<Uint8List> photo(String projectId, String reportId, String photoId) =>
      _api.getBytes('/projects/$projectId/reports/$reportId/photos/$photoId');
}
