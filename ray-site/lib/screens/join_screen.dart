import 'dart:async';

import 'package:flutter/material.dart';

import '../app_scope.dart';
import '../config/theme.dart';
import '../l10n/l10n.dart';
import '../services/api_client.dart';
import '../services/join_service.dart';
import '../utils/errors.dart';
import '../widgets/attendance_widgets.dart' show PrimaryButton;
import '../widgets/ui.dart';

/// joinLogin: the shared HR joining login; who: pick yourself; setLogin: your own email and password;
/// waiting: until your team leader approves.
enum _Step { joinLogin, who, setLogin, waiting }

/// First time on Ray Site. The join token lives only in this screen's memory and expires after
/// 30 minutes, which sends the person back to the joining login.
class JoinScreen extends StatefulWidget {
  const JoinScreen({super.key});

  @override
  State<JoinScreen> createState() => _JoinScreenState();
}

class _JoinScreenState extends State<JoinScreen> {
  static const _minQuery = 3;

  late final AppScope _scope = AppScope.of(context);
  final _loginForm = GlobalKey<FormState>();
  final _claimForm = GlobalKey<FormState>();
  final _joinEmail = TextEditingController();
  final _joinPassword = TextEditingController();
  final _search = TextEditingController();
  final _email = TextEditingController();
  final _password = TextEditingController();
  final _confirm = TextEditingController();

  _Step _step = _Step.joinLogin;
  String? _joinToken;
  JoinPerson? _person;

  /// Null until a search of at least [_minQuery] letters has answered.
  List<JoinPerson>? _people;
  bool _searching = false;
  int _searchRequest = 0;
  Timer? _debounce;
  String? _approverName;
  bool _busy = false;
  bool _obscure = true;
  String? _error;
  String? _notice;

  @override
  void dispose() {
    _debounce?.cancel();
    _joinEmail.dispose();
    _joinPassword.dispose();
    _search.dispose();
    _email.dispose();
    _password.dispose();
    _confirm.dispose();
    super.dispose();
  }

  _Step? get _previous => switch (_step) {
        _Step.who => _Step.joinLogin,
        _Step.setLogin => _Step.who,
        _ => null,
      };

  void _goTo(_Step step) => setState(() {
        _step = step;
        _error = null;
        _notice = null;
      });

  /// The join token ran out (or was refused): start again from the joining login.
  void _restart() {
    _debounce?.cancel();
    _searchRequest++;
    _search.clear();
    setState(() {
      _step = _Step.joinLogin;
      _joinToken = null;
      _person = null;
      _people = null;
      _searching = false;
      _error = null;
      _notice = context.l10n.joinSessionEnded;
    });
  }

  Future<void> _run(Future<void> Function() action) async {
    final l10n = context.l10n;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await action();
    } on ApiException catch (e) {
      if (!mounted) return;
      if (e.statusCode == 401 && _step != _Step.joinLogin) {
        _restart();
      } else {
        setState(() => _error = describeError(l10n, e));
      }
    } on Exception catch (e) {
      if (mounted) setState(() => _error = describeError(l10n, e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _startJoining() async {
    if (!_loginForm.currentState!.validate()) return;
    await _run(() async {
      final token = await _scope.join.start(_joinEmail.text.trim(), _joinPassword.text);
      if (!mounted) return;
      _joinToken = token;
      _goTo(_Step.who);
    });
  }

  /// No names until [_minQuery] letters; then one search 300 ms after typing stops.
  void _onSearchChanged(String value) {
    _debounce?.cancel();
    final query = value.trim();
    if (query.length < _minQuery) {
      _searchRequest++;
      setState(() {
        _people = null;
        _searching = false;
        _error = null;
      });
      return;
    }
    _debounce = Timer(const Duration(milliseconds: 300), () => _searchPeople(query));
  }

  Future<void> _searchPeople(String query) async {
    final token = _joinToken;
    if (token == null) return;
    final l10n = context.l10n;
    final request = ++_searchRequest;
    setState(() {
      _searching = true;
      _error = null;
    });
    try {
      final people = await _scope.join.people(token, query);
      if (mounted && request == _searchRequest) setState(() => _people = people);
    } on ApiException catch (e) {
      if (!mounted || request != _searchRequest) return;
      if (e.statusCode == 401) {
        _restart();
      } else {
        setState(() => _error = describeError(l10n, e));
      }
    } on Exception catch (e) {
      if (mounted && request == _searchRequest) setState(() => _error = describeError(l10n, e));
    } finally {
      if (mounted && request == _searchRequest) setState(() => _searching = false);
    }
  }

  Future<void> _pick(JoinPerson person) async {
    final l10n = context.l10n;
    final yes = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(l10n.joinIsThisYou),
        content: _PersonSummary(person: person),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: Text(l10n.cancel)),
          FilledButton(onPressed: () => Navigator.pop(context, true), child: Text(l10n.joinYesThisIsMe)),
        ],
      ),
    );
    if (yes != true || !mounted) return;
    _person = person;
    _goTo(_Step.setLogin);
  }

  Future<void> _claim() async {
    if (!_claimForm.currentState!.validate()) return;
    final token = _joinToken;
    final person = _person;
    if (token == null || person == null) return;
    final email = _email.text.trim();
    await _run(() async {
      final approver = await _scope.join.claim(
        token,
        employeeId: person.employeeId,
        email: email,
        password: _password.text,
      );
      await _scope.join.savePendingEmail(email);
      if (!mounted) return;
      _joinToken = null;
      _approverName = approver;
      _goTo(_Step.waiting);
    });
  }

  Future<void> _useAnotherAccount() async {
    final navigator = Navigator.of(context);
    await _scope.join.clearPendingEmail();
    navigator.pop();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final previous = _previous;
    return PopScope(
      canPop: previous == null && !_busy,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop && previous != null && !_busy) _goTo(previous);
      },
      child: Scaffold(
        appBar: AppBar(title: Text(l10n.joinTitle)),
        body: SafeArea(
          child: Center(
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(24),
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 420),
                child: switch (_step) {
                  _Step.joinLogin => _joinLoginStep(l10n),
                  _Step.who => _whoStep(l10n),
                  _Step.setLogin => _setLoginStep(l10n),
                  _Step.waiting => JoinWaitingView(
                      email: _email.text.trim(),
                      password: _password.text,
                      approverName: _approverName,
                      onUseAnotherAccount: _useAnotherAccount,
                    ),
                },
              ),
            ),
          ),
        ),
      ),
    );
  }

  List<Widget> _messages() {
    final theme = Theme.of(context);
    return [
      if (_notice != null) ...[
        const SizedBox(height: 16),
        Text(_notice!, style: TextStyle(color: theme.colorScheme.onSurfaceVariant)),
      ],
      if (_error != null) ...[
        const SizedBox(height: 16),
        Text(_error!, style: TextStyle(color: theme.colorScheme.error)),
      ],
    ];
  }

  Widget _heading(String title, String intro) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.only(bottom: 24),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(title, style: theme.textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w800)),
          const SizedBox(height: 4),
          Text(intro, style: theme.textTheme.bodyMedium?.copyWith(color: theme.colorScheme.onSurfaceVariant)),
        ],
      ),
    );
  }

  Widget _passwordToggle(AppLocalizations l10n) => IconButton(
        tooltip: _obscure ? l10n.showPassword : l10n.hidePassword,
        icon: Icon(_obscure ? Icons.visibility_outlined : Icons.visibility_off_outlined),
        onPressed: () => setState(() => _obscure = !_obscure),
      );

  String? _validateEmail(AppLocalizations l10n, String? value) {
    final email = value?.trim() ?? '';
    if (email.isEmpty) return l10n.enterEmail;
    if (!email.contains('@')) return l10n.enterValidEmail;
    return null;
  }

  Widget _joinLoginStep(AppLocalizations l10n) => Form(
        key: _loginForm,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const Center(child: RayLogo(height: 56)),
            const SizedBox(height: 24),
            _heading(l10n.joinTitle, l10n.joinLoginIntro),
            TextFormField(
              controller: _joinEmail,
              keyboardType: TextInputType.emailAddress,
              textInputAction: TextInputAction.next,
              decoration: InputDecoration(labelText: l10n.joinEmail, prefixIcon: const Icon(Icons.mail_outline)),
              validator: (value) => _validateEmail(l10n, value),
            ),
            const SizedBox(height: 16),
            TextFormField(
              controller: _joinPassword,
              obscureText: _obscure,
              textInputAction: TextInputAction.done,
              onFieldSubmitted: (_) => _busy ? null : _startJoining(),
              decoration: InputDecoration(
                labelText: l10n.joinPassword,
                prefixIcon: const Icon(Icons.lock_outline),
                suffixIcon: _passwordToggle(l10n),
              ),
              validator: (value) => (value ?? '').isEmpty ? l10n.enterPassword : null,
            ),
            ..._messages(),
            const SizedBox(height: 24),
            PrimaryButton(label: l10n.joinContinue, onPressed: _startJoining, busy: _busy),
          ],
        ),
      );

  Widget _whoStep(AppLocalizations l10n) {
    final theme = Theme.of(context);
    final muted = theme.textTheme.bodyMedium?.copyWith(color: theme.colorScheme.onSurfaceVariant);
    final people = _people;
    final typedEnough = _search.text.trim().length >= _minQuery;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _heading(l10n.joinWhoTitle, l10n.joinWhoIntro),
        TextField(
          controller: _search,
          autofocus: true,
          textCapitalization: TextCapitalization.words,
          textInputAction: TextInputAction.search,
          onChanged: _onSearchChanged,
          decoration: InputDecoration(
            labelText: l10n.joinSearchLabel,
            prefixIcon: const Icon(Icons.search),
            suffixIcon: _searching
                ? const Padding(
                    padding: EdgeInsets.all(14),
                    child: SizedBox.square(dimension: 20, child: CircularProgressIndicator(strokeWidth: 2)),
                  )
                : null,
          ),
        ),
        const SizedBox(height: 16),
        if (!typedEnough)
          Text(l10n.joinSearchMin, style: muted)
        else if (people != null && people.isEmpty && !_searching)
          Text(l10n.joinNoMatch, style: muted)
        else if (people != null)
          for (final person in people)
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: Card(
                child: InkWell(
                  borderRadius: BorderRadius.circular(16),
                  onTap: _busy ? null : () => _pick(person),
                  child: Padding(padding: const EdgeInsets.all(16), child: _PersonSummary(person: person)),
                ),
              ),
            ),
        ..._messages(),
      ],
    );
  }

  Widget _setLoginStep(AppLocalizations l10n) {
    final person = _person!;
    return Form(
      key: _claimForm,
      child: AutofillGroup(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            _heading(l10n.joinSetLoginTitle, l10n.joinSetLoginIntro),
            Card(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(16, 16, 8, 8),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    _PersonSummary(person: person),
                    Align(
                      alignment: Alignment.centerRight,
                      child: TextButton(
                        onPressed: _busy ? null : () => _goTo(_Step.who),
                        child: Text(l10n.joinNotYou),
                      ),
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 16),
            TextFormField(
              controller: _email,
              keyboardType: TextInputType.emailAddress,
              autofillHints: const [AutofillHints.newUsername, AutofillHints.email],
              textInputAction: TextInputAction.next,
              decoration: InputDecoration(labelText: l10n.joinYourEmail, prefixIcon: const Icon(Icons.mail_outline)),
              validator: (value) => _validateEmail(l10n, value),
            ),
            const SizedBox(height: 16),
            TextFormField(
              controller: _password,
              obscureText: _obscure,
              autofillHints: const [AutofillHints.newPassword],
              textInputAction: TextInputAction.next,
              decoration: InputDecoration(
                labelText: l10n.newPassword,
                prefixIcon: const Icon(Icons.lock_outline),
                suffixIcon: _passwordToggle(l10n),
              ),
              validator: (value) => switch ((value ?? '').length) {
                < 8 => l10n.passwordTooShort,
                > 128 => l10n.errPasswordLength,
                _ => null,
              },
            ),
            const SizedBox(height: 16),
            TextFormField(
              controller: _confirm,
              obscureText: _obscure,
              textInputAction: TextInputAction.done,
              onFieldSubmitted: (_) => _busy ? null : _claim(),
              decoration: InputDecoration(labelText: l10n.confirmPassword, prefixIcon: const Icon(Icons.lock_outline)),
              validator: (value) => value != _password.text ? l10n.passwordsDontMatch : null,
            ),
            ..._messages(),
            const SizedBox(height: 24),
            PrimaryButton(label: l10n.joinSubmit, onPressed: _claim, busy: _busy),
          ],
        ),
      ),
    );
  }
}

/// Name, designation, the last digits of the phone HR has for them, and their reporting authority.
class _PersonSummary extends StatelessWidget {
  const _PersonSummary({required this.person});

  final JoinPerson person;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final theme = Theme.of(context);
    final muted = theme.textTheme.bodySmall?.copyWith(color: theme.colorScheme.onSurfaceVariant);
    final initials = person.name.split(' ').where((p) => p.isNotEmpty).take(2).map((p) => p[0]).join().toUpperCase();
    final phone = person.phoneLast4;
    return Row(
      children: [
        CircleAvatar(child: Text(initials)),
        const SizedBox(width: 12),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(person.name, style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700)),
              if (person.designation.isNotEmpty) Text(person.designation, style: theme.textTheme.bodyMedium),
              Text(phone == null ? l10n.joinNoPhone : l10n.joinPhoneEnding(phone), style: muted),
              if (person.reportsTo != null) Text(l10n.joinReportsTo(person.reportsTo!), style: muted),
            ],
          ),
        ),
      ],
    );
  }
}

/// Waiting for the team leader to confirm the new account. Also shown by the login screen while
/// this phone has one waiting, with the email filled in. "Check now" signs in once approved.
class JoinWaitingView extends StatefulWidget {
  const JoinWaitingView({
    super.key,
    required this.email,
    this.password,
    this.approverName,
    required this.onUseAnotherAccount,
  });

  final String email;

  /// Known right after joining; otherwise the person types it (it is never stored).
  final String? password;
  final String? approverName;
  final VoidCallback onUseAnotherAccount;

  @override
  State<JoinWaitingView> createState() => _JoinWaitingViewState();
}

class _JoinWaitingViewState extends State<JoinWaitingView> {
  final _formKey = GlobalKey<FormState>();
  final _password = TextEditingController();
  bool _busy = false;
  bool _obscure = true;
  String? _error;
  String? _notice;

  @override
  void dispose() {
    _password.dispose();
    super.dispose();
  }

  Future<void> _checkNow() async {
    final known = widget.password;
    if (known == null && !_formKey.currentState!.validate()) return;
    final l10n = context.l10n;
    final scope = AppScope.of(context);
    final navigator = Navigator.of(context);
    setState(() {
      _busy = true;
      _error = null;
      _notice = null;
    });
    try {
      await scope.api.login(widget.email, known ?? _password.text);
      await scope.join.clearPendingEmail();
      // Signed in: leave the joining screen if this view is on it.
      navigator.popUntil((route) => route.isFirst);
    } on ApiException catch (e) {
      if (!mounted) return;
      final waiting = e.code == 'ACCOUNT_PENDING_APPROVAL';
      setState(() {
        _notice = waiting ? l10n.joinStillWaiting : null;
        _error = waiting ? null : (e.statusCode == 401 ? l10n.joinNotApproved : describeError(l10n, e));
      });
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
    final approver = widget.approverName;
    return Form(
      key: _formKey,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          const Icon(Icons.hourglass_top_rounded, size: 48, color: AppTheme.brand),
          const SizedBox(height: 12),
          Text(
            l10n.joinWaitingTitle,
            textAlign: TextAlign.center,
            style: theme.textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800),
          ),
          const SizedBox(height: 8),
          Text(
            approver == null ? l10n.joinWaitingBodyNoName : l10n.joinWaitingBody(approver),
            textAlign: TextAlign.center,
            style: theme.textTheme.bodyMedium?.copyWith(color: theme.colorScheme.onSurfaceVariant),
          ),
          const SizedBox(height: 24),
          TextFormField(
            initialValue: widget.email,
            readOnly: true,
            decoration: InputDecoration(labelText: l10n.email, prefixIcon: const Icon(Icons.mail_outline)),
          ),
          if (widget.password == null) ...[
            const SizedBox(height: 16),
            TextFormField(
              controller: _password,
              obscureText: _obscure,
              autofillHints: const [AutofillHints.password],
              textInputAction: TextInputAction.done,
              onFieldSubmitted: (_) => _busy ? null : _checkNow(),
              decoration: InputDecoration(
                labelText: l10n.password,
                prefixIcon: const Icon(Icons.lock_outline),
                suffixIcon: IconButton(
                  tooltip: _obscure ? l10n.showPassword : l10n.hidePassword,
                  icon: Icon(_obscure ? Icons.visibility_outlined : Icons.visibility_off_outlined),
                  onPressed: () => setState(() => _obscure = !_obscure),
                ),
              ),
              validator: (value) => (value ?? '').isEmpty ? l10n.enterPassword : null,
            ),
          ],
          if (_notice != null) ...[
            const SizedBox(height: 16),
            Text(_notice!, style: TextStyle(color: theme.colorScheme.onSurfaceVariant)),
          ],
          if (_error != null) ...[
            const SizedBox(height: 16),
            Text(_error!, style: TextStyle(color: theme.colorScheme.error)),
          ],
          const SizedBox(height: 24),
          PrimaryButton(label: l10n.joinCheckNow, icon: Icons.refresh, onPressed: _checkNow, busy: _busy),
          const SizedBox(height: 8),
          TextButton(onPressed: _busy ? null : widget.onUseAnotherAccount, child: Text(l10n.joinUseAnotherAccount)),
        ],
      ),
    );
  }
}
