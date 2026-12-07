import 'package:flutter/material.dart';

import '../app_scope.dart';
import '../l10n/l10n.dart';
import '../models/attendance_record.dart';
import '../models/team_reports.dart';
import '../utils/errors.dart';
import '../widgets/attendance_widgets.dart';

/// A reviewer marks today for someone in their team who can't mark it from their own phone
/// ([member]), or corrects a day already marked ([record]). Either way a reason is required and
/// the day goes to another reviewer for approval.
class TeamMarkScreen extends StatefulWidget {
  const TeamMarkScreen.mark({super.key, required CrewMember this.member}) : record = null;

  const TeamMarkScreen.correct({super.key, required AttendanceRecord this.record}) : member = null;

  final CrewMember? member;
  final AttendanceRecord? record;

  @override
  State<TeamMarkScreen> createState() => _TeamMarkScreenState();
}

class _TeamMarkScreenState extends State<TeamMarkScreen> {
  static const _statuses = ['present', 'late', 'half-day', 'absent'];

  late final AppScope _scope = AppScope.of(context);
  final _formKey = GlobalKey<FormState>();
  final _reason = TextEditingController();
  late final DateTime _day;
  late TimeOfDay _in;
  TimeOfDay? _out;
  late String _status;
  bool _busy = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    final record = widget.record;
    if (record != null) {
      _day = DateTime(record.day.year, record.day.month, record.day.day);
      _in = TimeOfDay.fromDateTime(record.checkIn);
      _out = record.checkOut == null ? null : TimeOfDay.fromDateTime(record.checkOut!);
      _status = _statuses.contains(record.status) ? record.status : 'present';
    } else {
      final now = TimeOfDay.now();
      _day = DateUtils.dateOnly(DateTime.now());
      _in = now.hour < 9 ? now : const TimeOfDay(hour: 9, minute: 0);
      _status = 'present';
    }
  }

  @override
  void dispose() {
    _reason.dispose();
    super.dispose();
  }

  String get _name {
    final name = widget.record?.employeeName ?? widget.member?.name ?? '';
    return name.isEmpty ? context.l10n.employeeFallback : name;
  }

  String _clock(TimeOfDay time) => MaterialLocalizations.of(context).formatTimeOfDay(time);

  DateTime _at(TimeOfDay time) => DateTime(_day.year, _day.month, _day.day, time.hour, time.minute);

  Future<void> _pickTime({required bool checkIn}) async {
    final picked = await showTimePicker(
      context: context,
      initialTime: checkIn ? _in : (_out ?? const TimeOfDay(hour: 18, minute: 0)),
    );
    if (picked == null) return;
    setState(() => checkIn ? _in = picked : _out = picked);
  }

  Future<void> _submit() async {
    final l10n = context.l10n;
    if (!_formKey.currentState!.validate()) return;
    final out = _out;
    if (out != null && !_at(out).isAfter(_at(_in))) {
      setState(() => _error = l10n.checkOutAfterCheckIn);
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final record = widget.record;
      if (record != null) {
        await _scope.team.correct(
          record.id,
          checkIn: _at(_in),
          checkOut: out == null ? null : _at(out),
          status: _status,
          reason: _reason.text.trim(),
        );
      } else {
        await _scope.team.markFor(
          employeeId: widget.member!.id,
          day: _day,
          checkIn: _at(_in),
          checkOut: out == null ? null : _at(out),
          status: _status,
          reason: _reason.text.trim(),
        );
      }
      _scope.attendance.revision.value++;
      AppScope.showMessage(l10n.teamMarkSent);
      if (mounted) Navigator.pop(context, true);
    } on Exception catch (e) {
      if (mounted) setState(() => _error = describeError(l10n, e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final l10n = context.l10n;
    final out = _out;
    final correcting = widget.record != null;
    return Scaffold(
      appBar: AppBar(title: Text(correcting ? l10n.correctAttendanceFor(_name) : l10n.markAttendanceFor(_name))),
      body: Form(
        key: _formKey,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            Text(l10n.teamMarkIntro, style: theme.textTheme.bodyMedium?.copyWith(color: theme.colorScheme.onSurfaceVariant)),
            const SizedBox(height: 16),
            Card(
              child: Column(
                children: [
                  ListTile(
                    leading: const Icon(Icons.event_outlined),
                    title: Text(l10n.date),
                    subtitle: Text(formatDay(_day)),
                  ),
                  const Divider(height: 1),
                  ListTile(
                    leading: const Icon(Icons.login),
                    title: Text(l10n.checkInTime),
                    subtitle: Text(_clock(_in)),
                    onTap: _busy ? null : () => _pickTime(checkIn: true),
                  ),
                  const Divider(height: 1),
                  SwitchListTile(
                    secondary: const Icon(Icons.logout),
                    title: Text(l10n.checkOutTime),
                    subtitle: Text(out == null ? l10n.notIncluded : _clock(out)),
                    value: out != null,
                    onChanged: _busy
                        ? null
                        : (include) => setState(() => _out = include ? const TimeOfDay(hour: 18, minute: 0) : null),
                  ),
                  if (out != null)
                    Align(
                      alignment: Alignment.centerRight,
                      child: TextButton(
                        onPressed: _busy ? null : () => _pickTime(checkIn: false),
                        child: Text(l10n.changeCheckOutTime),
                      ),
                    ),
                ],
              ),
            ),
            const SizedBox(height: 16),
            DropdownButtonFormField<String>(
              initialValue: _status,
              decoration: InputDecoration(labelText: l10n.status),
              items: [
                for (final status in _statuses) DropdownMenuItem(value: status, child: Text(statusLabel(l10n, status))),
              ],
              onChanged: _busy ? null : (value) => setState(() => _status = value ?? _status),
            ),
            const SizedBox(height: 16),
            TextFormField(
              controller: _reason,
              maxLength: 500,
              maxLines: 3,
              enabled: !_busy,
              decoration: InputDecoration(
                labelText: l10n.reason,
                hintText: correcting ? l10n.teamCorrectReasonHint : l10n.teamMarkReasonHint,
              ),
              validator: (value) => (value ?? '').trim().length < 5 ? l10n.requestReasonTooShort : null,
            ),
            if (_error != null) ...[
              const SizedBox(height: 8),
              Text(_error!, style: TextStyle(color: theme.colorScheme.error)),
            ],
            const SizedBox(height: 16),
            PrimaryButton(label: l10n.sendForApproval, onPressed: _submit, busy: _busy),
          ],
        ),
      ),
    );
  }
}
