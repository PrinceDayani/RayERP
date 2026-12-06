import '../models/project_ref.dart';
import '../utils/dates.dart';
import 'api_client.dart';

class ReportService {
  ReportService(this._api);

  final ApiClient _api;

  /// Projects the user is assigned to, plus their department's projects.
  Future<List<ProjectRef>> myProjects() async {
    final data = await _api.get('/projects');
    final list = data is List ? data : (data as Map<String, dynamic>)['data'] as List;
    return list.map((json) => ProjectRef.fromJson(json as Map<String, dynamic>)).toList()
      ..sort((a, b) => a.name.toLowerCase().compareTo(b.name.toLowerCase()));
  }

  Future<void> submitDaily({
    required String projectId,
    required DateTime day,
    required List<ReportActivity> activities,
    required List<ReportBlocker> blockers,
    required List<String> nextSteps,
    String? notes,
  }) async {
    await _api.post('/projects/$projectId/reports', {
      'reportDate': isoDay(day),
      'reportType': 'daily',
      'activities': [for (final a in activities) a.toJson()],
      'blockers': [for (final b in blockers) b.toJson()],
      'nextSteps': nextSteps,
      if (notes != null && notes.isNotEmpty) 'notes': notes,
      'status': 'submitted',
    });
  }
}
