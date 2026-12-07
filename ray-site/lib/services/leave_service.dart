import 'package:flutter/foundation.dart';

import '../models/leave.dart';
import '../models/site_records.dart';
import '../utils/dates.dart';
import 'api_client.dart';
import 'bulk_actions.dart';

Future<MyLeaves> _fetchMyLeaves(ApiClient api, {int page = 1}) async {
  final data = await api.get('/leaves/me', query: {'page': '$page'}) as Map<String, dynamic>;
  return MyLeaves.fromResponse(data);
}

class LeaveService {
  LeaveService(this._api);

  final ApiClient _api;

  /// Bumped after a successful application, cancellation or decision so open screens reload.
  final ValueNotifier<int> revision = ValueNotifier(0);

  /// The signed-in person's holidays and weekly offs.
  WorkCalendar get calendar => WorkCalendar.of(_api);

  /// One page of the signed-in person's own leave requests, newest first.
  Future<MyLeaves> mine({int page = 1}) => _fetchMyLeaves(_api, page: page);

  /// This year's balance per leave type.
  Future<Map<String, LeaveBalance>> balance() async {
    final data = await _api.get('/leaves/me/balance') as Map<String, dynamic>;
    return LeaveBalance.mapFromJson(data['data'] as Map<String, dynamic>);
  }

  /// The days a leave would be charged, counted by the server as it counts them on applying.
  Future<LeavePreview> preview({
    required String leaveType,
    required DateTime start,
    required DateTime end,
    String? halfDay,
  }) async {
    final data = await _api.get('/leaves/me/preview', query: {
      'type': leaveType,
      'start': isoDay(start),
      'end': isoDay(end),
      'halfDay': ?halfDay,
    }) as Map<String, dynamic>;
    return LeavePreview.fromJson(data['data'] as Map<String, dynamic>);
  }

  /// Sends only the fields an employee may set; status and approver are decided by managers.
  /// [halfDay] (`first` or `second`) is for a single day.
  Future<void> apply({
    required String employeeId,
    required String leaveType,
    required DateTime start,
    required DateTime end,
    required String reason,
    String? halfDay,
  }) async {
    await _api.post('/leaves', {
      'employee': employeeId,
      'leaveType': leaveType,
      'startDate': isoDay(start),
      'endDate': isoDay(end),
      'reason': reason,
      'halfDay': ?halfDay,
    });
    revision.value++;
  }

  /// Own leave, while it is pending or approved and not yet started.
  Future<void> cancel(String id, {String? reason}) async {
    await _api.put('/leaves/$id/cancel', {
      if (reason != null && reason.isNotEmpty) 'cancellationReason': reason,
    });
    revision.value++;
  }

  /// Pending requests from the reviewer's team (their own never appear).
  Future<Paged<LeaveRecord>> pending({int page = 1}) async {
    final data = await _api.get('/leaves/pending', query: {'page': '$page'}) as Map<String, dynamic>;
    return Paged.fromResponse(data, LeaveRecord.fromJson);
  }

  Future<void> decide(String id, {required bool approve, String? reason}) async {
    await _decide(id, approve: approve, reason: reason);
    revision.value++;
  }

  /// Decides each request with the same per-request checks as [decide]; every one is tried.
  Future<BulkOutcome> decideMany(List<String> ids, {required bool approve, String? reason}) async {
    final outcome = await runForEach(ids, (id) => _decide(id, approve: approve, reason: reason));
    if (outcome.done.isNotEmpty) revision.value++;
    return outcome;
  }

  Future<void> _decide(String id, {required bool approve, String? reason}) => _api.put('/leaves/$id/status', {
        'status': approve ? 'approved' : 'rejected',
        if (!approve && reason != null) 'rejectionReason': reason,
      });
}

/// The signed-in person's working calendar (GET /organization/holidays/calendar): holidays and the
/// weekly offs of their own timings, month by month, plus their approved leave for reminders.
/// One per [ApiClient] (see [WorkCalendar.of]), so the month calendar, the leave screens and the
/// reminders share what was fetched.
class WorkCalendar {
  WorkCalendar._(this._api);

  static final _byClient = Expando<WorkCalendar>();

  factory WorkCalendar.of(ApiClient api) => _byClient[api] ??= WorkCalendar._(api);

  final ApiClient _api;
  final Map<String, Future<WorkMonth>> _months = {};
  List<LeaveRecord> _approvedLeaves = const [];

  /// [month] is any day in the month. Fetched once per session; a failed fetch is tried again
  /// the next time it is asked for.
  Future<WorkMonth> month(DateTime month) async {
    final key = '${month.year}-${month.month}';
    final pending = _months[key] ??= _fetch(month.year, month.month);
    try {
      return await pending;
    } on Object {
      if (identical(_months[key], pending)) _months.remove(key);
      rethrow;
    }
  }

  Future<WorkMonth> _fetch(int year, int month) async {
    final data = await _api.get('/organization/holidays/calendar', query: {'year': '$year', 'month': '$month'})
        as Map<String, dynamic>;
    return WorkMonth.fromJson(data['data'] as Map<String, dynamic>);
  }

  /// UTC calendar days from [from] to [to] (inclusive) when the signed-in person is not expected at
  /// work: weekly offs, public holidays, and approved leave that takes the morning (whole days and
  /// first-half half days). Throws when the holidays and weekly offs can't be fetched.
  Future<Set<DateTime>> daysOff(DateTime from, DateTime to) async {
    final months = <Future<WorkMonth>>[
      for (var m = DateTime.utc(from.year, from.month); !m.isAfter(to); m = DateTime.utc(m.year, m.month + 1)) month(m),
    ];
    final calendars = await Future.wait(months);
    try {
      _approvedLeaves = (await _fetchMyLeaves(_api)).approved;
    } on Exception {
      // Keep the leave known from the last fetch (none without an employee record); holidays and
      // weekly offs still apply.
    }
    final off = <DateTime>{};
    for (var day = from; !day.isAfter(to); day = day.add(const Duration(days: 1))) {
      final onLeave = _approvedLeaves.any((l) => l.covers(day) && l.halfDay != 'second');
      if (onLeave || calendars.any((c) => c.isOff(day))) off.add(day);
    }
    return off;
  }

  /// Forgets what was fetched, e.g. when the signed-in person changes.
  void clear() {
    _months.clear();
    _approvedLeaves = const [];
  }
}
