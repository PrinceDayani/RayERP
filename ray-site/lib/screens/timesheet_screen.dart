import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import '../app_scope.dart';
import '../config/theme.dart';
import '../l10n/l10n.dart';
import '../models/timesheet.dart';
import '../services/api_client.dart';
import '../services/attendance_service.dart';
import '../utils/errors.dart';
import '../widgets/attendance_widgets.dart';
import '../widgets/ui.dart';
import 'history_screen.dart';
import 'timesheet_day_screen.dart';

/// `1 Dec  -  7 Dec 2026`.
String formatWeekRange(DateTime weekStart) =>
    '${DateFormat.MMMd().format(weekStart)}  -  ${DateFormat.yMMMd().format(weekStart.add(const Duration(days: 6)))}';

/// The server's message, or the app's own words for the timesheet error codes it knows. [saving]
/// turns a missing connection into "connect to save": timesheet writes are never queued offline.
String timesheetErrorText(AppLocalizations l10n, Object error, {bool saving = false}) {
  if (saving && isNetworkError(error)) return l10n.tsConnectToSave;
  final known = switch (error is ApiException ? error.code : null) {
    'WEEK_LOCKED' => l10n.tsErrWeekLocked,
    'DAY_OVER_24H' => l10n.tsDayOver24,
    'PROJECT_NOT_ALLOWED' => l10n.tsErrProjectNotAllowed,
    'NO_EMPLOYEE_RECORD' => l10n.tsErrNoEmployee,
    'WEEK_NOT_SUBMITTED' => l10n.tsErrWeekNotSubmitted,
    _ => null,
  };
  return known ?? describeError(l10n, error);
}

/// Retrying cannot help an account without an Employee record.
bool isNoEmployeeRecord(Object error) => error is ApiException && error.code == 'NO_EMPLOYEE_RECORD';

String weekStatusLabel(AppLocalizations l10n, String status) => switch (status) {
      'draft' => l10n.tsStatusDraft,
      'submitted' => l10n.tsStatusSubmitted,
      'approved' => l10n.wordApproved,
      'rejected' => l10n.wordRejected,
      _ => status,
    };

Color weekStatusColor(String status) => switch (status) {
      'submitted' => AppTheme.pending,
      'approved' => AppTheme.present,
      'rejected' => AppTheme.absent,
      _ => AppTheme.offline,
    };

String projectLabel(AppLocalizations l10n, TimesheetProject project) {
  final name = project.name.isEmpty ? l10n.project : project.name;
  return project.code.isEmpty ? name : '$name (${project.code})';
}

/// An entry as listed: its project, with the label when there is one; else the label alone.
String entryLabel(AppLocalizations l10n, TimesheetEntry entry) {
  final project = entry.project;
  if (project == null) return entry.label.isEmpty ? l10n.tsWorkLabel : entry.label;
  return entry.label.isEmpty ? projectLabel(l10n, project) : '${projectLabel(l10n, project)} · ${entry.label}';
}

/// Personal Timesheet tab: work hours per project (Hours) and the attendance month (Attendance).
class TimesheetScreen extends StatelessWidget {
  const TimesheetScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return DefaultTabController(
      length: 2,
      child: Column(
        children: [
          Material(
            color: Colors.white,
            child: TabBar(
              tabs: [
                Tab(icon: const Icon(Icons.timer_outlined, size: 20), text: l10n.tsTabHours),
                Tab(icon: const Icon(Icons.calendar_month_outlined, size: 20), text: l10n.tabAttendance),
              ],
            ),
          ),
          const Expanded(child: TabBarView(children: [MyWorkWeekView(), HistoryScreen()])),
        ],
      ),
    );
  }
}

/// One week of the signed-in person's hours: open a day to log hours, then submit the week to the
/// team leader. Read-only once submitted or approved.
class MyWorkWeekView extends StatefulWidget {
  const MyWorkWeekView({super.key});

  @override
  State<MyWorkWeekView> createState() => _MyWorkWeekViewState();
}

class _MyWorkWeekViewState extends State<MyWorkWeekView> {
  late final AppScope _scope = AppScope.of(context);
  DateTime _anchor = todayUtc();
  TimesheetWeekView? _data;
  Object? _error;
  bool _loading = true;
  bool _busy = false;

  /// Reused when a submit is retried after a dropped connection, so it is applied once.
  String? _submitKey;

  @override
  void initState() {
    super.initState();
    _scope.timesheets.revision.addListener(_load);
    _load();
  }

  @override
  void dispose() {
    _scope.timesheets.revision.removeListener(_load);
    super.dispose();
  }

  DateTime get _weekStart => _data?.week.weekStart ?? mondayOf(_anchor);

  Future<void> _load() async {
    final anchor = _anchor;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final data = await _scope.timesheets.myWeek(anchor);
      if (mounted && anchor == _anchor) setState(() => _data = data);
    } on Exception catch (e) {
      if (mounted && anchor == _anchor) setState(() => _error = e);
    } finally {
      if (mounted && anchor == _anchor) setState(() => _loading = false);
    }
  }

  void _goTo(DateTime anchor) {
    setState(() {
      _anchor = anchor;
      _data = null;
      _submitKey = null;
    });
    _load();
  }

  Future<void> _openDay(TimesheetDay day) async {
    final saved = await Navigator.of(context).push<SavedDay>(
      MaterialPageRoute(builder: (_) => TimesheetDayScreen(day: day)),
    );
    final data = _data;
    if (saved == null || !mounted || data == null || !data.days.any((d) => d.date == saved.day.date)) return;
    setState(() => _data = data.withSaved(saved));
  }

  Future<void> _submit(TimesheetWeekView data) async {
    final l10n = context.l10n;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(l10n.tsSubmitTitle),
        content: Text(l10n.tsSubmitBody(formatDecimalHours(data.week.totalHours), formatWeekRange(data.week.weekStart))),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: Text(l10n.cancel)),
          FilledButton(onPressed: () => Navigator.pop(context, true), child: Text(l10n.tsSubmit)),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    setState(() => _busy = true);
    final key = _submitKey ??= AttendanceService.newRequestId();
    try {
      await _scope.timesheets.submit(data.week.weekStart, requestId: key);
      _submitKey = null;
      AppScope.showMessage(l10n.tsSubmitted);
    } on Exception catch (e) {
      // Only a retry of the same attempt may reuse the key; a refused submit starts fresh.
      if (!isTransientFailure(e)) _submitKey = null;
      AppScope.showMessage(timesheetErrorText(l10n, e, saving: true));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _recall(TimesheetWeekView data) async {
    final l10n = context.l10n;
    setState(() => _busy = true);
    try {
      await _scope.timesheets.recall(data.week.weekStart);
      AppScope.showMessage(l10n.tsRecalled);
    } on Exception catch (e) {
      AppScope.showMessage(timesheetErrorText(l10n, e, saving: true));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final data = _data;
    final error = _error;
    final weekStart = _weekStart;
    final current = isCurrentWeek(weekStart);
    final today = todayUtc();

    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
        children: [
          WeekPicker(
            weekStart: weekStart,
            onPrevious: _busy ? null : () => _goTo(weekStart.subtract(const Duration(days: 7))),
            onNext: _busy || current ? null : () => _goTo(weekStart.add(const Duration(days: 7))),
            onThisWeek: current ? null : () => _goTo(todayUtc()),
          ),
          if (_loading && data != null) const LinearProgressIndicator(),
          if (data == null && error != null)
            isNoEmployeeRecord(error)
                ? EmptyState(icon: Icons.badge_outlined, message: l10n.tsErrNoEmployee)
                : ErrorRetry(message: timesheetErrorText(l10n, error), onRetry: _load)
          else if (data == null)
            const Padding(padding: EdgeInsets.all(48), child: Center(child: CircularProgressIndicator()))
          else ...[
            if (error != null) InlineError(message: timesheetErrorText(l10n, error), onRetry: _load),
            const SizedBox(height: 8),
            WeekSummaryCard(week: data.week),
            if (!data.editable)
              _Hint(
                icon: Icons.lock_outline,
                text: data.week.isSubmitted
                    ? l10n.tsLockedSubmitted
                    : data.week.isApproved
                        ? l10n.tsLockedApproved
                        : l10n.tsLocked,
              )
            else if (data.week.totalHours == 0)
              _Hint(icon: Icons.touch_app_outlined, text: l10n.tsTapDayToLog),
            const SizedBox(height: 12),
            for (final day in data.days)
              Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: TimesheetDayCard(
                  day: day,
                  onTap: data.editable && !_busy && isDayInEditWindow(day.date, today: today) ? () => _openDay(day) : null,
                ),
              ),
            const SizedBox(height: 8),
            if (data.editable && data.week.totalHours > 0)
              FilledButton.icon(
                style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(48)),
                onPressed: _busy ? null : () => _submit(data),
                icon: _busy
                    ? const SizedBox.square(dimension: 18, child: CircularProgressIndicator(strokeWidth: 2))
                    : const Icon(Icons.send_outlined),
                label: Text(l10n.tsSubmitWeek),
              ),
            if (data.week.isSubmitted)
              OutlinedButton.icon(
                style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(48)),
                onPressed: _busy ? null : () => _recall(data),
                icon: _busy
                    ? const SizedBox.square(dimension: 18, child: CircularProgressIndicator(strokeWidth: 2))
                    : const Icon(Icons.undo),
                label: Text(l10n.tsRecallWeek),
              ),
          ],
        ],
      ),
    );
  }
}

/// Previous / next arrows around the week's dates, with "This week" when another week is shown.
class WeekPicker extends StatelessWidget {
  const WeekPicker({super.key, required this.weekStart, this.onPrevious, this.onNext, this.onThisWeek});

  final DateTime weekStart;
  final VoidCallback? onPrevious;
  final VoidCallback? onNext;

  /// Null hides the button (the current week is shown).
  final VoidCallback? onThisWeek;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final theme = Theme.of(context);
    return Row(
      children: [
        IconButton(tooltip: l10n.tsPreviousWeek, onPressed: onPrevious, icon: const Icon(Icons.chevron_left)),
        Expanded(
          child: Column(
            children: [
              Text(
                formatWeekRange(weekStart),
                textAlign: TextAlign.center,
                style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700),
              ),
              if (onThisWeek != null) TextButton(onPressed: onThisWeek, child: Text(l10n.tsThisWeek)),
            ],
          ),
        ),
        IconButton(tooltip: l10n.tsNextWeek, onPressed: onNext, icon: const Icon(Icons.chevron_right)),
      ],
    );
  }
}

/// Looks like [StatusChip], but a long label wraps instead of overflowing at large text sizes.
class WeekStatusChip extends StatelessWidget {
  const WeekStatusChip({super.key, required this.status});

  final String status;

  @override
  Widget build(BuildContext context) {
    final color = weekStatusColor(status);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(color: color.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(20)),
      child: Text(
        weekStatusLabel(context.l10n, status),
        style: Theme.of(context).textTheme.labelMedium?.copyWith(color: color, fontWeight: FontWeight.w600),
      ),
    );
  }
}

/// Week total, status, when it was submitted and decided, and the rejection reason.
class WeekSummaryCard extends StatelessWidget {
  const WeekSummaryCard({super.key, required this.week});

  final TimesheetWeek week;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final theme = Theme.of(context);
    final muted = theme.textTheme.bodySmall?.copyWith(color: theme.colorScheme.onSurfaceVariant);
    final decided = [
      if (week.decidedBy.isNotEmpty) l10n.decidedBy(week.decidedBy),
      if (week.decidedAt != null) formatDateTime(week.decidedAt!),
    ];
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Wrap(
              alignment: WrapAlignment.spaceBetween,
              crossAxisAlignment: WrapCrossAlignment.center,
              spacing: 12,
              runSpacing: 8,
              children: [
                Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(l10n.tsWeekTotal, style: theme.textTheme.labelMedium),
                    Text(
                      formatDecimalHours(week.totalHours),
                      style: theme.textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w800),
                    ),
                  ],
                ),
                WeekStatusChip(status: week.status),
              ],
            ),
            if (week.submittedAt != null) ...[
              const SizedBox(height: 8),
              Text(l10n.tsSubmittedAt(formatDateTime(week.submittedAt!)), style: muted),
            ],
            if (decided.isNotEmpty) Text(decided.join('  |  '), style: muted),
            if (week.isRejected && week.rejectionReason != null) ...[
              const SizedBox(height: 8),
              Text(
                l10n.rejectedReason(week.rejectionReason!),
                style: theme.textTheme.bodyMedium?.copyWith(color: AppTheme.absent, fontWeight: FontWeight.w600),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

/// One day: date, hours logged, hours attended, a warning when more was logged than attended,
/// and the entries. Tappable only when [onTap] is set.
class TimesheetDayCard extends StatelessWidget {
  const TimesheetDayCard({super.key, required this.day, this.onTap});

  final TimesheetDay day;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final theme = Theme.of(context);
    final muted = theme.textTheme.bodySmall?.copyWith(color: theme.colorScheme.onSurfaceVariant);
    final attended = day.attendedHours;
    return Card(
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(16),
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 8, 12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text(
                      DateFormat.MMMEd().format(day.date),
                      style: theme.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Text(
                    formatDecimalHours(day.loggedHours),
                    style: theme.textTheme.titleSmall?.copyWith(
                      fontWeight: FontWeight.w800,
                      color: day.loggedHours > 0 ? null : theme.colorScheme.onSurfaceVariant,
                    ),
                  ),
                  SizedBox(
                    width: 32,
                    child: onTap == null
                        ? null
                        : Icon(Icons.chevron_right, color: theme.colorScheme.onSurfaceVariant),
                  ),
                ],
              ),
              Padding(
                padding: const EdgeInsets.only(right: 8),
                child: Text(attended == null ? l10n.tsNoAttendance : l10n.tsAttended(formatDecimalHours(attended)), style: muted),
              ),
              if (day.overAttended)
                Padding(
                  padding: const EdgeInsets.only(top: 6, right: 8),
                  child: WarningLine(
                    text: attended == null ? l10n.tsLoggedWithoutAttendance : l10n.tsOverAttended(formatDecimalHours(attended)),
                  ),
                ),
              for (final entry in day.entries)
                Padding(
                  padding: const EdgeInsets.only(top: 8, right: 8),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(entryLabel(l10n, entry), style: theme.textTheme.bodyMedium),
                            if (entry.task != null && entry.task!.title.isNotEmpty) Text(entry.task!.title, style: muted),
                            if (entry.description.isNotEmpty) Text(entry.description, style: muted),
                          ],
                        ),
                      ),
                      const SizedBox(width: 8),
                      Text(formatDecimalHours(entry.hours), style: theme.textTheme.bodyMedium),
                    ],
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Amber warning icon with its explanation.
class WarningLine extends StatelessWidget {
  const WarningLine({super.key, required this.text});

  final String text;

  @override
  Widget build(BuildContext context) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Icon(Icons.warning_amber_rounded, size: 18, color: AppTheme.late),
        const SizedBox(width: 6),
        Expanded(
          child: Text(
            text,
            style: Theme.of(context).textTheme.bodySmall?.copyWith(color: AppTheme.late, fontWeight: FontWeight.w600),
          ),
        ),
      ],
    );
  }
}

/// A failed refresh above content that is still shown.
class InlineError extends StatelessWidget {
  const InlineError({super.key, required this.message, required this.onRetry});

  final String message;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.only(top: 8),
      child: Card(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 8, 4),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Icon(Icons.cloud_off_outlined, size: 20, color: theme.colorScheme.error),
                  const SizedBox(width: 8),
                  Expanded(child: Text(message, style: theme.textTheme.bodyMedium)),
                ],
              ),
              Align(
                alignment: Alignment.centerRight,
                child: TextButton.icon(onPressed: onRetry, icon: const Icon(Icons.refresh), label: Text(context.l10n.retry)),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _Hint extends StatelessWidget {
  const _Hint({required this.icon, required this.text});

  final IconData icon;
  final String text;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.fromLTRB(4, 12, 4, 0),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, size: 18, color: theme.colorScheme.onSurfaceVariant),
          const SizedBox(width: 8),
          Expanded(child: Text(text, style: theme.textTheme.bodyMedium?.copyWith(color: theme.colorScheme.onSurfaceVariant))),
        ],
      ),
    );
  }
}
