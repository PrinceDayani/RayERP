import 'package:flutter/material.dart';

import '../app_scope.dart';
import '../l10n/l10n.dart';
import '../utils/errors.dart';
import '../widgets/attendance_widgets.dart';

/// Attendance for a day the employee could not mark from the app. Always goes to manager approval.
class RequestScreen extends StatefulWidget {
  const RequestScreen({super.key, this.day, this.checkIn, this.checkOut, this.notes, this.projectId});

  /// Prefill from a check-in the server did not accept (see the Today screen).
  final DateTime? day;
  final DateTime? checkIn;
  final DateTime? checkOut;
  final String? notes;
  final String? projectId;

  @override
  State<RequestScreen> createState() => _RequestScreenState();
}

class _RequestScreenState extends State<RequestScreen> {
  static const _lookbackDays = 60;
  static const _statuses = ['present', 'late', 'half-day'];

  final _formKey = GlobalKey<FormState>();
  final _notes = TextEditingController();
  DateTime _day = DateUtils.dateOnly(DateTime.now()).subtract(const Duration(days: 1));
  TimeOfDay _in = const TimeOfDay(hour: 9, minute: 0);
  TimeOfDay? _out = const TimeOfDay(hour: 18, minute: 0);
  String _status = 'present';
  bool _busy = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    final day = widget.day;
    final checkIn = widget.checkIn;
    final checkOut = widget.checkOut;
    if (day != null) _day = DateUtils.dateOnly(day);
    if (checkIn != null) _in = TimeOfDay.fromDateTime(checkIn);
    if (checkIn != null || checkOut != null) _out = checkOut == null ? null : TimeOfDay.fromDateTime(checkOut);
    if (widget.notes != null) _notes.text = widget.notes!;
  }

  @override
  void dispose() {
    _notes.dispose();
    super.dispose();
  }

  DateTime _at(TimeOfDay time) => DateTime(_day.year, _day.month, _day.day, time.hour, time.minute);

  Future<void> _pickDay() async {
    final today = DateUtils.dateOnly(DateTime.now());
    final picked = await showDatePicker(
      context: context,
      initialDate: _day,
      firstDate: today.subtract(const Duration(days: _lookbackDays)),
      lastDate: today,
    );
    if (picked != null) setState(() => _day = picked);
  }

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
      await AppScope.of(context).attendance.request(
            day: _day,
            checkIn: _at(_in),
            checkOut: out == null ? null : _at(out),
            status: _status,
            notes: _notes.text.trim(),
            projectId: widget.projectId,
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
    final theme = Theme.of(context);
    final l10n = context.l10n;
    final out = _out;
    return Scaffold(
      appBar: AppBar(title: Text(l10n.requestTitle)),
      body: Form(
        key: _formKey,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            Text(
              l10n.requestIntro,
              style: theme.textTheme.bodyMedium?.copyWith(color: theme.colorScheme.onSurfaceVariant),
            ),
            const SizedBox(height: 16),
            Card(
              child: Column(
                children: [
                  ListTile(
                    leading: const Icon(Icons.event_outlined),
                    title: Text(l10n.date),
                    subtitle: Text(formatDay(_day)),
                    onTap: _busy ? null : _pickDay,
                  ),
                  const Divider(height: 1),
                  ListTile(
                    leading: const Icon(Icons.login),
                    title: Text(l10n.checkInTime),
                    subtitle: Text(_in.format(context)),
                    onTap: _busy ? null : () => _pickTime(checkIn: true),
                  ),
                  const Divider(height: 1),
                  SwitchListTile(
                    secondary: const Icon(Icons.logout),
                    title: Text(l10n.checkOutTime),
                    subtitle: Text(out == null ? l10n.notIncluded : out.format(context)),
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
              controller: _notes,
              maxLength: 500,
              maxLines: 3,
              enabled: !_busy,
              decoration: InputDecoration(labelText: l10n.reason, hintText: l10n.requestReasonHint),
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
