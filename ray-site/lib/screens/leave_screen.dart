import 'package:flutter/material.dart';

import '../app_scope.dart';
import '../config/theme.dart';
import '../l10n/l10n.dart';
import '../models/leave.dart';
import '../utils/errors.dart';
import '../widgets/attendance_widgets.dart';
import 'apply_leave_screen.dart';

String leaveTypeLabel(AppLocalizations l10n, String type) => switch (type) {
      'sick' => l10n.leaveTypeSick,
      'vacation' => l10n.leaveTypeVacation,
      'personal' => l10n.leaveTypePersonal,
      'maternity' => l10n.leaveTypeMaternity,
      'paternity' => l10n.leaveTypePaternity,
      'emergency' => l10n.leaveTypeEmergency,
      _ => type,
    };

String leaveStatusLabel(AppLocalizations l10n, String status) => switch (status) {
      'approved' => l10n.leaveStatusApproved,
      'rejected' => l10n.leaveStatusRejected,
      'cancelled' => l10n.leaveStatusCancelled,
      _ => l10n.leaveStatusPending,
    };

Color leaveStatusColor(String status) => switch (status) {
      'approved' => AppTheme.present,
      'rejected' || 'cancelled' => AppTheme.absent,
      _ => AppTheme.pending,
    };

/// `2`, `1.5`, `0.5`: leave days without a trailing `.0`.
String formatLeaveNumber(double days) =>
    days == days.roundToDouble() ? days.toInt().toString() : days.toStringAsFixed(1);

/// "2 days", "1 day", or "1.5 days".
String leaveDaysLabel(AppLocalizations l10n, double days) => days == days.roundToDouble()
    ? l10n.leaveDays(days.toInt())
    : l10n.leaveDaysFraction(formatLeaveNumber(days));

/// "Sick  |  2 days", or "Sick  |  Half day (first half)".
String leaveSummary(AppLocalizations l10n, LeaveRecord leave) {
  final days = switch (leave.halfDay) {
    'first' => l10n.halfDayFirstLabel,
    'second' => l10n.halfDaySecondLabel,
    _ => leaveDaysLabel(l10n, leave.totalDays),
  };
  return '${leaveTypeLabel(l10n, leave.leaveType)}  |  $days';
}

String leaveRange(LeaveRecord leave) => leave.startDay == leave.endDay
    ? formatDay(leave.startDay)
    : '${formatDay(leave.startDay)}  -  ${formatDay(leave.endDay)}';

class LeaveScreen extends StatefulWidget {
  const LeaveScreen({super.key});

  @override
  State<LeaveScreen> createState() => _LeaveScreenState();
}

class _LeaveScreenState extends State<LeaveScreen> {
  late final AppScope _scope = AppScope.of(context);
  MyLeaves? _first;
  final List<LeaveRecord> _leaves = [];
  Map<String, LeaveBalance>? _balance;
  final Set<String> _cancelling = {};
  int _page = 1;
  bool _hasMore = false;
  bool _loadingMore = false;
  Object? _error;

  @override
  void initState() {
    super.initState();
    _scope.leaves.revision.addListener(_load);
    _load();
  }

  @override
  void dispose() {
    _scope.leaves.revision.removeListener(_load);
    super.dispose();
  }

  Future<void> _load() async {
    setState(() => _error = null);
    try {
      final first = await _scope.leaves.mine();
      if (!mounted) return;
      setState(() {
        _first = first;
        _leaves
          ..clear()
          ..addAll(first.leaves);
        _page = first.page;
        _hasMore = first.hasMore;
      });
    } on Exception catch (e) {
      if (mounted) setState(() => _error = e);
    }
    await _loadBalance();
  }

  /// The balance only adds to the list, so a failure keeps the last one shown.
  Future<void> _loadBalance() async {
    try {
      final balance = await _scope.leaves.balance();
      if (mounted) setState(() => _balance = balance);
    } on Exception {
      return;
    }
  }

  Future<void> _loadMore() async {
    final l10n = context.l10n;
    setState(() => _loadingMore = true);
    try {
      final next = await _scope.leaves.mine(page: _page + 1);
      if (!mounted) return;
      final known = _leaves.map((l) => l.id).toSet();
      setState(() {
        _leaves.addAll(next.leaves.where((l) => !known.contains(l.id)));
        _page = next.page;
        _hasMore = next.hasMore;
      });
    } on Exception catch (e) {
      AppScope.showMessage(describeError(l10n, e));
    } finally {
      if (mounted) setState(() => _loadingMore = false);
    }
  }

  Future<void> _apply(MyLeaves data) async {
    final sent = await Navigator.of(context).push<bool>(
      MaterialPageRoute(builder: (_) => ApplyLeaveScreen(myLeaves: data, balance: _balance)),
    );
    if (sent == true && mounted) AppScope.showMessage(context.l10n.leaveSubmitted);
  }

  Future<void> _cancel(LeaveRecord leave) async {
    final l10n = context.l10n;
    final reason = await showDialog<String>(context: context, builder: (_) => const _CancelLeaveDialog());
    if (reason == null || !mounted) return;
    setState(() => _cancelling.add(leave.id));
    try {
      // The service bumps its revision, which reloads this list and the balance.
      await _scope.leaves.cancel(leave.id, reason: reason);
      AppScope.showMessage(l10n.leaveCancelled);
    } on Exception catch (e) {
      AppScope.showMessage(describeError(l10n, e));
    } finally {
      if (mounted) setState(() => _cancelling.remove(leave.id));
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final theme = Theme.of(context);
    final data = _first;
    final balance = _balance;
    final now = DateTime.now();
    final today = DateTime.utc(now.year, now.month, now.day);
    return Scaffold(
      floatingActionButton: data == null
          ? null
          : FloatingActionButton.extended(
              onPressed: () => _apply(data),
              icon: const Icon(Icons.add),
              label: Text(l10n.applyLeave),
            ),
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 96),
          children: [
            if (data == null && _error != null)
              ErrorRetry(message: describeError(l10n, _error!), onRetry: _load)
            else if (data == null)
              const Padding(padding: EdgeInsets.all(32), child: Center(child: CircularProgressIndicator()))
            else ...[
              if (balance != null && balance.isNotEmpty) ...[
                Text(l10n.leaveBalanceTitle, style: theme.textTheme.titleMedium),
                const SizedBox(height: 8),
                LeaveBalanceCard(balance: balance),
                const SizedBox(height: 16),
              ],
              Text(l10n.myLeaves, style: theme.textTheme.titleMedium),
              const SizedBox(height: 8),
              if (_leaves.isEmpty)
                Padding(
                  padding: const EdgeInsets.all(24),
                  child: Text(l10n.noLeaves, textAlign: TextAlign.center),
                ),
              for (final leave in _leaves)
                Padding(
                  padding: const EdgeInsets.only(bottom: 12),
                  child: _LeaveCard(
                    leave: leave,
                    cancelling: _cancelling.contains(leave.id),
                    onCancel: leave.cancellableOn(today) ? () => _cancel(leave) : null,
                  ),
                ),
              if (_hasMore)
                Center(
                  child: _loadingMore
                      ? const Padding(padding: EdgeInsets.all(12), child: CircularProgressIndicator())
                      : OutlinedButton(onPressed: _loadMore, child: Text(l10n.loadMore)),
                ),
            ],
          ],
        ),
      ),
    );
  }
}

class _LeaveCard extends StatelessWidget {
  const _LeaveCard({required this.leave, required this.cancelling, this.onCancel});

  final LeaveRecord leave;
  final bool cancelling;
  final VoidCallback? onCancel;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final theme = Theme.of(context);
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(child: Text(leaveSummary(l10n, leave), style: theme.textTheme.titleSmall)),
                StatusChip(label: leaveStatusLabel(l10n, leave.status), color: leaveStatusColor(leave.status)),
              ],
            ),
            const SizedBox(height: 4),
            Text(leaveRange(leave)),
            if (leave.reason.isNotEmpty) ...[
              const SizedBox(height: 4),
              Text(leave.reason, style: theme.textTheme.bodySmall),
            ],
            if (leave.status == 'rejected' && leave.rejectionReason != null)
              Text(
                l10n.rejectedReason(leave.rejectionReason!),
                style: theme.textTheme.bodySmall?.copyWith(color: AppTheme.absent),
              ),
            if (onCancel != null)
              Align(
                alignment: Alignment.centerRight,
                child: TextButton.icon(
                  onPressed: cancelling ? null : onCancel,
                  style: TextButton.styleFrom(foregroundColor: AppTheme.absent),
                  icon: cancelling
                      ? const SizedBox.square(dimension: 16, child: CircularProgressIndicator(strokeWidth: 2))
                      : const Icon(Icons.event_busy_outlined, size: 18),
                  label: Text(l10n.cancelLeave),
                ),
              ),
          ],
        ),
      ),
    );
  }
}

/// This year's days left per leave type, with what was taken and what still waits for a decision.
class LeaveBalanceCard extends StatelessWidget {
  const LeaveBalanceCard({super.key, required this.balance});

  final Map<String, LeaveBalance> balance;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final theme = Theme.of(context);
    final muted = theme.textTheme.bodySmall?.copyWith(color: theme.colorScheme.onSurfaceVariant);
    final entries = balance.entries.toList();
    return Card(
      child: Column(
        children: [
          for (final (i, entry) in entries.indexed) ...[
            if (i > 0) const Divider(height: 1),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(leaveTypeLabel(l10n, entry.key), style: theme.textTheme.titleSmall),
                        Text(
                          l10n.leaveBalanceDetail(formatLeaveNumber(entry.value.used), formatLeaveNumber(entry.value.pending)),
                          style: muted,
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 8),
                  Text(
                    l10n.leaveBalanceLeft(formatLeaveNumber(entry.value.remaining), formatLeaveNumber(entry.value.total)),
                    style: theme.textTheme.titleSmall?.copyWith(
                      color: entry.value.remaining > 0 ? AppTheme.present : AppTheme.absent,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }
}

/// Confirms a cancellation; returns the optional reason ('' for none), or null to keep the leave.
class _CancelLeaveDialog extends StatefulWidget {
  const _CancelLeaveDialog();

  @override
  State<_CancelLeaveDialog> createState() => _CancelLeaveDialogState();
}

class _CancelLeaveDialogState extends State<_CancelLeaveDialog> {
  final _reason = TextEditingController();

  @override
  void dispose() {
    _reason.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return AlertDialog(
      title: Text(l10n.cancelLeaveTitle),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(l10n.cancelLeaveBody),
          const SizedBox(height: 12),
          TextField(
            controller: _reason,
            maxLength: 500,
            maxLines: 2,
            decoration: InputDecoration(labelText: l10n.reasonOptional),
          ),
        ],
      ),
      actions: [
        TextButton(onPressed: () => Navigator.pop(context), child: Text(l10n.keepLeave)),
        FilledButton(
          style: FilledButton.styleFrom(backgroundColor: AppTheme.absent),
          onPressed: () => Navigator.pop(context, _reason.text.trim()),
          child: Text(l10n.cancelLeave),
        ),
      ],
    );
  }
}
