import 'package:flutter/foundation.dart';

import '../models/leave.dart';
import '../models/site_records.dart';
import '../utils/dates.dart';
import 'api_client.dart';

class LeaveService {
  LeaveService(this._api);

  final ApiClient _api;

  /// Bumped after a successful application so open screens reload.
  final ValueNotifier<int> revision = ValueNotifier(0);

  Future<MyLeaves> mine() async {
    final data = await _api.get('/leaves/me') as Map<String, dynamic>;
    return MyLeaves.fromJson(data['data'] as Map<String, dynamic>);
  }

  /// Sends only the fields an employee may set; status and approver are decided by managers.
  Future<void> apply({
    required String employeeId,
    required String leaveType,
    required DateTime start,
    required DateTime end,
    required String reason,
  }) async {
    await _api.post('/leaves', {
      'employee': employeeId,
      'leaveType': leaveType,
      'startDate': isoDay(start),
      'endDate': isoDay(end),
      'reason': reason,
    });
    revision.value++;
  }

  /// Pending requests from the reviewer's team (their own never appear).
  Future<Paged<LeaveRecord>> pending({int page = 1}) async {
    final data = await _api.get('/leaves/pending', query: {'page': '$page'}) as Map<String, dynamic>;
    return Paged.fromResponse(data, LeaveRecord.fromJson);
  }

  Future<void> decide(String id, {required bool approve, String? reason}) async {
    await _api.put('/leaves/$id/status', {
      'status': approve ? 'approved' : 'rejected',
      if (!approve && reason != null) 'rejectionReason': reason,
    });
    revision.value++;
  }
}
