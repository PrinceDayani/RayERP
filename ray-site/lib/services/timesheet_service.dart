import 'package:flutter/foundation.dart';

import '../models/site_records.dart';
import '../models/timesheet.dart';
import '../utils/dates.dart';
import 'api_client.dart';

/// Work hours per project and day, submitted weekly to the team leader (`/timesheets`).
class TimesheetService {
  TimesheetService(this._api);

  final ApiClient _api;

  /// Bumped after every successful write or decision so open screens can reload.
  final ValueNotifier<int> revision = ValueNotifier(0);

  /// The week containing [day] (any date in the week).
  Future<TimesheetWeekView> myWeek(DateTime day) async {
    final data = await _api.get('/timesheets/me/week', query: {'weekStart': isoDay(day)}) as Map<String, dynamic>;
    return TimesheetWeekView.fromJson(data['data'] as Map<String, dynamic>);
  }

  /// Replaces every entry of [day]. Returns the saved day and the new week total.
  Future<SavedDay> saveDay(DateTime day, List<TimesheetEntry> entries) async {
    final data = await _api.put('/timesheets/me/days/${isoDay(day)}', {
      'entries': [for (final e in entries) e.toRequestJson()],
    }) as Map<String, dynamic>;
    revision.value++;
    return SavedDay.fromJson(data['data'] as Map<String, dynamic>);
  }

  /// Sends the week to the team leader. Retries of one submit reuse [requestId].
  Future<TimesheetWeek> submit(DateTime weekStart, {required String requestId}) async {
    final data = await _api.post(
      '/timesheets/me/weeks/${isoDay(weekStart)}/submit',
      const {},
      headers: {'Idempotency-Key': requestId},
    ) as Map<String, dynamic>;
    revision.value++;
    return TimesheetWeek.fromJson(data['data'] as Map<String, dynamic>);
  }

  /// Takes a submitted week back to draft.
  Future<TimesheetWeek> recall(DateTime weekStart) async {
    final data = await _api.post('/timesheets/me/weeks/${isoDay(weekStart)}/recall', const {}) as Map<String, dynamic>;
    revision.value++;
    return TimesheetWeek.fromJson(data['data'] as Map<String, dynamic>);
  }

  /// The caller's projects by name; a [query] of 2 or more characters filters them (people who
  /// may see every project also get matching projects they are not on).
  Future<List<TimesheetProject>> projects({String query = ''}) async {
    final q = query.trim();
    final data = await _api.get('/timesheets/me/projects', query: q.length >= 2 ? {'q': q} : null) as Map<String, dynamic>;
    return [
      for (final p in data['data'] as List)
        if (p is Map<String, dynamic>) TimesheetProject.fromJson(p),
    ];
  }

  /// Weeks of the caller's team with [status] (draft, submitted, approved or rejected), never the
  /// caller's own. [weekStart] is any date in the wanted week.
  Future<Paged<TimesheetWeek>> teamWeeks({required String status, DateTime? weekStart, int page = 1}) async {
    final data = await _api.get('/timesheets/team/weeks', query: {
      'status': status,
      if (weekStart != null) 'weekStart': isoDay(weekStart),
      'page': '$page',
    }) as Map<String, dynamic>;
    return Paged.fromResponse(data, TimesheetWeek.fromJson);
  }

  Future<TimesheetWeekView> teamWeek(String id) async {
    final data = await _api.get('/timesheets/team/weeks/$id') as Map<String, dynamic>;
    return TimesheetWeekView.fromJson(data['data'] as Map<String, dynamic>);
  }

  /// [reason] is required to reject (3 to 500 characters).
  Future<void> decide(String id, {required bool approve, String? reason}) async {
    await _api.post('/timesheets/team/weeks/$id/decide', {
      'action': approve ? 'approve' : 'reject',
      if (!approve) 'reason': reason,
    });
    revision.value++;
  }
}
