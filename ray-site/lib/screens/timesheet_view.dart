import 'package:flutter/material.dart';

import '../app_scope.dart';
import '../config/theme.dart';
import '../l10n/l10n.dart';
import '../models/team_reports.dart';
import '../services/team_month_report.dart';
import '../utils/dates.dart';
import '../utils/errors.dart';
import '../widgets/attendance_widgets.dart';
import '../widgets/ui.dart';

const _nameWidth = 136.0;
const _cellWidth = 36.0;
const _rowHeight = 56.0;
const _headerHeight = 44.0;

/// People x days for a month. Names stay put while the days scroll sideways; a cell shows the
/// status colour and hours worked (outlined while pending, struck through when rejected).
class TimesheetView extends StatefulWidget {
  const TimesheetView({super.key});

  @override
  State<TimesheetView> createState() => _TimesheetViewState();
}

class _TimesheetViewState extends State<TimesheetView> {
  late final AppScope _scope = AppScope.of(context);
  DateTime _month = DateTime(DateTime.now().year, DateTime.now().month);
  Timesheet? _data;
  Object? _error;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _scope.attendance.revision.addListener(_load);
    _load();
  }

  @override
  void dispose() {
    _scope.attendance.revision.removeListener(_load);
    super.dispose();
  }

  bool get _isCurrentMonth {
    final now = DateTime.now();
    return _month.year == now.year && _month.month == now.month;
  }

  Future<void> _load() async {
    final month = _month;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final data = await _scope.team.timesheet(month);
      if (mounted && month == _month) setState(() => _data = data);
    } on Exception catch (e) {
      if (mounted && month == _month) setState(() => _error = e);
    } finally {
      if (mounted && month == _month) setState(() => _loading = false);
    }
  }

  void _shift(int delta) {
    setState(() {
      _month = DateTime(_month.year, _month.month + delta);
      _data = null;
    });
    _load();
  }

  Future<void> _export(Timesheet sheet) async {
    final l10n = context.l10n;
    final asPdf = await showModalBottomSheet<bool>(
      context: context,
      showDragHandle: true,
      builder: (context) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ListTile(title: Text(l10n.exportTeamMonth)),
            ListTile(
              leading: const Icon(Icons.picture_as_pdf_outlined),
              title: Text(l10n.exportPdf),
              onTap: () => Navigator.pop(context, true),
            ),
            ListTile(
              leading: const Icon(Icons.table_chart_outlined),
              title: Text(l10n.exportCsv),
              onTap: () => Navigator.pop(context, false),
            ),
            const SizedBox(height: 8),
          ],
        ),
      ),
    );
    if (asPdf == null) return;
    try {
      await TeamMonthReport(sheet).share(asPdf: asPdf);
    } on Exception catch (e) {
      AppScope.showMessage(describeError(l10n, e));
    }
  }

  void _showCell(TimesheetPerson person, int day, TimesheetCell? cell) {
    final l10n = context.l10n;
    final date = DateTime.utc(_month.year, _month.month, day);
    showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      builder: (context) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 0, 16, 24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(person.name, style: Theme.of(context).textTheme.titleMedium),
              Text(formatDay(date)),
              const SizedBox(height: 12),
              if (cell == null)
                Text(l10n.noAttendanceOn(formatDay(date)))
              else ...[
                Text(
                  cell.checkOut == null
                      ? '${formatTime(cell.checkIn)}  -  --'
                      : '${formatTime(cell.checkIn)}  -  ${formatTime(cell.checkOut!)}   (${formatHours(cell.totalHours)})',
                  style: Theme.of(context).textTheme.titleSmall,
                ),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  runSpacing: 6,
                  children: [
                    StatusChip(label: statusLabel(l10n, cell.status), color: AppTheme.forStatus(cell.status)),
                    StatusChip(label: approvalLabel(l10n, cell.approvalStatus), color: AppTheme.forApproval(cell.approvalStatus)),
                    if (cell.overtimeHours > 0)
                      StatusChip(label: l10n.overtimeShort(formatHours(cell.overtimeHours)), color: AppTheme.halfDay),
                    if (cell.capturedOffline) StatusChip(label: l10n.recordedOffline, color: AppTheme.offline),
                  ],
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final theme = Theme.of(context);
    final sheet = _data;
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.fromLTRB(12, 8, 12, 24),
        children: [
          Row(
            children: [
              IconButton(tooltip: l10n.previousMonth, onPressed: () => _shift(-1), icon: const Icon(Icons.chevron_left)),
              Expanded(child: Text(formatMonth(_month), textAlign: TextAlign.center, style: theme.textTheme.titleMedium)),
              IconButton(
                tooltip: l10n.nextMonth,
                onPressed: _isCurrentMonth ? null : () => _shift(1),
                icon: const Icon(Icons.chevron_right),
              ),
              IconButton(
                tooltip: l10n.exportTeamMonth,
                onPressed: sheet == null || sheet.people.isEmpty ? null : () => _export(sheet),
                icon: const Icon(Icons.ios_share),
              ),
            ],
          ),
          if (_loading && sheet != null) const LinearProgressIndicator(),
          const SizedBox(height: 8),
          if (sheet == null && _error != null)
            ErrorRetry(message: describeError(l10n, _error!), onRetry: _load)
          else if (sheet == null)
            const Padding(padding: EdgeInsets.all(48), child: Center(child: CircularProgressIndicator()))
          else if (sheet.people.isEmpty)
            EmptyState(icon: Icons.groups_outlined, message: l10n.noTeamMembers)
          else ...[
            Card(clipBehavior: Clip.antiAlias, child: _Grid(sheet: sheet, onTap: _showCell)),
            const SizedBox(height: 12),
            Wrap(
              spacing: 12,
              runSpacing: 6,
              children: [
                _Key(color: AppTheme.present, label: l10n.statusPresent),
                _Key(color: AppTheme.late, label: l10n.statusLate),
                _Key(color: AppTheme.halfDay, label: l10n.statusHalfDay),
                _Key(color: AppTheme.pending, label: l10n.approvalPending, outlined: true),
              ],
            ),
          ],
        ],
      ),
    );
  }
}

class _Grid extends StatelessWidget {
  const _Grid({required this.sheet, required this.onTap});

  final Timesheet sheet;
  final void Function(TimesheetPerson person, int day, TimesheetCell? cell) onTap;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final theme = Theme.of(context);
    final material = MaterialLocalizations.of(context);
    final days = sheet.daysInMonth;
    final now = DateTime.now();
    bool isFuture(int day) => DateTime(sheet.month.year, sheet.month.month, day).isAfter(now);
    bool isSunday(int day) => DateTime.utc(sheet.month.year, sheet.month.month, day).weekday == DateTime.sunday;

    final names = Column(
      children: [
        Container(
          height: _headerHeight,
          width: _nameWidth,
          alignment: Alignment.centerLeft,
          padding: const EdgeInsets.symmetric(horizontal: 12),
          child: Text(l10n.person, style: theme.textTheme.labelMedium?.copyWith(fontWeight: FontWeight.w700)),
        ),
        for (final person in sheet.people)
          Container(
            height: _rowHeight,
            width: _nameWidth,
            padding: const EdgeInsets.symmetric(horizontal: 12),
            decoration: const BoxDecoration(border: Border(top: BorderSide(color: AppTheme.line))),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(person.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: theme.textTheme.bodySmall?.copyWith(fontWeight: FontWeight.w700)),
                Builder(builder: (context) {
                  final s = sheet.summaryFor(person.id);
                  return Text(
                    '${l10n.daysShort(s.presentDays)}  ${formatHours(s.hours)}',
                    maxLines: 1,
                    style: theme.textTheme.labelSmall?.copyWith(color: theme.colorScheme.onSurfaceVariant),
                  );
                }),
              ],
            ),
          ),
      ],
    );

    final grid = Column(
      children: [
        Row(
          children: [
            for (var d = 1; d <= days; d++)
              Container(
                width: _cellWidth,
                height: _headerHeight,
                color: isSunday(d) ? AppTheme.canvas : null,
                alignment: Alignment.center,
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    Text(
                      material.narrowWeekdays[DateTime.utc(sheet.month.year, sheet.month.month, d).weekday % 7],
                      style: theme.textTheme.labelSmall?.copyWith(color: theme.colorScheme.onSurfaceVariant),
                    ),
                    Text('$d', style: theme.textTheme.labelMedium?.copyWith(fontWeight: FontWeight.w600)),
                  ],
                ),
              ),
          ],
        ),
        for (final person in sheet.people)
          Row(
            children: [
              for (var d = 1; d <= days; d++)
                Container(
                  width: _cellWidth,
                  height: _rowHeight,
                  decoration: BoxDecoration(
                    color: isSunday(d) ? AppTheme.canvas : null,
                    border: const Border(top: BorderSide(color: AppTheme.line)),
                  ),
                  alignment: Alignment.center,
                  child: _Cell(
                    cell: sheet.cells[person.id]?[d],
                    future: isFuture(d),
                    onTap: () => onTap(person, d, sheet.cells[person.id]?[d]),
                  ),
                ),
            ],
          ),
      ],
    );

    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Container(
          decoration: const BoxDecoration(border: Border(right: BorderSide(color: AppTheme.line))),
          child: names,
        ),
        Expanded(child: SingleChildScrollView(scrollDirection: Axis.horizontal, child: grid)),
      ],
    );
  }
}

class _Cell extends StatelessWidget {
  const _Cell({required this.cell, required this.future, required this.onTap});

  final TimesheetCell? cell;
  final bool future;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = cell;
    if (c == null) {
      return future
          ? const SizedBox.shrink()
          : InkWell(
              onTap: onTap,
              borderRadius: BorderRadius.circular(6),
              child: const SizedBox(width: 28, height: 28, child: Center(child: Text('-', style: TextStyle(color: AppTheme.line)))),
            );
    }
    final color = AppTheme.forStatus(c.status);
    final pending = c.approvalStatus == 'pending';
    final rejected = c.approvalStatus == 'rejected';
    final hours = c.totalHours >= 10 ? c.totalHours.round().toString() : c.totalHours.toStringAsFixed(c.totalHours == c.totalHours.roundToDouble() ? 0 : 1);
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(6),
      child: Container(
        width: 30,
        height: 30,
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: rejected ? AppTheme.line : (pending ? color.withValues(alpha: 0.12) : color),
          borderRadius: BorderRadius.circular(6),
          border: pending ? Border.all(color: color, width: 1.5) : null,
        ),
        child: Text(
          c.checkOut == null ? '•' : hours,
          style: TextStyle(
            fontSize: 11,
            fontWeight: FontWeight.w700,
            color: rejected ? AppTheme.offline : (pending ? color : Colors.white),
            decoration: rejected ? TextDecoration.lineThrough : null,
          ),
        ),
      ),
    );
  }
}

class _Key extends StatelessWidget {
  const _Key({required this.color, required this.label, this.outlined = false});

  final Color color;
  final String label;
  final bool outlined;

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          width: 14,
          height: 14,
          decoration: BoxDecoration(
            color: outlined ? color.withValues(alpha: 0.12) : color,
            borderRadius: BorderRadius.circular(4),
            border: outlined ? Border.all(color: color, width: 1.5) : null,
          ),
        ),
        const SizedBox(width: 6),
        Text(label, style: Theme.of(context).textTheme.labelSmall),
      ],
    );
  }
}
