import 'package:flutter/material.dart';

import '../app_scope.dart';
import '../config/theme.dart';
import '../l10n/l10n.dart';
import '../models/attendance_record.dart';
import '../models/leave.dart';
import '../services/leave_service.dart' show WorkCalendar;

/// One month: each day shows its status colour and hours worked. Approved days are filled,
/// pending ones outlined, rejected ones greyed and struck through; approved leave is purple;
/// holidays and the person's weekly offs (from their timings) are tinted, today has a ring, future
/// days are dimmed, the selected day is raised. Holidays and weekly offs load on their own.
class MonthCalendar extends StatefulWidget {
  const MonthCalendar({
    super.key,
    required this.month,
    required this.records,
    required this.leaves,
    required this.selected,
    required this.onDayTap,
  });

  /// Any date within the month (local).
  final DateTime month;
  final List<AttendanceRecord> records;
  final List<LeaveRecord> leaves;

  /// Selected UTC calendar day, if any.
  final DateTime? selected;
  final void Function(DateTime day) onDayTap;

  /// Height for six week rows at [width], so swiping between months never changes the layout.
  static double heightFor(double width) => _headerHeight + 6 * ((width - 6 * _gap) / 7 + _gap);

  static const _gap = 4.0;
  static const _headerHeight = 28.0;

  @override
  State<MonthCalendar> createState() => _MonthCalendarState();
}

class _MonthCalendarState extends State<MonthCalendar> {
  WorkMonth? _work;

  @override
  void initState() {
    super.initState();
    _loadWorkMonth();
  }

  @override
  void didUpdateWidget(MonthCalendar oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.month.year != widget.month.year || oldWidget.month.month != widget.month.month) {
      _work = null;
      _loadWorkMonth();
    }
  }

  Future<void> _loadWorkMonth() async {
    final month = widget.month;
    try {
      final work = await WorkCalendar.of(AppScope.of(context).api).month(month);
      if (mounted && widget.month.year == month.year && widget.month.month == month.month) {
        setState(() => _work = work);
      }
    } on Exception {
      // Without the calendar the month still shows attendance and leave, with Sundays as days off.
    }
  }

  @override
  Widget build(BuildContext context) {
    final month = widget.month;
    final work = _work;
    final theme = Theme.of(context);
    final material = MaterialLocalizations.of(context);
    final byDay = {for (final r in widget.records) r.day: r};
    final daysInMonth = DateUtils.getDaysInMonth(month.year, month.month);
    final firstWeekday = DateTime.utc(month.year, month.month, 1).weekday % 7; // Sunday = 0
    final leading = (firstWeekday - material.firstDayOfWeekIndex + 7) % 7;
    final now = DateTime.now();
    final today = DateTime.utc(now.year, now.month, now.day);

    return Column(
      children: [
        SizedBox(
          height: MonthCalendar._headerHeight,
          child: Row(
            children: [
              for (var i = 0; i < 7; i++)
                Expanded(
                  child: Center(
                    child: Text(
                      material.narrowWeekdays[(material.firstDayOfWeekIndex + i) % 7],
                      style: theme.textTheme.labelSmall?.copyWith(
                        fontWeight: FontWeight.w700,
                        color: (material.firstDayOfWeekIndex + i) % 7 == 0 ? AppTheme.brand : theme.colorScheme.onSurfaceVariant,
                      ),
                    ),
                  ),
                ),
            ],
          ),
        ),
        GridView.count(
          crossAxisCount: 7,
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          mainAxisSpacing: MonthCalendar._gap,
          crossAxisSpacing: MonthCalendar._gap,
          children: [
            for (var i = 0; i < leading; i++) const SizedBox.shrink(),
            for (var d = 1; d <= daysInMonth; d++)
              Builder(builder: (context) {
                final day = DateTime.utc(month.year, month.month, d);
                final holiday = work?.holidays[day];
                return _DayCell(
                  day: day,
                  record: byDay[day],
                  onLeave: widget.leaves.any((l) => l.covers(day)),
                  isToday: day == today,
                  isFuture: day.isAfter(today),
                  isWeeklyOff: work == null ? day.weekday == DateTime.sunday : work.weeklyOffs.contains(day),
                  holiday: holiday?.name,
                  isSelected: day == widget.selected,
                  onTap: () => widget.onDayTap(day),
                );
              }),
          ],
        ),
      ],
    );
  }
}

class _DayCell extends StatelessWidget {
  const _DayCell({
    required this.day,
    required this.record,
    required this.onLeave,
    required this.isToday,
    required this.isFuture,
    required this.isWeeklyOff,
    required this.holiday,
    required this.isSelected,
    required this.onTap,
  });

  final DateTime day;
  final AttendanceRecord? record;
  final bool onLeave;
  final bool isToday;
  final bool isFuture;
  final bool isWeeklyOff;

  /// The holiday's name, if the day is one.
  final String? holiday;
  final bool isSelected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final r = record;
    final rejected = r?.isRejected == true;
    final pending = r?.isPending == true;
    final statusColor = r == null ? null : AppTheme.forStatus(r.status);

    Color? fill;
    Color text = isFuture ? theme.colorScheme.onSurface.withValues(alpha: 0.35) : theme.colorScheme.onSurface;
    BoxBorder? border;
    if (r != null && !rejected && !pending) {
      fill = statusColor;
      text = Colors.white;
    } else if (r != null && pending) {
      fill = statusColor!.withValues(alpha: 0.12);
      border = Border.all(color: statusColor, width: 1.5);
      text = statusColor;
    } else if (rejected) {
      fill = AppTheme.line;
      text = AppTheme.offline;
    } else if (onLeave) {
      fill = AppTheme.leave.withValues(alpha: 0.14);
      text = AppTheme.leave;
    } else if (holiday != null) {
      fill = AppTheme.brand.withValues(alpha: 0.12);
      text = AppTheme.brand;
    } else if (isWeeklyOff) {
      fill = AppTheme.line.withValues(alpha: 0.7);
    }
    if (isToday) border = Border.all(color: AppTheme.brand, width: 2);
    if (isSelected) border = Border.all(color: theme.colorScheme.onSurface, width: 2);

    final hours = r?.checkOut == null || rejected ? null : r!.totalHours;
    final cell = Semantics(
      button: true,
      selected: isSelected,
      label: holiday,
      child: Material(
        color: fill ?? Colors.transparent,
        borderRadius: BorderRadius.circular(10),
        elevation: isSelected ? 2 : 0,
        child: InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(10),
          child: Container(
            decoration: BoxDecoration(borderRadius: BorderRadius.circular(10), border: border),
            child: Stack(
              children: [
                // Large text sizes shrink to fit the fixed square cell instead of clipping.
                Center(
                  child: FittedBox(
                    fit: BoxFit.scaleDown,
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(
                          '${day.day}',
                          style: theme.textTheme.bodyMedium?.copyWith(
                            color: text,
                            fontWeight: r != null || isToday ? FontWeight.w800 : FontWeight.w500,
                            decoration: rejected ? TextDecoration.lineThrough : null,
                          ),
                        ),
                        if (hours != null)
                          Text(
                            '${hours.toStringAsFixed(hours == hours.roundToDouble() ? 0 : 1)}h',
                            style: TextStyle(fontSize: 9, height: 1.1, color: text, fontWeight: FontWeight.w600),
                          ),
                      ],
                    ),
                  ),
                ),
                if (r?.capturedOffline == true)
                  Positioned(
                    right: 4,
                    top: 4,
                    child: Icon(Icons.cloud_off, size: 9, color: text.withValues(alpha: 0.9)),
                  ),
                if (holiday != null)
                  const Positioned(
                    left: 0,
                    right: 0,
                    bottom: 4,
                    child: Center(child: CircleAvatar(radius: 2, backgroundColor: AppTheme.brand)),
                  ),
              ],
            ),
          ),
        ),
      ),
    );
    // Long-press shows the holiday's name.
    return holiday == null ? cell : Tooltip(message: holiday!, child: cell);
  }
}

class CalendarLegend extends StatelessWidget {
  const CalendarLegend({super.key});

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return Wrap(
      spacing: 14,
      runSpacing: 8,
      children: [
        _Swatch(fill: AppTheme.present, label: l10n.statusPresent),
        _Swatch(fill: AppTheme.late, label: l10n.statusLate),
        _Swatch(fill: AppTheme.halfDay, label: l10n.statusHalfDay),
        _Swatch(fill: AppTheme.leave.withValues(alpha: 0.14), label: l10n.legendLeave, border: AppTheme.leave),
        _Swatch(fill: AppTheme.pending.withValues(alpha: 0.12), label: l10n.approvalPending, border: AppTheme.pending),
        _Swatch(fill: AppTheme.brand.withValues(alpha: 0.12), label: l10n.legendHoliday),
        _Swatch(fill: AppTheme.line.withValues(alpha: 0.7), label: l10n.legendWeeklyOff),
        _Swatch(fill: Colors.transparent, label: l10n.legendToday, border: AppTheme.brand),
      ],
    );
  }
}

class _Swatch extends StatelessWidget {
  const _Swatch({required this.fill, required this.label, this.border});

  final Color fill;
  final String label;
  final Color? border;

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          width: 14,
          height: 14,
          decoration: BoxDecoration(
            color: fill,
            borderRadius: BorderRadius.circular(4),
            border: border == null ? null : Border.all(color: border!, width: 1.5),
          ),
        ),
        const SizedBox(width: 6),
        Flexible(child: Text(label, style: Theme.of(context).textTheme.labelSmall)),
      ],
    );
  }
}
