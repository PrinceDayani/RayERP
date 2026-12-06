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

class LeaveScreen extends StatefulWidget {
  const LeaveScreen({super.key});

  @override
  State<LeaveScreen> createState() => _LeaveScreenState();
}

class _LeaveScreenState extends State<LeaveScreen> {
  late final AppScope _scope = AppScope.of(context);
  MyLeaves? _data;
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
      final data = await _scope.leaves.mine();
      if (mounted) setState(() => _data = data);
    } on Exception catch (e) {
      if (mounted) setState(() => _error = e);
    }
  }

  Future<void> _apply(MyLeaves data) async {
    final sent = await Navigator.of(context).push<bool>(
      MaterialPageRoute(builder: (_) => ApplyLeaveScreen(myLeaves: data)),
    );
    if (sent == true && mounted) AppScope.showMessage(context.l10n.leaveSubmitted);
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final theme = Theme.of(context);
    final data = _data;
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
              Text(l10n.myLeaves, style: theme.textTheme.titleMedium),
              const SizedBox(height: 8),
              if (data.leaves.isEmpty)
                Padding(
                  padding: const EdgeInsets.all(24),
                  child: Text(l10n.noLeaves, textAlign: TextAlign.center),
                ),
              for (final leave in data.leaves)
                Padding(
                  padding: const EdgeInsets.only(bottom: 12),
                  child: Card(
                    child: Padding(
                      padding: const EdgeInsets.all(16),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Expanded(
                                child: Text(
                                  '${leaveTypeLabel(l10n, leave.leaveType)}  |  ${l10n.leaveDays(leave.totalDays)}',
                                  style: theme.textTheme.titleSmall,
                                ),
                              ),
                              StatusChip(
                                label: leaveStatusLabel(l10n, leave.status),
                                color: leaveStatusColor(leave.status),
                              ),
                            ],
                          ),
                          const SizedBox(height: 4),
                          Text(
                            leave.startDay == leave.endDay
                                ? formatDay(leave.startDay)
                                : '${formatDay(leave.startDay)}  -  ${formatDay(leave.endDay)}',
                          ),
                          if (leave.reason.isNotEmpty) ...[
                            const SizedBox(height: 4),
                            Text(leave.reason, style: theme.textTheme.bodySmall),
                          ],
                          if (leave.status == 'rejected' && leave.rejectionReason != null)
                            Text(
                              l10n.rejectedReason(leave.rejectionReason!),
                              style: theme.textTheme.bodySmall?.copyWith(color: AppTheme.absent),
                            ),
                        ],
                      ),
                    ),
                  ),
                ),
            ],
          ],
        ),
      ),
    );
  }
}
