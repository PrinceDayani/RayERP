import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import '../app_scope.dart';
import '../config/api_config.dart';
import '../l10n/l10n.dart';
import '../services/account_service.dart' show WrongPasswordException;
import '../utils/errors.dart';
import '../widgets/attendance_widgets.dart';
import '../widgets/legal_links.dart';

/// Asks for the signed-in account to be deleted, or shows and withdraws a request already sent.
/// Someone at the company carries it out; the account keeps working until then.
class DeleteAccountScreen extends StatefulWidget {
  const DeleteAccountScreen({super.key});

  @override
  State<DeleteAccountScreen> createState() => _DeleteAccountScreenState();
}

class _DeleteAccountScreenState extends State<DeleteAccountScreen> {
  late final AppScope _scope = AppScope.of(context);
  final _form = GlobalKey<FormState>();
  final _password = TextEditingController();
  bool _loading = true;
  bool _busy = false;
  DateTime? _requestedAt;
  Object? _loadError;
  String? _error;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  @override
  void dispose() {
    _password.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    if (!mounted) return;
    setState(() {
      _loading = true;
      _loadError = null;
    });
    try {
      final requestedAt = await _scope.account.deletionRequestedAt();
      if (mounted) setState(() => _requestedAt = requestedAt);
    } on Object catch (e) {
      if (mounted) setState(() => _loadError = e);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _submit(Future<DateTime?> Function() send, String done) async {
    final l10n = context.l10n;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final requestedAt = await send();
      _password.clear();
      if (mounted) setState(() => _requestedAt = requestedAt);
      AppScope.showMessage(done);
    } on WrongPasswordException {
      if (mounted) setState(() => _error = l10n.deleteAccountWrongPassword);
    } on Object catch (e) {
      if (mounted) setState(() => _error = describeError(l10n, e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  void _request() {
    if (!_form.currentState!.validate()) return;
    _submit(() => _scope.account.requestDeletion(password: _password.text), context.l10n.deleteAccountSent);
  }

  void _withdraw() => _submit(() async {
        await _scope.account.withdrawDeletion();
        return null;
      }, context.l10n.deleteAccountWithdrawn);

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return Scaffold(
      appBar: AppBar(title: Text(l10n.deleteAccount)),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _loadError != null
              ? Center(child: ErrorRetry(message: describeError(l10n, _loadError!), onRetry: _load))
              // Built whole, so the password field keeps its state when scrolled away on small phones
              : SingleChildScrollView(
                  padding: const EdgeInsets.all(16),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: _content(l10n)),
                ),
    );
  }

  List<Widget> _content(AppLocalizations l10n) {
    final theme = Theme.of(context);
    final requestedAt = _requestedAt;
    return [
      if (requestedAt != null)
        Text(
          l10n.deleteAccountPending(DateFormat.yMMMd().format(requestedAt.toLocal())),
          style: theme.textTheme.titleMedium,
        )
      else ...[
        Text(l10n.deleteAccountIntro),
        const SizedBox(height: 12),
        Text(l10n.deleteAccountErased),
      ],
      const SizedBox(height: 12),
      Text(l10n.deleteAccountKept),
      const SizedBox(height: 4),
      Align(
        alignment: AlignmentDirectional.centerStart,
        child: TextButton(
          onPressed: () => openWebPage(l10n, ApiConfig.accountDeletionUrl),
          child: Text(l10n.deleteAccountMore),
        ),
      ),
      const SizedBox(height: 12),
      if (requestedAt == null)
        Form(
          key: _form,
          child: TextFormField(
            controller: _password,
            obscureText: true,
            autofillHints: const [AutofillHints.password],
            decoration: InputDecoration(labelText: l10n.deleteAccountPassword),
            validator: (value) => (value ?? '').isEmpty ? l10n.enterPassword : null,
          ),
        ),
      if (_error != null) ...[
        const SizedBox(height: 8),
        Text(_error!, style: TextStyle(color: theme.colorScheme.error)),
      ],
      const SizedBox(height: 16),
      requestedAt == null
          ? PrimaryButton(label: l10n.deleteAccountSend, onPressed: _request, busy: _busy)
          : OutlinedButton(onPressed: _busy ? null : _withdraw, child: Text(l10n.deleteAccountWithdraw)),
    ];
  }
}
