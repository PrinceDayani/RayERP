import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

import '../app_scope.dart';
import '../config/theme.dart';
import '../l10n/l10n.dart';
import '../models/attendance_record.dart';
import '../models/leave.dart';
import '../utils/errors.dart';
import '../widgets/attendance_widgets.dart';
import '../widgets/ui.dart';
import 'incidents_screen.dart';
import 'leave_screen.dart';
import 'material_requests_screen.dart';

/// Everything waiting on a team leader or management, one tab per kind.
class ApprovalsScreen extends StatelessWidget {
  const ApprovalsScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return DefaultTabController(
      length: 4,
      child: Column(
        children: [
          Material(
            color: Colors.white,
            child: TabBar(
              isScrollable: true,
              tabAlignment: TabAlignment.start,
              tabs: [
                Tab(icon: const Icon(Icons.fact_check_outlined, size: 20), text: l10n.tabAttendance),
                Tab(icon: const Icon(Icons.beach_access_outlined, size: 20), text: l10n.tabLeave),
                Tab(icon: const Icon(Icons.inventory_2_outlined, size: 20), text: l10n.tabMaterials),
                Tab(icon: const Icon(Icons.health_and_safety_outlined, size: 20), text: l10n.tabSafety),
              ],
            ),
          ),
          const Expanded(
            child: TabBarView(
              children: [AttendanceApprovalsView(), LeaveApprovalsView(), MaterialReviewView(), IncidentReviewView()],
            ),
          ),
        ],
      ),
    );
  }
}

class LeaveApprovalsView extends StatelessWidget {
  const LeaveApprovalsView({super.key});

  Future<void> _decide(BuildContext context, LeaveRecord leave, {required bool approve}) async {
    final l10n = context.l10n;
    final scope = AppScope.of(context);
    String? reason;
    if (!approve) {
      reason = await askForText(context, title: l10n.rejectLeave, label: l10n.reason, hint: l10n.shownToEmployee, confirm: l10n.reject);
      if (reason == null) return;
    }
    try {
      await scope.leaves.decide(leave.id, approve: approve, reason: reason);
      AppScope.showMessage(approve ? l10n.leaveApproved : l10n.leaveRejected);
    } on Exception catch (e) {
      AppScope.showMessage(describeError(l10n, e));
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final scope = AppScope.of(context);
    final theme = Theme.of(context);
    return PagedList<LeaveRecord>(
      load: (page) => scope.leaves.pending(page: page),
      refreshOn: scope.leaves.revision,
      emptyIcon: Icons.beach_access_outlined,
      emptyText: l10n.nothingToReview,
      itemBuilder: (context, leave) => Card(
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
              Text('${leaveTypeLabel(l10n, leave.leaveType)}  |  ${l10n.leaveDays(leave.totalDays)}'),
              Text(
                leave.startDay == leave.endDay
                    ? formatDay(leave.startDay)
                    : '${formatDay(leave.startDay)}  -  ${formatDay(leave.endDay)}',
                style: theme.textTheme.bodySmall,
              ),
              if (leave.reason.isNotEmpty) ...[const SizedBox(height: 6), Text(leave.reason, style: theme.textTheme.bodySmall)],
              const SizedBox(height: 12),
              Row(
                children: [
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: () => _decide(context, leave, approve: false),
                      style: OutlinedButton.styleFrom(foregroundColor: AppTheme.absent),
                      icon: const Icon(Icons.close),
                      label: Text(l10n.reject),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: FilledButton.icon(
                      onPressed: () => _decide(context, leave, approve: true),
                      icon: const Icon(Icons.check),
                      label: Text(l10n.approve),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class AttendanceApprovalsView extends StatefulWidget {
  const AttendanceApprovalsView({super.key});

  @override
  State<AttendanceApprovalsView> createState() => _AttendanceApprovalsViewState();
}

class _AttendanceApprovalsViewState extends State<AttendanceApprovalsView> {
  late final AppScope _scope = AppScope.of(context);
  final List<AttendanceRecord> _items = [];
  final Set<String> _deciding = {};
  int _page = 0;
  int _total = 0;
  bool _hasMore = false;
  bool _loading = true;
  bool _loadingMore = false;
  int _decidedSinceLoad = 0;
  Object? _error;

  @override
  void initState() {
    super.initState();
    _reload();
  }

  Future<void> _reload() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final page = await _scope.attendance.pending();
      if (!mounted) return;
      setState(() {
        _items
          ..clear()
          ..addAll(page.records);
        _page = page.page;
        _total = page.total;
        _hasMore = page.hasMore;
        _decidedSinceLoad = 0;
      });
    } on Exception catch (e) {
      if (mounted) setState(() => _error = e);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _loadMore() async {
    // Decisions shrink the server-side queue, so the next page offset would skip records.
    if (_decidedSinceLoad > 0) return _reload();
    final l10n = context.l10n;
    setState(() => _loadingMore = true);
    try {
      final page = await _scope.attendance.pending(page: _page + 1);
      if (!mounted) return;
      final known = _items.map((r) => r.id).toSet();
      setState(() {
        _items.addAll(page.records.where((r) => !known.contains(r.id)));
        _page = page.page;
        _total = page.total;
        _hasMore = page.hasMore;
      });
    } on Exception catch (e) {
      AppScope.showMessage(describeError(l10n, e));
    } finally {
      if (mounted) setState(() => _loadingMore = false);
    }
  }

  Future<void> _decide(AttendanceRecord record, {required bool approve}) async {
    final l10n = context.l10n;
    String? reason;
    if (!approve) {
      reason = await showDialog<String>(context: context, builder: (_) => const _RejectDialog());
      if (reason == null) return;
    }
    setState(() => _deciding.add(record.id));
    try {
      await _scope.attendance.decide(record.id, approve: approve, reason: reason);
      if (!mounted) return;
      setState(() {
        _items.removeWhere((r) => r.id == record.id);
        _total = _total > 0 ? _total - 1 : 0;
        _decidedSinceLoad++;
      });
      AppScope.showMessage(approve ? l10n.attendanceApproved : l10n.attendanceRejected);
    } on Exception catch (e) {
      AppScope.showMessage(describeError(l10n, e));
    } finally {
      if (mounted) setState(() => _deciding.remove(record.id));
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final l10n = context.l10n;
    final muted = theme.textTheme.bodyMedium?.copyWith(color: theme.colorScheme.onSurfaceVariant);

    Widget body;
    if (_loading && _items.isEmpty) {
      body = const Padding(padding: EdgeInsets.all(32), child: Center(child: CircularProgressIndicator()));
    } else if (_error != null && _items.isEmpty) {
      body = ErrorRetry(message: describeError(l10n, _error!), onRetry: _reload);
    } else if (_items.isEmpty) {
      body = Padding(
        padding: const EdgeInsets.all(32),
        child: Column(
          children: [
            Icon(Icons.task_alt, size: 48, color: theme.colorScheme.primary),
            const SizedBox(height: 12),
            Text(l10n.nothingToReview, textAlign: TextAlign.center, style: muted),
          ],
        ),
      );
    } else {
      body = Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(l10n.pendingCount(_total), style: theme.textTheme.titleSmall),
          const SizedBox(height: 12),
          for (final record in _items)
            Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: _PendingCard(
                record: record,
                busy: _deciding.contains(record.id),
                onApprove: () => _decide(record, approve: true),
                onReject: () => _decide(record, approve: false),
              ),
            ),
          if (_hasMore)
            Center(
              child: _loadingMore
                  ? const CircularProgressIndicator()
                  : OutlinedButton(onPressed: _loadMore, child: Text(l10n.loadMore)),
            ),
        ],
      );
    }

    return RefreshIndicator(
      onRefresh: _reload,
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.all(16),
        children: [body],
      ),
    );
  }
}

class _PendingCard extends StatelessWidget {
  const _PendingCard({required this.record, required this.busy, required this.onApprove, required this.onReject});

  final AttendanceRecord record;
  final bool busy;
  final VoidCallback onApprove;
  final VoidCallback onReject;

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
            if (record.hasCheckInPhoto || record.hasCheckOutPhoto)
              Wrap(
                spacing: 8,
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
                ],
              ),
            const SizedBox(height: 16),
            Row(
              children: [
                Expanded(
                  child: OutlinedButton.icon(
                    onPressed: busy ? null : onReject,
                    style: OutlinedButton.styleFrom(foregroundColor: AppTheme.absent),
                    icon: const Icon(Icons.close),
                    label: Text(l10n.reject),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: FilledButton.icon(
                    onPressed: busy ? null : onApprove,
                    icon: busy
                        ? const SizedBox.square(dimension: 18, child: CircularProgressIndicator(strokeWidth: 2))
                        : const Icon(Icons.check),
                    label: Text(l10n.approve),
                  ),
                ),
              ],
            ),
          ],
        ),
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

class _RejectDialog extends StatefulWidget {
  const _RejectDialog();

  @override
  State<_RejectDialog> createState() => _RejectDialogState();
}

class _RejectDialogState extends State<_RejectDialog> {
  final _reason = TextEditingController();

  @override
  void dispose() {
    _reason.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final reason = _reason.text.trim();
    return AlertDialog(
      title: Text(l10n.rejectTitle),
      content: TextField(
        controller: _reason,
        autofocus: true,
        maxLength: 500,
        maxLines: 3,
        decoration: InputDecoration(labelText: l10n.reason, hintText: l10n.shownToEmployee),
        onChanged: (_) => setState(() {}),
      ),
      actions: [
        TextButton(onPressed: () => Navigator.pop(context), child: Text(l10n.cancel)),
        FilledButton(
          onPressed: reason.isEmpty ? null : () => Navigator.pop(context, reason),
          child: Text(l10n.reject),
        ),
      ],
    );
  }
}
