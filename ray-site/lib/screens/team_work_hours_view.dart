import 'package:flutter/material.dart';

import '../app_scope.dart';
import '../config/theme.dart';
import '../l10n/l10n.dart';
import '../models/timesheet.dart';
import '../widgets/attendance_widgets.dart';
import '../widgets/ui.dart';
import 'timesheet_screen.dart';

const _statusFilters = ['submitted', 'approved', 'rejected', 'draft'];

/// Asks for a rejection reason of 3 to 500 characters. Null when cancelled.
Future<String?> askRejectReason(BuildContext context) =>
    showDialog<String>(context: context, builder: (_) => const _RejectReasonDialog());

/// Opens the read-only week with its days; it offers Approve and Reject while submitted.
Future<void> openTeamWeek(BuildContext context, TimesheetWeek week) =>
    Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => TeamWeekScreen(summary: week)));

/// Team leaders and management: the team's weeks for a chosen week and status, with each
/// person's total. Only weeks someone has started appear.
class TeamWorkHoursView extends StatefulWidget {
  const TeamWorkHoursView({super.key});

  @override
  State<TeamWorkHoursView> createState() => _TeamWorkHoursViewState();
}

class _TeamWorkHoursViewState extends State<TeamWorkHoursView> {
  DateTime _weekStart = mondayOf(todayUtc());
  String _status = 'submitted';

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final scope = AppScope.of(context);
    final weekStart = _weekStart;
    final status = _status;
    final current = isCurrentWeek(weekStart);
    return PagedList<TimesheetWeek>(
      key: ValueKey('${weekStart.toIso8601String()}|$status'),
      load: (page) => scope.timesheets.teamWeeks(status: status, weekStart: weekStart, page: page),
      refreshOn: scope.timesheets.revision,
      emptyIcon: Icons.schedule_outlined,
      emptyText: l10n.tsNoTeamWeeks,
      header: Padding(
        padding: const EdgeInsets.only(bottom: 12),
        child: Column(
          children: [
            WeekPicker(
              weekStart: weekStart,
              onPrevious: () => setState(() => _weekStart = weekStart.subtract(const Duration(days: 7))),
              onNext: current ? null : () => setState(() => _weekStart = weekStart.add(const Duration(days: 7))),
              onThisWeek: current ? null : () => setState(() => _weekStart = mondayOf(todayUtc())),
            ),
            const SizedBox(height: 4),
            Wrap(
              spacing: 8,
              runSpacing: 4,
              alignment: WrapAlignment.center,
              children: [
                for (final s in _statusFilters)
                  ChoiceChip(
                    label: Text(weekStatusLabel(l10n, s)),
                    selected: s == status,
                    onSelected: (_) => setState(() => _status = s),
                  ),
              ],
            ),
          ],
        ),
      ),
      itemBuilder: (context, week) => TeamWeekCard(week: week, onTap: () => openTeamWeek(context, week)),
    );
  }
}

/// A team member's week: name, total hours, status and when it was submitted. [footer] holds
/// actions such as Approve and Reject.
class TeamWeekCard extends StatelessWidget {
  const TeamWeekCard({super.key, required this.week, this.onTap, this.showWeek = false, this.footer});

  final TimesheetWeek week;
  final VoidCallback? onTap;
  final bool showWeek;
  final Widget? footer;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final theme = Theme.of(context);
    final muted = theme.textTheme.bodySmall?.copyWith(color: theme.colorScheme.onSurfaceVariant);
    final details = [
      if (week.employeeCode.isNotEmpty) week.employeeCode,
      if (showWeek) formatWeekRange(week.weekStart),
    ];
    return Card(
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(16),
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          week.personName.isEmpty ? l10n.employeeFallback : week.personName,
                          style: theme.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700),
                        ),
                        if (details.isNotEmpty) Text(details.join('  |  '), style: muted),
                      ],
                    ),
                  ),
                  const SizedBox(width: 8),
                  Text(
                    formatDecimalHours(week.totalHours),
                    style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              Wrap(
                spacing: 8,
                runSpacing: 6,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  WeekStatusChip(status: week.status),
                  if (week.submittedAt != null) Text(l10n.tsSubmittedAt(formatDateTime(week.submittedAt!)), style: muted),
                ],
              ),
              if (week.isRejected && week.rejectionReason != null)
                Padding(
                  padding: const EdgeInsets.only(top: 6),
                  child: Text(l10n.rejectedReason(week.rejectionReason!), style: muted?.copyWith(color: AppTheme.absent)),
                ),
              if (footer != null) ...[const SizedBox(height: 12), footer!],
            ],
          ),
        ),
      ),
    );
  }
}

/// Reject and Approve side by side; both disabled while [busy].
class DecisionButtons extends StatelessWidget {
  const DecisionButtons({super.key, required this.busy, required this.onApprove, required this.onReject});

  final bool busy;
  final VoidCallback onApprove;
  final VoidCallback onReject;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return Row(
      children: [
        Expanded(
          child: OutlinedButton.icon(
            style: OutlinedButton.styleFrom(foregroundColor: AppTheme.absent, minimumSize: const Size.fromHeight(48)),
            onPressed: busy ? null : onReject,
            icon: const Icon(Icons.close),
            label: Text(l10n.reject),
          ),
        ),
        const SizedBox(width: 12),
        Expanded(
          child: FilledButton.icon(
            style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(48)),
            onPressed: busy ? null : onApprove,
            icon: busy
                ? const SizedBox.square(dimension: 18, child: CircularProgressIndicator(strokeWidth: 2))
                : const Icon(Icons.check),
            label: Text(l10n.approve),
          ),
        ),
      ],
    );
  }
}

/// A team member's week, read-only, with every day's entries and over-attendance warnings.
class TeamWeekScreen extends StatefulWidget {
  const TeamWeekScreen({super.key, required this.summary});

  /// The list item that was opened; shown until the full week arrives.
  final TimesheetWeek summary;

  @override
  State<TeamWeekScreen> createState() => _TeamWeekScreenState();
}

class _TeamWeekScreenState extends State<TeamWeekScreen> {
  late final AppScope _scope = AppScope.of(context);
  TimesheetWeekView? _data;
  Object? _error;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final id = widget.summary.id;
    if (id == null) return;
    setState(() => _error = null);
    try {
      final data = await _scope.timesheets.teamWeek(id);
      if (mounted) setState(() => _data = data);
    } on Exception catch (e) {
      if (mounted) setState(() => _error = e);
    }
  }

  Future<void> _decide({required bool approve}) async {
    final l10n = context.l10n;
    final id = widget.summary.id;
    if (id == null) return;
    String? reason;
    if (!approve) {
      reason = await askRejectReason(context);
      if (reason == null || !mounted) return;
    }
    setState(() => _busy = true);
    try {
      await _scope.timesheets.decide(id, approve: approve, reason: reason);
      if (!mounted) return;
      AppScope.showMessage(approve ? l10n.tsApproved : l10n.tsRejected);
      Navigator.of(context).pop();
    } on Exception catch (e) {
      AppScope.showMessage(timesheetErrorText(l10n, e, saving: true));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final theme = Theme.of(context);
    final data = _data;
    final error = _error;
    final week = data?.week ?? widget.summary;
    final name = week.personName.isNotEmpty
        ? week.personName
        : (widget.summary.personName.isNotEmpty ? widget.summary.personName : l10n.employeeFallback);
    final code = week.employeeCode.isNotEmpty ? week.employeeCode : widget.summary.employeeCode;

    return Scaffold(
      appBar: AppBar(title: Text(name)),
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 24),
          children: [
            Text(
              [if (code.isNotEmpty) code, formatWeekRange(week.weekStart)].join('  |  '),
              style: theme.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700),
            ),
            const SizedBox(height: 12),
            WeekSummaryCard(week: week),
            const SizedBox(height: 12),
            if (data == null && error != null)
              ErrorRetry(message: timesheetErrorText(l10n, error), onRetry: _load)
            else if (data == null)
              const Padding(padding: EdgeInsets.all(48), child: Center(child: CircularProgressIndicator()))
            else ...[
              if (error != null) InlineError(message: timesheetErrorText(l10n, error), onRetry: _load),
              for (final day in data.days)
                Padding(padding: const EdgeInsets.only(bottom: 8), child: TimesheetDayCard(day: day)),
            ],
          ],
        ),
      ),
      bottomNavigationBar: week.isSubmitted
          ? SafeArea(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 12),
                child: DecisionButtons(
                  busy: _busy,
                  onApprove: () => _decide(approve: true),
                  onReject: () => _decide(approve: false),
                ),
              ),
            )
          : null,
    );
  }
}

class _RejectReasonDialog extends StatefulWidget {
  const _RejectReasonDialog();

  @override
  State<_RejectReasonDialog> createState() => _RejectReasonDialogState();
}

class _RejectReasonDialogState extends State<_RejectReasonDialog> {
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
      title: Text(l10n.tsRejectTitle),
      content: TextField(
        controller: _reason,
        autofocus: true,
        maxLength: 500,
        maxLines: 3,
        decoration: InputDecoration(
          labelText: l10n.reason,
          hintText: l10n.shownToEmployee,
          helperText: l10n.tsReasonTooShort,
          helperMaxLines: 2,
        ),
        onChanged: (_) => setState(() {}),
      ),
      actions: [
        TextButton(onPressed: () => Navigator.pop(context), child: Text(l10n.cancel)),
        FilledButton(
          onPressed: reason.length < 3 ? null : () => Navigator.pop(context, reason),
          child: Text(l10n.reject),
        ),
      ],
    );
  }
}
