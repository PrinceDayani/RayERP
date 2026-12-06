import '../models/role.dart';
import '../models/team_reports.dart';
import '../models/site_records.dart';
import 'api_client.dart';

/// Hierarchy-aware reporting: the caller's role, team timesheet, management dashboard, site reports.
class TeamService {
  TeamService(this._api);

  final ApiClient _api;

  Future<MyRole> myRole() async {
    final data = await _api.get('/team-reports/me') as Map<String, dynamic>;
    return MyRole.fromJson(data['data'] as Map<String, dynamic>);
  }

  Future<Timesheet> timesheet(DateTime month) async {
    final data = await _api.get('/team-reports/timesheet', query: {
      'month': '${month.month}',
      'year': '${month.year}',
    }) as Map<String, dynamic>;
    return Timesheet.fromJson(data['data'] as Map<String, dynamic>);
  }

  Future<Dashboard> dashboard() async {
    final data = await _api.get('/team-reports/dashboard') as Map<String, dynamic>;
    return Dashboard.fromJson(data['data'] as Map<String, dynamic>);
  }

  Future<Paged<SiteReport>> siteReports({int page = 1}) async {
    final data = await _api.get('/team-reports/site-reports', query: {'page': '$page'}) as Map<String, dynamic>;
    return Paged.fromResponse(data, SiteReport.fromJson);
  }
}
