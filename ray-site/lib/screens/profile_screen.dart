import 'package:flutter/material.dart';

import '../app_scope.dart';
import '../l10n/l10n.dart';
import '../models/role.dart';
import '../services/account_service.dart' show WrongPasswordException;
import '../services/error_log.dart';
import '../services/settings.dart';
import '../utils/errors.dart';
import '../widgets/attendance_widgets.dart';
import '../widgets/legal_links.dart';
import 'delete_account_screen.dart';
import 'more_screen.dart' show tierLabel;

/// Role names as people know them; any other role keeps the name it was given in RayERP.
String roleLabel(AppLocalizations l10n, String role) => switch (role.trim().toLowerCase()) {
      'root' => l10n.roleRoot,
      'admin' || 'administrator' => l10n.roleAdmin,
      'manager' => l10n.roleManager,
      'employee' => l10n.roleEmployee,
      'pending' => l10n.rolePending,
      _ => role,
    };

class ProfileScreen extends StatefulWidget {
  const ProfileScreen({super.key});

  @override
  State<ProfileScreen> createState() => _ProfileScreenState();
}

class _ProfileScreenState extends State<ProfileScreen> {
  static const _languageNames = {'en': 'English', 'hi': 'हिन्दी', 'gu': 'ગુજરાતી'};
  static const _minPasswordLength = 8;

  late final AppScope _scope = AppScope.of(context);
  final _passwordForm = GlobalKey<FormState>();
  final _current = TextEditingController();
  final _next = TextEditingController();
  final _confirm = TextEditingController();
  String? _employeeCode;
  bool _savingPassword = false;
  String? _passwordError;

  @override
  void initState() {
    super.initState();
    _loadEmployeeCode();
  }

  @override
  void dispose() {
    _current.dispose();
    _next.dispose();
    _confirm.dispose();
    super.dispose();
  }

  Future<void> _loadEmployeeCode() async {
    try {
      final role = await _scope.team.myRole();
      if (mounted) setState(() => _role = role);
      final mine = await _scope.leaves.mine();
      if (mounted) setState(() => _employeeCode = mine.employeeCode);
    } on Exception {
      // Accounts without an Employee record (e.g. Root) have no employee ID or tier to show.
    }
  }

  MyRole? _role;

  /// Reminders need notification permission; ask when one is switched on.
  Future<void> _setReminder({bool? checkout, bool? checkin}) async {
    final l10n = context.l10n;
    final asking = checkout == true || checkin == true;
    if (asking) {
      final allowed = await _scope.reminders.requestPermission();
      if (!allowed) AppScope.showMessage(l10n.notificationsDenied);
    }
    await _scope.settings.update(checkout: checkout, checkin: checkin, askedForNotifications: asking ? true : null);
  }

  Future<void> _pickCheckinTime() async {
    final picked = await showTimePicker(context: context, initialTime: _scope.settings.checkinTime);
    if (picked != null) await _scope.settings.update(checkinAt: picked);
  }

  Future<void> _changePassword() async {
    final l10n = context.l10n;
    if (!_passwordForm.currentState!.validate()) return;
    setState(() {
      _savingPassword = true;
      _passwordError = null;
    });
    try {
      await _scope.account.changePassword(current: _current.text, next: _next.text);
      _current.clear();
      _next.clear();
      _confirm.clear();
      AppScope.showMessage(l10n.passwordChanged);
    } on WrongPasswordException {
      if (mounted) setState(() => _passwordError = l10n.currentPasswordWrong);
    } on Exception catch (e) {
      if (mounted) setState(() => _passwordError = describeError(l10n, e));
    } finally {
      if (mounted) setState(() => _savingPassword = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final theme = Theme.of(context);
    final user = _scope.session.user!;
    return Scaffold(
      appBar: AppBar(title: Text(l10n.profileAndSettings)),
      body: ListenableBuilder(
        listenable: _scope.settings,
        builder: (context, _) {
          final settings = _scope.settings;
          return ListView(
            padding: const EdgeInsets.all(16),
            children: [
              ListTile(
                contentPadding: EdgeInsets.zero,
                leading: CircleAvatar(radius: 24, child: Text(user.initials)),
                title: Text(user.name, style: theme.textTheme.titleMedium),
                subtitle: Text(user.email),
              ),
              if (user.role.isNotEmpty) _InfoRow(label: l10n.role, value: roleLabel(l10n, user.role)),
              if (_employeeCode != null && _employeeCode!.isNotEmpty)
                _InfoRow(label: l10n.employeeCode, value: _employeeCode!),
              if (_role != null && _role!.hasEmployee) _InfoRow(label: l10n.tierLabel, value: tierLabel(l10n, _role!.tier)),
              if (_role?.reportsTo != null) _InfoRow(label: l10n.reportsToLabel, value: _role!.reportsTo!),
              const Divider(height: 32),

              Text(l10n.language, style: theme.textTheme.titleMedium),
              RadioGroup<String>(
                groupValue: settings.languageCode,
                onChanged: (value) => settings.update(language: value),
                child: Column(
                  children: [
                    RadioListTile<String>(value: 'system', title: Text(l10n.languageSystem)),
                    for (final code in Settings.supportedLanguages)
                      RadioListTile<String>(value: code, title: Text(_languageNames[code]!)),
                  ],
                ),
              ),
              const Divider(height: 32),

              Text(l10n.reminders, style: theme.textTheme.titleMedium),
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: Text(l10n.checkoutReminder),
                subtitle: Text(l10n.checkoutReminderHint),
                value: settings.checkoutReminder,
                onChanged: (value) => _setReminder(checkout: value),
              ),
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: Text(l10n.checkinReminder),
                subtitle: Text(l10n.checkinReminderHint(settings.checkinTime.format(context))),
                value: settings.checkinReminder,
                onChanged: (value) => _setReminder(checkin: value),
              ),
              if (settings.checkinReminder)
                Align(
                  alignment: Alignment.centerRight,
                  child: TextButton.icon(
                    onPressed: _pickCheckinTime,
                    icon: const Icon(Icons.schedule),
                    label: Text(settings.checkinTime.format(context)),
                  ),
                ),
              const Divider(height: 32),

              ListTile(
                contentPadding: EdgeInsets.zero,
                leading: const Icon(Icons.bug_report_outlined),
                title: Text(l10n.shareErrorLog),
                subtitle: Text(l10n.shareErrorLogHint),
                onTap: () async {
                  try {
                    if (!await ErrorLog.share()) AppScope.showMessage(l10n.errorLogEmpty);
                  } on Object catch (e) {
                    AppScope.showMessage(describeError(l10n, e));
                  }
                },
              ),
              const Divider(height: 32),

              Text(l10n.changePassword, style: theme.textTheme.titleMedium),
              const SizedBox(height: 12),
              Form(
                key: _passwordForm,
                child: Column(
                  children: [
                    TextFormField(
                      controller: _current,
                      obscureText: true,
                      autofillHints: const [AutofillHints.password],
                      decoration: InputDecoration(labelText: l10n.currentPassword),
                      validator: (value) => (value ?? '').isEmpty ? l10n.required : null,
                    ),
                    const SizedBox(height: 12),
                    TextFormField(
                      controller: _next,
                      obscureText: true,
                      autofillHints: const [AutofillHints.newPassword],
                      decoration: InputDecoration(labelText: l10n.newPassword),
                      validator: (value) => (value ?? '').length < _minPasswordLength ? l10n.passwordTooShort : null,
                    ),
                    const SizedBox(height: 12),
                    TextFormField(
                      controller: _confirm,
                      obscureText: true,
                      decoration: InputDecoration(labelText: l10n.confirmPassword),
                      validator: (value) => value != _next.text ? l10n.passwordsDontMatch : null,
                    ),
                  ],
                ),
              ),
              if (_passwordError != null) ...[
                const SizedBox(height: 8),
                Text(_passwordError!, style: TextStyle(color: theme.colorScheme.error)),
              ],
              const SizedBox(height: 16),
              PrimaryButton(label: l10n.updatePassword, onPressed: _changePassword, busy: _savingPassword),
              const Divider(height: 48),

              ListTile(
                contentPadding: EdgeInsets.zero,
                leading: Icon(Icons.delete_outline, color: theme.colorScheme.error),
                title: Text(l10n.deleteAccount, style: TextStyle(color: theme.colorScheme.error)),
                subtitle: Text(l10n.deleteAccountHint),
                trailing: const Icon(Icons.chevron_right),
                onTap: () => Navigator.of(context)
                    .push(MaterialPageRoute<void>(builder: (_) => const DeleteAccountScreen())),
              ),
              const SizedBox(height: 8),
              const LegalLinks(),
              const SizedBox(height: 24),
            ],
          );
        },
      ),
    );
  }
}

class _InfoRow extends StatelessWidget {
  const _InfoRow({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Row(
        children: [
          SizedBox(
            width: 120,
            child: Text(label, style: theme.textTheme.bodyMedium?.copyWith(color: theme.colorScheme.onSurfaceVariant)),
          ),
          Expanded(child: Text(value, style: theme.textTheme.bodyMedium)),
        ],
      ),
    );
  }
}
