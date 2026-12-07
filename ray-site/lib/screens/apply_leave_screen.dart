import 'package:flutter/material.dart';

import '../app_scope.dart';
import '../config/theme.dart';
import '../l10n/l10n.dart';
import '../models/leave.dart';
import '../utils/errors.dart';
import '../widgets/attendance_widgets.dart';
import 'leave_screen.dart';

class ApplyLeaveScreen extends StatefulWidget {
  const ApplyLeaveScreen({super.key, required this.myLeaves, this.balance});

  final MyLeaves myLeaves;

  /// This year's balance per type, if the caller already has it; otherwise it is loaded here.
  final Map<String, LeaveBalance>? balance;

  @override
  State<ApplyLeaveScreen> createState() => _ApplyLeaveScreenState();
}

class _ApplyLeaveScreenState extends State<ApplyLeaveScreen> {
  static const _lookbackDays = 30;
  static const _lookaheadDays = 365;

  late final AppScope _scope = AppScope.of(context);
  final _formKey = GlobalKey<FormState>();
  final _reason = TextEditingController();
  String _type = leaveTypes.first;
  DateTimeRange? _range;

  /// `first` or `second` for a half day; only offered for a single day.
  String? _halfDay;
  Map<String, LeaveBalance>? _balance;
  LeavePreview? _preview;
  bool _counting = false;
  bool _countFailed = false;
  int _previewRequest = 0;
  bool _busy = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _balance = widget.balance;
    if (_balance == null) _loadBalance();
  }

  @override
  void dispose() {
    _reason.dispose();
    super.dispose();
  }

  /// The balance is a guide only; without it the form still works.
  Future<void> _loadBalance() async {
    try {
      final balance = await _scope.leaves.balance();
      if (mounted) setState(() => _balance = balance);
    } on Exception {
      return;
    }
  }

  bool get _singleDay {
    final range = _range;
    return range != null && DateUtils.isSameDay(range.start, range.end);
  }

  Future<void> _pickRange() async {
    final today = DateUtils.dateOnly(DateTime.now());
    final picked = await showDateRangePicker(
      context: context,
      initialDateRange: _range,
      firstDate: today.subtract(const Duration(days: _lookbackDays)),
      lastDate: today.add(const Duration(days: _lookaheadDays)),
    );
    if (picked == null) return;
    setState(() {
      _range = picked;
      if (!_singleDay) _halfDay = null;
    });
    _countDays();
  }

  /// Asks the server how many days these dates are charged, the same count it uses on applying.
  Future<void> _countDays() async {
    final range = _range;
    if (range == null) return;
    final request = ++_previewRequest;
    setState(() {
      _counting = true;
      _countFailed = false;
    });
    try {
      final preview = await _scope.leaves.preview(
        leaveType: _type,
        start: range.start,
        end: range.end,
        halfDay: _halfDay,
      );
      if (mounted && request == _previewRequest) setState(() => _preview = preview);
    } on Exception {
      if (mounted && request == _previewRequest) {
        setState(() {
          _preview = null;
          _countFailed = true;
        });
      }
    } finally {
      if (mounted && request == _previewRequest) setState(() => _counting = false);
    }
  }

  Future<void> _submit() async {
    final l10n = context.l10n;
    final range = _range;
    if (!_formKey.currentState!.validate()) return;
    if (range == null) {
      setState(() => _error = l10n.required);
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await _scope.leaves.apply(
        employeeId: widget.myLeaves.employeeId,
        leaveType: _type,
        start: range.start,
        end: range.end,
        reason: _reason.text.trim(),
        halfDay: _singleDay ? _halfDay : null,
      );
      if (mounted) Navigator.pop(context, true);
    } on Exception catch (e) {
      if (mounted) setState(() => _error = describeError(l10n, e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final theme = Theme.of(context);
    final muted = theme.textTheme.bodySmall?.copyWith(color: theme.colorScheme.onSurfaceVariant);
    final range = _range;
    final preview = _preview;
    final balance = preview?.balance ?? _balance?[_type];
    return Scaffold(
      appBar: AppBar(title: Text(l10n.applyLeave)),
      body: Form(
        key: _formKey,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            DropdownButtonFormField<String>(
              initialValue: _type,
              isExpanded: true,
              decoration: InputDecoration(labelText: l10n.leaveType),
              items: [
                for (final type in leaveTypes) DropdownMenuItem(value: type, child: Text(leaveTypeLabel(l10n, type))),
              ],
              onChanged: _busy
                  ? null
                  : (value) {
                      setState(() => _type = value ?? _type);
                      _countDays();
                    },
            ),
            if (balance != null)
              Padding(
                padding: const EdgeInsets.only(top: 6, left: 4),
                child: Text(
                  l10n.leaveBalanceLeft(formatLeaveNumber(balance.remaining), formatLeaveNumber(balance.total)),
                  style: muted,
                ),
              ),
            const SizedBox(height: 8),
            ListTile(
              contentPadding: EdgeInsets.zero,
              leading: const Icon(Icons.date_range_outlined),
              title: Text(l10n.leaveDates),
              subtitle: Text(
                range == null
                    ? '--'
                    : _singleDay
                        ? formatDay(range.start)
                        : '${formatDay(range.start)}  -  ${formatDay(range.end)}',
              ),
              onTap: _busy ? null : _pickRange,
            ),
            if (_singleDay) ...[
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: Text(l10n.halfDay),
                value: _halfDay != null,
                onChanged: _busy
                    ? null
                    : (on) {
                        setState(() => _halfDay = on ? halfDays.first : null);
                        _countDays();
                      },
              ),
              if (_halfDay != null)
                SegmentedButton<String>(
                  segments: [
                    ButtonSegment(value: 'first', label: Text(l10n.halfDayFirst)),
                    ButtonSegment(value: 'second', label: Text(l10n.halfDaySecond)),
                  ],
                  selected: {_halfDay!},
                  onSelectionChanged: _busy
                      ? null
                      : (s) {
                          setState(() => _halfDay = s.first);
                          _countDays();
                        },
                ),
            ],
            if (range != null) ...[
              const SizedBox(height: 8),
              _DayCount(preview: preview, counting: _counting, failed: _countFailed, balance: balance),
            ],
            const SizedBox(height: 8),
            TextFormField(
              controller: _reason,
              enabled: !_busy,
              maxLength: 500,
              maxLines: 3,
              decoration: InputDecoration(labelText: l10n.reason, hintText: l10n.leaveReasonHint),
              validator: (value) => (value ?? '').trim().length < 5 ? l10n.requestReasonTooShort : null,
            ),
            if (_error != null) ...[
              const SizedBox(height: 8),
              Text(_error!, style: TextStyle(color: theme.colorScheme.error)),
            ],
            const SizedBox(height: 16),
            PrimaryButton(
              label: l10n.sendForApproval,
              onPressed: preview?.totalDays == 0 ? null : _submit,
              busy: _busy,
            ),
          ],
        ),
      ),
    );
  }
}

/// The days these dates are charged, and which weekly offs and holidays are left out.
class _DayCount extends StatelessWidget {
  const _DayCount({required this.preview, required this.counting, required this.failed, this.balance});

  final LeavePreview? preview;
  final bool counting;
  final bool failed;
  final LeaveBalance? balance;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final theme = Theme.of(context);
    final muted = theme.textTheme.bodySmall?.copyWith(color: theme.colorScheme.onSurfaceVariant);
    final p = preview;
    if (counting && p == null) {
      return Row(
        children: [
          const SizedBox.square(dimension: 16, child: CircularProgressIndicator(strokeWidth: 2)),
          const SizedBox(width: 8),
          Text(l10n.leaveCounting, style: muted),
        ],
      );
    }
    if (p == null) return failed ? Text(l10n.leaveCountFailed, style: muted) : const SizedBox.shrink();
    if (p.totalDays == 0) {
      return Text(l10n.leaveOnlyDaysOff, style: theme.textTheme.bodyMedium?.copyWith(color: AppTheme.absent));
    }
    final left = balance?.remaining;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    l10n.leaveCharged(formatLeaveNumber(p.totalDays)),
                    style: theme.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700),
                  ),
                ),
                if (counting) const SizedBox.square(dimension: 14, child: CircularProgressIndicator(strokeWidth: 2)),
              ],
            ),
            if (p.excludesNonWorkingDays) ...[
              if (p.weeklyOffs > 0) Text(l10n.leaveWeeklyOffsFree(p.weeklyOffs), style: muted),
              if (p.holidays.isNotEmpty) Text(l10n.leaveHolidaysFree(p.holidays.map((h) => h.name).join(', ')), style: muted),
            ] else if (p.calendarDays > 0)
              Text(l10n.leaveAllDaysCount, style: muted),
            if (left != null && p.totalDays > left)
              Padding(
                padding: const EdgeInsets.only(top: 4),
                child: Text(
                  l10n.leaveOverBalance(formatLeaveNumber(left)),
                  style: theme.textTheme.bodySmall?.copyWith(color: AppTheme.late),
                ),
              ),
          ],
        ),
      ),
    );
  }
}
