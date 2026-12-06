import 'package:flutter/material.dart';

import '../app_scope.dart';
import '../l10n/l10n.dart';
import '../models/leave.dart';
import '../utils/errors.dart';
import '../widgets/attendance_widgets.dart';
import 'leave_screen.dart';

class ApplyLeaveScreen extends StatefulWidget {
  const ApplyLeaveScreen({super.key, required this.myLeaves});

  final MyLeaves myLeaves;

  @override
  State<ApplyLeaveScreen> createState() => _ApplyLeaveScreenState();
}

class _ApplyLeaveScreenState extends State<ApplyLeaveScreen> {
  static const _lookbackDays = 30;
  static const _lookaheadDays = 365;

  final _formKey = GlobalKey<FormState>();
  final _reason = TextEditingController();
  String _type = leaveTypes.first;
  DateTimeRange? _range;
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _reason.dispose();
    super.dispose();
  }

  Future<void> _pickRange() async {
    final today = DateUtils.dateOnly(DateTime.now());
    final picked = await showDateRangePicker(
      context: context,
      initialDateRange: _range,
      firstDate: today.subtract(const Duration(days: _lookbackDays)),
      lastDate: today.add(const Duration(days: _lookaheadDays)),
    );
    if (picked != null) setState(() => _range = picked);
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
      await AppScope.of(context).leaves.apply(
            employeeId: widget.myLeaves.employeeId,
            leaveType: _type,
            start: range.start,
            end: range.end,
            reason: _reason.text.trim(),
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
    final range = _range;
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
              onChanged: _busy ? null : (value) => setState(() => _type = value ?? _type),
            ),
            const SizedBox(height: 8),
            ListTile(
              contentPadding: EdgeInsets.zero,
              leading: const Icon(Icons.date_range_outlined),
              title: Text(l10n.leaveDates),
              subtitle: Text(
                range == null
                    ? '--'
                    : '${formatDay(range.start)}  -  ${formatDay(range.end)}   '
                        '(${l10n.leaveDays(range.duration.inDays + 1)})',
              ),
              onTap: _busy ? null : _pickRange,
            ),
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
            PrimaryButton(label: l10n.sendForApproval, onPressed: _submit, busy: _busy),
          ],
        ),
      ),
    );
  }
}
