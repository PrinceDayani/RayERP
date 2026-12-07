import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

import '../app_scope.dart';
import '../config/theme.dart';
import '../l10n/l10n.dart';
import '../models/attendance_record.dart';
import '../models/leave.dart';
import '../models/site_records.dart';
import '../models/timesheet.dart';
import '../services/api_client.dart';
import '../services/join_service.dart';
import '../utils/errors.dart';
import '../widgets/attendance_widgets.dart';
import '../widgets/review_queue.dart';
import '../widgets/ui.dart';
import 'incidents_screen.dart';
import 'leave_screen.dart';
import 'material_requests_screen.dart';
import 'team_work_hours_view.dart';
import 'timesheet_screen.dart' show timesheetErrorText;

/// Everything waiting on a team leader or management, one tab per kind with its pending count.
/// Counts refresh after decisions, on switching tabs, when the app comes back to the foreground
/// and when a new notification arrives; the attendance and leave queues reload with them.
/// The New joiners tab is shown only to people who review joiners (the server answers 403 otherwise).
class ApprovalsScreen extends StatefulWidget {
  const ApprovalsScreen({super.key, this.initialTab = attendanceTab});

  static const attendanceTab = 0;
  static const leaveTab = 2;
  static const newJoinersTab = 5;

  final int initialTab;

  @override
  State<ApprovalsScreen> createState() => _ApprovalsScreenState();
}

class _ApprovalsScreenState extends State<ApprovalsScreen> with TickerProviderStateMixin {
  late final AppScope _scope = AppScope.of(context);

  /// Opened on New joiners (from a notification): shown until the server says otherwise.
  late bool _showJoiners = widget.initialTab == ApprovalsScreen.newJoinersTab;
  late TabController _tabs = _tabController(widget.initialTab);
  late final AppLifecycleListener _lifecycle;

  /// Bumped on resume and on a new notification.
  final _arrivals = ValueNotifier(0);
  late final Listenable _changes = Listenable.merge([
    _scope.attendance.revision,
    _scope.timesheets.revision,
    _scope.leaves.revision,
    _scope.siteRequests.revision,
    _scope.join.revision,
  ]);
  late final Listenable _attendanceRefresh = Listenable.merge([_scope.attendance.revision, _arrivals]);
  late final Listenable _leaveRefresh = Listenable.merge([_scope.leaves.revision, _arrivals]);
  late final Listenable _joinersRefresh = Listenable.merge([_scope.join.revision, _arrivals]);
  List<int?> _counts = const [null, null, null, null, null, null];
  int _countsRequest = 0;
  int _unread = 0;

  @override
  void initState() {
    super.initState();
    _lifecycle = AppLifecycleListener(onResume: _refreshAll);
    _tabs.addListener(_onTab);
    _changes.addListener(_loadCounts);
    _arrivals.addListener(_loadCounts);
    _unread = _scope.notifications.unread.value;
    _scope.notifications.unread.addListener(_onUnread);
    _loadCounts();
    _askForNotificationsOnce();
  }

  @override
  void dispose() {
    _lifecycle.dispose();
    _tabs.dispose();
    _changes.removeListener(_loadCounts);
    _scope.notifications.unread.removeListener(_onUnread);
    _arrivals.dispose();
    super.dispose();
  }

  void _refreshAll() => _arrivals.value++;

  TabController _tabController(int index) {
    final length = _showJoiners ? 6 : 5;
    return TabController(length: length, vsync: this, initialIndex: index.clamp(0, length - 1));
  }

  /// Adds or removes the New joiners tab (last, so the other tab indexes stay put).
  void _setShowJoiners(bool show) {
    if (show == _showJoiners) return;
    final old = _tabs..removeListener(_onTab);
    _showJoiners = show;
    _tabs = _tabController(old.index)..addListener(_onTab);
    // The tab bar lets go of the old controller while rebuilding with the new one.
    WidgetsBinding.instance.addPostFrameCallback((_) => old.dispose());
  }

  void _onTab() {
    if (!_tabs.indexIsChanging) _loadCounts();
  }

  void _onUnread() {
    final unread = _scope.notifications.unread.value;
    if (unread > _unread) _refreshAll();
    _unread = unread;
  }

  Future<void> _loadCounts() async {
    final request = ++_countsRequest;
    Future<int?> count(Future<int?> Function() read) async {
      try {
        return await read();
      } on Exception {
        return null;
      }
    }

    /// Null when this load could not tell (e.g. offline): the tab stays as it is.
    bool? reviewsJoiners;
    Future<int?> joiners() async {
      try {
        final claims = await _scope.join.pendingClaims();
        reviewsJoiners = true;
        return claims.length;
      } on ApiException catch (e) {
        if (e.statusCode == 403) reviewsJoiners = false;
        return null;
      } on Exception {
        return null;
      }
    }

    final counts = await Future.wait([
      count(() async => (await _scope.attendance.pending()).total),
      count(() async => (await _scope.timesheets.teamWeeks(status: 'submitted')).total),
      count(() async => (await _scope.leaves.pending()).total),
      // Team leaders see their team's material requests read-only; only those who decide get a count.
      count(() async {
        final review = await _scope.siteRequests.materialRequestsToReview();
        return review.canDecide ? review.page.total : null;
      }),
      count(() async => (await _scope.siteRequests.incidentsToReview()).total),
      joiners(),
    ]);
    if (mounted && request == _countsRequest) {
      setState(() {
        _counts = counts;
        final show = reviewsJoiners;
        if (show != null) _setShowJoiners(show);
      });
    }
  }

  /// Reviewers who never check in are otherwise never asked, and alerts for new requests would stay
  /// silent. Asked once per person.
  Future<void> _askForNotificationsOnce() async {
    final settings = _scope.settings;
    if (settings.notificationsAsked) return;
    await settings.update(askedForNotifications: true);
    try {
      final allowed = await _scope.reminders.requestPermission();
      if (!allowed && mounted) AppScope.showMessage(context.l10n.notificationsDenied);
    } on Exception {
      // Notifications are not available on this device; there is nothing to ask.
    }
  }

  Tab _tab(IconData icon, String label, int? count) => Tab(
        icon: Icon(icon, size: 20),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(label),
            if (count != null && count > 0) ...[
              const SizedBox(width: 6),
              Badge(backgroundColor: AppTheme.brand, label: Text(count > 99 ? '99+' : '$count')),
            ],
          ],
        ),
      );

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return Column(
      children: [
        Material(
          color: Colors.white,
          child: TabBar(
            controller: _tabs,
            isScrollable: true,
            tabAlignment: TabAlignment.start,
            tabs: [
              _tab(Icons.fact_check_outlined, l10n.tabAttendance, _counts[0]),
              _tab(Icons.schedule_outlined, l10n.tsTabApprovals, _counts[1]),
              _tab(Icons.beach_access_outlined, l10n.tabLeave, _counts[2]),
              _tab(Icons.inventory_2_outlined, l10n.tabMaterials, _counts[3]),
              _tab(Icons.health_and_safety_outlined, l10n.tabSafety, _counts[4]),
              if (_showJoiners) _tab(Icons.person_add_alt_1_outlined, l10n.tabNewJoiners, _counts[5]),
            ],
          ),
        ),
        Expanded(
          child: TabBarView(
            controller: _tabs,
            children: [
              AttendanceApprovalsView(refreshOn: _attendanceRefresh),
              const TimesheetApprovalsView(),
              LeaveApprovalsView(refreshOn: _leaveRefresh),
              const MaterialReviewView(),
              const IncidentReviewView(),
              if (_showJoiners) NewJoinersView(refreshOn: _joinersRefresh),
            ],
          ),
        ),
      ],
    );
  }
}

/// Weeks the team has submitted and that wait for a decision. Each card opens the week's days;
/// Approve and Reject work from the card or from the week.
class TimesheetApprovalsView extends StatefulWidget {
  const TimesheetApprovalsView({super.key});

  @override
  State<TimesheetApprovalsView> createState() => _TimesheetApprovalsViewState();
}

class _TimesheetApprovalsViewState extends State<TimesheetApprovalsView> {
  late final AppScope _scope = AppScope.of(context);
  final Set<String> _deciding = {};

  Future<void> _decide(TimesheetWeek week, {required bool approve}) async {
    final l10n = context.l10n;
    final id = week.id;
    if (id == null) return;
    String? reason;
    if (!approve) {
      reason = await askRejectReason(context);
      if (reason == null || !mounted) return;
    }
    setState(() => _deciding.add(id));
    try {
      // The decision bumps the service revision, which reloads this list.
      await _scope.timesheets.decide(id, approve: approve, reason: reason);
      AppScope.showMessage(approve ? l10n.tsApproved : l10n.tsRejected);
    } on Exception catch (e) {
      AppScope.showMessage(timesheetErrorText(l10n, e, saving: true));
    } finally {
      if (mounted) setState(() => _deciding.remove(id));
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return PagedList<TimesheetWeek>(
      load: (page) => _scope.timesheets.teamWeeks(status: 'submitted', page: page),
      refreshOn: _scope.timesheets.revision,
      emptyIcon: Icons.schedule_outlined,
      emptyText: l10n.tsNothingSubmitted,
      itemBuilder: (context, week) {
        final busy = _deciding.contains(week.id);
        return TeamWeekCard(
          week: week,
          showWeek: true,
          onTap: busy ? null : () => openTeamWeek(context, week),
          footer: DecisionButtons(
            busy: busy,
            onApprove: () => _decide(week, approve: true),
            onReject: () => _decide(week, approve: false),
          ),
        );
      },
    );
  }
}

/// New joiners waiting for a reviewer to confirm who they are. Approving lets them sign in;
/// a rejection reason is optional.
class NewJoinersView extends StatefulWidget {
  const NewJoinersView({super.key, this.refreshOn});

  /// Reloads the list; the join service's revision when not given.
  final Listenable? refreshOn;

  @override
  State<NewJoinersView> createState() => _NewJoinersViewState();
}

class _NewJoinersViewState extends State<NewJoinersView> {
  late final AppScope _scope = AppScope.of(context);
  final Set<String> _deciding = {};

  Future<void> _decide(JoinClaim claim, {required bool approve}) async {
    final l10n = context.l10n;
    String? reason;
    if (!approve) {
      reason = await askForText(
        context,
        title: l10n.rejectJoiner,
        label: l10n.reasonOptional,
        confirm: l10n.reject,
        required: false,
      );
      if (reason == null || !mounted) return;
    }
    setState(() => _deciding.add(claim.userId));
    try {
      // The decision bumps the join revision, which reloads this list and the tab counts.
      await _scope.join.decide(claim.userId, approve: approve, reason: reason);
      AppScope.showMessage(approve ? l10n.joinerApproved : l10n.joinerRejected);
    } on Exception catch (e) {
      AppScope.showMessage(describeError(l10n, e));
    } finally {
      if (mounted) setState(() => _deciding.remove(claim.userId));
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final theme = Theme.of(context);
    final muted = theme.textTheme.bodySmall?.copyWith(color: theme.colorScheme.onSurfaceVariant);
    return PagedList<JoinClaim>(
      // The server sends the whole list at once.
      load: (_) async {
        final claims = await _scope.join.pendingClaims();
        return Paged(items: claims, page: 1, total: claims.length, limit: claims.length);
      },
      refreshOn: widget.refreshOn ?? _scope.join.revision,
      emptyIcon: Icons.person_add_alt_1_outlined,
      emptyText: l10n.noNewJoiners,
      itemBuilder: (context, claim) {
        final name = claim.name.isEmpty ? l10n.employeeFallback : claim.name;
        final initials = name.split(' ').where((p) => p.isNotEmpty).take(2).map((p) => p[0]).join().toUpperCase();
        final requestedAt = claim.requestedAt;
        return Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    CircleAvatar(child: Text(initials)),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(name, style: theme.textTheme.titleMedium),
                          if (claim.designation.isNotEmpty) Text(claim.designation, style: theme.textTheme.bodyMedium),
                        ],
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    const Icon(Icons.mail_outline, size: 16),
                    const SizedBox(width: 8),
                    Expanded(child: Text(claim.email)),
                  ],
                ),
                if (requestedAt != null) ...[
                  const SizedBox(height: 4),
                  Text(l10n.joinerRequestedOn(formatDateTime(requestedAt)), style: muted),
                ],
                const SizedBox(height: 16),
                DecisionButtons(
                  busy: _deciding.contains(claim.userId),
                  onApprove: () => _decide(claim, approve: true),
                  onReject: () => _decide(claim, approve: false),
                ),
              ],
            ),
          ),
        );
      },
    );
  }
}

class LeaveApprovalsView extends StatelessWidget {
  const LeaveApprovalsView({super.key, this.refreshOn});

  /// Reloads the queue; the leave service's revision when not given.
  final Listenable? refreshOn;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final scope = AppScope.of(context);
    final theme = Theme.of(context);
    return ReviewQueue<LeaveRecord>(
      load: (page) => scope.leaves.pending(page: page),
      idOf: (leave) => leave.id,
      decideOne: (leave, {required approve, reason}) => scope.leaves.decide(leave.id, approve: approve, reason: reason),
      decideMany: scope.leaves.decideMany,
      refreshOn: refreshOn ?? scope.leaves.revision,
      emptyIcon: Icons.beach_access_outlined,
      emptyText: l10n.noLeaveToReview,
      approvedText: l10n.leaveApproved,
      rejectedText: l10n.leaveRejected,
      rejectTitle: l10n.rejectLeave,
      itemBuilder: (context, leave, state) => Card(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                [leave.employeeName.isEmpty ? l10n.employeeFallback : leave.employeeName, if (leave.employeeCode.isNotEmpty) leave.employeeCode]
                    .join('  |  '),
                style: theme.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700),
              ),
              const SizedBox(height: 6),
              Text(leaveSummary(l10n, leave)),
              Text(leaveRange(leave), style: theme.textTheme.bodySmall),
              if (leave.reason.isNotEmpty) ...[const SizedBox(height: 6), Text(leave.reason, style: theme.textTheme.bodySmall)],
              const SizedBox(height: 12),
              ReviewButtons(state: state),
            ],
          ),
        ),
      ),
    );
  }
}

class AttendanceApprovalsView extends StatelessWidget {
  const AttendanceApprovalsView({super.key, this.refreshOn});

  /// Reloads the queue; the attendance service's revision when not given.
  final Listenable? refreshOn;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final scope = AppScope.of(context);
    return ReviewQueue<AttendanceRecord>(
      load: (page) async {
        final pending = await scope.attendance.pending(page: page);
        return Paged(items: pending.records, page: pending.page, total: pending.total, limit: pending.limit);
      },
      idOf: (record) => record.id,
      decideOne: (record, {required approve, reason}) => scope.attendance.decide(record.id, approve: approve, reason: reason),
      decideMany: (ids, {required approve, reason}) async {
        final outcome = await scope.team.decideAttendance(ids, approve: approve, reason: reason);
        if (outcome.done.isNotEmpty) scope.attendance.revision.value++;
        return outcome;
      },
      refreshOn: refreshOn ?? scope.attendance.revision,
      emptyIcon: Icons.task_alt,
      emptyText: l10n.noAttendanceToReview,
      approvedText: l10n.attendanceApproved,
      rejectedText: l10n.attendanceRejected,
      itemBuilder: (context, record, state) => _PendingCard(record: record, state: state),
    );
  }
}

class _PendingCard extends StatelessWidget {
  const _PendingCard({required this.record, required this.state});

  final AttendanceRecord record;
  final ReviewItemState state;

  void _openPhoto(BuildContext context, MarkKind kind) {
    final l10n = context.l10n;
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => _AttendancePhotoScreen(
          record: record,
          kind: kind,
          title: kind == MarkKind.checkIn ? l10n.checkInPhoto : l10n.checkOutPhoto,
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final l10n = context.l10n;
    final name = record.employeeName.isEmpty ? l10n.employeeFallback : record.employeeName;
    final initials = name.split(' ').where((p) => p.isNotEmpty).take(2).map((p) => p[0]).join().toUpperCase();
    final sitePhotos = record.sitePhotoIds.length;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                CircleAvatar(child: Text(initials)),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(name, style: theme.textTheme.titleMedium),
                      Text(
                        [if (record.employeeCode.isNotEmpty) record.employeeCode, formatDay(record.day)].join('  |  '),
                        style: theme.textTheme.bodySmall,
                      ),
                    ],
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            RecordDetails(record: record),
            if (record.checkInLocation == null)
              Padding(
                padding: const EdgeInsets.only(top: 6),
                child: Text(
                  l10n.noLocationManual,
                  style: theme.textTheme.bodySmall?.copyWith(color: theme.colorScheme.onSurfaceVariant),
                ),
              ),
            if (record.hasCheckInPhoto || record.hasCheckOutPhoto || sitePhotos > 0)
              Wrap(
                spacing: 4,
                children: [
                  if (record.hasCheckInPhoto)
                    TextButton.icon(
                      onPressed: () => _openPhoto(context, MarkKind.checkIn),
                      icon: const Icon(Icons.photo_outlined, size: 18),
                      label: Text(l10n.checkInPhoto),
                    ),
                  if (record.hasCheckOutPhoto)
                    TextButton.icon(
                      onPressed: () => _openPhoto(context, MarkKind.checkOut),
                      icon: const Icon(Icons.photo_outlined, size: 18),
                      label: Text(l10n.checkOutPhoto),
                    ),
                  if (sitePhotos > 0)
                    TextButton.icon(
                      onPressed: () => showDialog<void>(context: context, builder: (_) => _SitePhotoGallery(record: record)),
                      icon: const Icon(Icons.photo_library_outlined, size: 18),
                      label: Text('${l10n.sitePhotos} ($sitePhotos)'),
                    ),
                ],
              ),
            const SizedBox(height: 16),
            ReviewButtons(state: state),
          ],
        ),
      ),
    );
  }
}

/// The extra site photos sent after a check-in or check-out, one page per photo, each fetched with
/// the approver's session when it is first shown.
class _SitePhotoGallery extends StatefulWidget {
  const _SitePhotoGallery({required this.record});

  final AttendanceRecord record;

  @override
  State<_SitePhotoGallery> createState() => _SitePhotoGalleryState();
}

class _SitePhotoGalleryState extends State<_SitePhotoGallery> {
  late final AppScope _scope = AppScope.of(context);
  final Map<String, Future<Uint8List>> _photos = {};
  int _index = 0;

  Future<Uint8List> _photo(String id) => _photos[id] ??= _scope.attendance.sitePhoto(widget.record.id, id);

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final theme = Theme.of(context);
    final ids = widget.record.sitePhotoIds;
    return Dialog(
      insetPadding: const EdgeInsets.all(12),
      clipBehavior: Clip.antiAlias,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 4, 4, 0),
            child: Row(
              children: [
                Expanded(
                  child: Text('${l10n.sitePhotos}  ${_index + 1} / ${ids.length}', style: theme.textTheme.titleSmall),
                ),
                IconButton(
                  tooltip: l10n.close,
                  onPressed: () => Navigator.pop(context),
                  icon: const Icon(Icons.close),
                ),
              ],
            ),
          ),
          ConstrainedBox(
            constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(context).height * 0.65),
            child: AspectRatio(
              aspectRatio: 3 / 4,
              child: PageView.builder(
                itemCount: ids.length,
                onPageChanged: (i) => setState(() => _index = i),
                itemBuilder: (context, i) => FutureBuilder<Uint8List>(
                  future: _photo(ids[i]),
                  builder: (context, snapshot) {
                    final bytes = snapshot.data;
                    if (bytes != null) {
                      return InteractiveViewer(child: Image.memory(bytes, fit: BoxFit.contain));
                    }
                    final error = snapshot.error;
                    if (error != null) {
                      return ErrorRetry(
                        message: describeError(l10n, error),
                        onRetry: () => setState(() => _photos.remove(ids[i])),
                      );
                    }
                    return const Center(child: CircularProgressIndicator());
                  },
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// The stamped photo uploaded with a check-in or check-out, fetched with the approver's session.
class _AttendancePhotoScreen extends StatefulWidget {
  const _AttendancePhotoScreen({required this.record, required this.kind, required this.title});

  final AttendanceRecord record;
  final MarkKind kind;
  final String title;

  @override
  State<_AttendancePhotoScreen> createState() => _AttendancePhotoScreenState();
}

class _AttendancePhotoScreenState extends State<_AttendancePhotoScreen> {
  late final AppScope _scope = AppScope.of(context);
  Uint8List? _bytes;
  Object? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _error = null);
    try {
      final bytes = await _scope.attendance.photo(widget.record.id, widget.kind);
      if (mounted) setState(() => _bytes = bytes);
    } on Exception catch (e) {
      if (mounted) setState(() => _error = e);
    }
  }

  @override
  Widget build(BuildContext context) {
    final bytes = _bytes;
    final error = _error;
    return Scaffold(
      appBar: AppBar(title: Text(widget.title)),
      body: SafeArea(
        child: bytes != null
            ? InteractiveViewer(child: Center(child: Image.memory(bytes, fit: BoxFit.contain)))
            : error != null
                ? ErrorRetry(message: describeError(context.l10n, error), onRetry: _load)
                : const Center(child: CircularProgressIndicator()),
      ),
    );
  }
}
