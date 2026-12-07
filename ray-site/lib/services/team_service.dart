import '../models/role.dart';
import '../models/team_reports.dart';
import '../models/site_records.dart';
import '../utils/dates.dart';
import 'api_client.dart';
import 'bulk_actions.dart';

/// Hierarchy-aware reporting (the caller's role, today's board, team timesheet, management
/// dashboard, site reports) and a reviewer's actions on their team's attendance.
class TeamService {
  TeamService(this._api);

  final ApiClient _api;

  Future<MyRole> myRole() async {
    final data = await _api.get('/team-reports/me') as Map<String, dynamic>;
    return MyRole.fromJson(data['data'] as Map<String, dynamic>);
  }

  /// Who marked today, who is away (leave, holiday, weekly off) and who is still expected.
  Future<TeamBoard> today() async {
    final data = await _api.get('/attendance/team-today') as Map<String, dynamic>;
    return TeamBoard.fromJson(data['data'] as Map<String, dynamic>);
  }

  /// A day for someone in the team who can't mark it themselves. It is recorded as marked by the
  /// caller and waits for approval by another reviewer.
  Future<void> markFor({
    required String employeeId,
    required DateTime day,
    required DateTime checkIn,
    DateTime? checkOut,
    required String status,
    required String reason,
  }) async {
    await _api.post('/attendance/team-mark', {
      'employee': employeeId,
      'date': isoDay(day),
      'checkIn': checkIn.toUtc().toIso8601String(),
      if (checkOut != null) 'checkOut': checkOut.toUtc().toIso8601String(),
      'status': status,
      'reason': reason,
    });
  }

  /// Corrects a team member's day; it goes back to approval by another reviewer.
  Future<void> correct(
    String recordId, {
    required DateTime checkIn,
    DateTime? checkOut,
    required String status,
    required String reason,
  }) async {
    await _api.put('/attendance/$recordId', {
      'checkIn': checkIn.toUtc().toIso8601String(),
      if (checkOut != null) 'checkOut': checkOut.toUtc().toIso8601String(),
      'status': status,
      'reason': reason,
    });
  }

  /// Approves or rejects each pending attendance record with the same checks as one at a time;
  /// every one is tried.
  Future<BulkOutcome> decideAttendance(List<String> ids, {required bool approve, String? reason}) =>
      runForEach(ids, (id) => _api.put('/attendance/$id/approve', {
            'action': approve ? 'approve' : 'reject',
            if (!approve && reason != null) 'rejectionReason': reason,
          }));

  /// Frees the person's account from the phone it is locked to; the next phone they sign in on takes its place.
  Future<void> resetPhone(String employeeId) async {
    await _api.post('/auth/devices/$employeeId/reset', const {});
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
