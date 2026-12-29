import 'dart:async';

import 'package:firebase_auth/firebase_auth.dart' show PhoneAuthCredential;
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../app_scope.dart';
import '../config/api_config.dart';
import '../l10n/l10n.dart';
import '../services/api_client.dart';
import '../services/phone_auth.dart';
import '../utils/errors.dart';
import '../widgets/attendance_widgets.dart';
import '../widgets/legal_links.dart';
import '../widgets/ui.dart';
import 'join_screen.dart';

/// Phone + SMS sign-in is turned off; only email and password are offered. The phone code stays for
/// when it is turned back on.
const bool phoneLoginEnabled = false;

/// phone: enter the number; sms: enter the Firebase SMS code; email: enter the code the server emailed.
enum _Step { phone, sms, email }

class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  static final _indianMobile = RegExp(r'^[6-9]\d{9}$');
  static final _sixDigits = RegExp(r'^\d{6}$');
  static const _resendSeconds = 60;

  final _formKey = GlobalKey<FormState>();
  final _mobileKey = GlobalKey<FormFieldState<String>>();
  final _codeKey = GlobalKey<FormFieldState<String>>();
  final _email = TextEditingController();
  final _password = TextEditingController();
  final _mobile = TextEditingController();
  final _code = TextEditingController();
  final _phoneAuth = PhoneAuth();

  bool _usePassword = !phoneLoginEnabled;
  _Step _step = _Step.phone;

  /// An account joined on this phone and still waiting for approval; shows the waiting view.
  String? _pendingEmail;
  SmsCodeSent? _sent;
  int _cooldown = 0;
  Timer? _cooldownTimer;
  bool _busy = false;
  bool _obscure = true;
  String? _error;
  String? _notice;

  String get _phoneE164 => '+91${_mobile.text}';

  @override
  void initState() {
    super.initState();
    _loadPendingJoin();
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    // Signed out because the server moved this account's lock to another phone.
    final api = AppScope.of(context).api;
    if (api.signOutCode == 'DEVICE_LOCKED') _error = context.l10n.errDeviceLocked;
    api.signOutCode = null;
  }

  Future<void> _loadPendingJoin() async {
    final pending = await AppScope.of(context).join.pendingEmail();
    if (mounted) setState(() => _pendingEmail = pending);
  }

  Future<void> _openJoin() async {
    await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const JoinScreen()));
    if (mounted) await _loadPendingJoin();
  }

  Future<void> _forgetPendingJoin() async {
    await AppScope.of(context).join.clearPendingEmail();
    if (mounted) setState(() => _pendingEmail = null);
  }

  @override
  void dispose() {
    _cooldownTimer?.cancel();
    _email.dispose();
    _password.dispose();
    _mobile.dispose();
    _code.dispose();
    super.dispose();
  }

  Future<void> _run(Future<void> Function() action) async {
    final l10n = context.l10n;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await action();
    } on Exception catch (e) {
      if (mounted) {
        setState(() {
          _error = describeError(l10n, e);
          // The server has phone sign-in turned off: offer email and password instead.
          if (e is ApiException && e.code == 'PHONE_LOGIN_DISABLED') _usePassword = true;
        });
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  void _startCooldown() {
    _cooldownTimer?.cancel();
    setState(() => _cooldown = _resendSeconds);
    _cooldownTimer = Timer.periodic(const Duration(seconds: 1), (timer) {
      if (!mounted) return timer.cancel();
      setState(() => _cooldown--);
      if (_cooldown <= 0) timer.cancel();
    });
  }

  Future<void> _submitPassword() async {
    if (!_formKey.currentState!.validate()) return;
    final api = AppScope.of(context).api;
    await _run(() => api.login(_email.text.trim(), _password.text));
  }

  Future<void> _sendSms() async {
    if (!_mobileKey.currentState!.validate()) return;
    final l10n = context.l10n;
    await _run(() async {
      final sent = await _phoneAuth.sendCode(
        _phoneE164,
        resendToken: _sent?.resendToken,
        onAutoVerified: _signInWithCredential,
      );
      if (!mounted) return;
      setState(() {
        _sent = sent ?? _sent;
        _step = _Step.sms;
        _code.clear();
        _notice = l10n.smsCodeSentTo('+91 ${_mobile.text}');
      });
      _startCooldown();
    });
  }

  /// Android read the SMS by itself.
  void _signInWithCredential(PhoneAuthCredential credential) {
    final api = AppScope.of(context).api;
    _run(() async => api.loginWithPhone(await _phoneAuth.idToken(credential)));
  }

  Future<void> _sendEmailCode() async {
    if (!_mobileKey.currentState!.validate()) return;
    final l10n = context.l10n;
    final api = AppScope.of(context).api;
    await _run(() async {
      await api.requestEmailCode(_phoneE164);
      if (!mounted) return;
      setState(() {
        _step = _Step.email;
        _code.clear();
        _notice = l10n.emailCodeSent;
      });
      _startCooldown();
    });
  }

  Future<void> _submitPhone() async {
    if (_step == _Step.phone) return PhoneAuth.available ? _sendSms() : _sendEmailCode();
    if (!_codeKey.currentState!.validate()) return;
    final api = AppScope.of(context).api;
    final sent = _sent;
    await _run(() async {
      if (_step == _Step.email) {
        await api.loginWithEmailCode(_phoneE164, _code.text);
      } else if (sent != null) {
        await api.loginWithPhone(await _phoneAuth.idToken(_phoneAuth.codeCredential(sent, _code.text)));
      }
    });
  }

  void _switchMethod() => setState(() {
        _usePassword = !_usePassword;
        _error = null;
        _notice = null;
      });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final l10n = context.l10n;
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 420),
              child: Form(
                key: _formKey,
                child: AutofillGroup(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      const Center(child: RayLogo(height: 64)),
                      const SizedBox(height: 28),
                      Text(
                        l10n.appTitle,
                        textAlign: TextAlign.center,
                        style: theme.textTheme.headlineMedium?.copyWith(fontWeight: FontWeight.w800),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        l10n.loginSubtitle,
                        textAlign: TextAlign.center,
                        style: theme.textTheme.bodyMedium?.copyWith(color: theme.colorScheme.onSurfaceVariant),
                      ),
                      const SizedBox(height: 32),
                      if (_pendingEmail != null)
                        JoinWaitingView(email: _pendingEmail!, onUseAnotherAccount: _forgetPendingJoin)
                      else ...[
                        if (_usePassword) ..._passwordFields(l10n) else ..._phoneFields(l10n),
                        if (_notice != null) ...[
                          const SizedBox(height: 16),
                          Text(_notice!, style: TextStyle(color: theme.colorScheme.onSurfaceVariant)),
                        ],
                        if (_error != null) ...[
                          const SizedBox(height: 16),
                          Text(_error!, style: TextStyle(color: theme.colorScheme.error)),
                        ],
                        const SizedBox(height: 24),
                        if (_usePassword)
                          PrimaryButton(label: l10n.signIn, onPressed: _submitPassword, busy: _busy)
                        else ...[
                          PrimaryButton(
                            label: _step == _Step.phone ? l10n.sendCode : l10n.verifyAndSignIn,
                            onPressed: _submitPhone,
                            busy: _busy,
                          ),
                          const SizedBox(height: 8),
                          Wrap(
                            alignment: WrapAlignment.spaceBetween,
                            children: [
                              if (_step != _Step.phone)
                                TextButton(
                                  onPressed: _busy || _cooldown > 0
                                      ? null
                                      : (_step == _Step.sms ? _sendSms : _sendEmailCode),
                                  child: Text(_cooldown > 0 ? l10n.resendIn(_cooldown) : l10n.resendCode),
                                ),
                              if (PhoneAuth.available && _step != _Step.email)
                                TextButton(
                                  onPressed: _busy ? null : _sendEmailCode,
                                  child: Text(l10n.emailCodeInstead),
                                ),
                            ],
                          ),
                        ],
                        if (phoneLoginEnabled) ...[
                          const SizedBox(height: 8),
                          TextButton(
                            onPressed: _busy ? null : _switchMethod,
                            child: Text(_usePassword ? l10n.usePhoneLogin : l10n.usePasswordLogin),
                          ),
                        ],
                        const SizedBox(height: 16),
                        SizedBox(
                          height: 48,
                          child: OutlinedButton.icon(
                            onPressed: _busy ? null : _openJoin,
                            icon: const Icon(Icons.person_add_alt_1_outlined),
                            label: Text(l10n.joinButton),
                          ),
                        ),
                      ],
                      const SizedBox(height: 16),
                      const LegalLinks(),
                      if (!kReleaseMode) ...[
                        const SizedBox(height: 24),
                        Text(
                          'API: ${ApiConfig.baseUrl}',
                          textAlign: TextAlign.center,
                          style: theme.textTheme.bodySmall?.copyWith(color: theme.colorScheme.onSurfaceVariant),
                        ),
                      ],
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  List<Widget> _phoneFields(AppLocalizations l10n) => [
        TextFormField(
          key: _mobileKey,
          controller: _mobile,
          keyboardType: TextInputType.phone,
          autofillHints: const [AutofillHints.telephoneNumberNational],
          inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(10)],
          textInputAction: TextInputAction.done,
          onFieldSubmitted: (_) => _busy ? null : _submitPhone(),
          onChanged: (_) {
            // A new number needs a new code
            if (_step != _Step.phone) {
              setState(() {
                _step = _Step.phone;
                _sent = null;
                _notice = null;
              });
            }
          },
          decoration: InputDecoration(
            labelText: l10n.mobileNumber,
            prefixText: '+91 ',
            prefixIcon: const Icon(Icons.phone_outlined),
          ),
          validator: (value) => _indianMobile.hasMatch(value ?? '') ? null : l10n.enterMobile,
        ),
        if (_step != _Step.phone) ...[
          const SizedBox(height: 16),
          TextFormField(
            key: _codeKey,
            controller: _code,
            keyboardType: TextInputType.number,
            autofillHints: const [AutofillHints.oneTimeCode],
            inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(6)],
            textInputAction: TextInputAction.done,
            autofocus: true,
            onFieldSubmitted: (_) => _busy ? null : _submitPhone(),
            decoration: InputDecoration(
              labelText: _step == _Step.sms ? l10n.smsCode : l10n.emailCode,
              prefixIcon: Icon(_step == _Step.sms ? Icons.sms_outlined : Icons.mail_outline),
            ),
            validator: (value) => _sixDigits.hasMatch(value ?? '') ? null : l10n.enterOtp,
          ),
        ],
      ];

  List<Widget> _passwordFields(AppLocalizations l10n) => [
        TextFormField(
          controller: _email,
          keyboardType: TextInputType.emailAddress,
          autofillHints: const [AutofillHints.username, AutofillHints.email],
          textInputAction: TextInputAction.next,
          decoration: InputDecoration(labelText: l10n.email, prefixIcon: const Icon(Icons.mail_outline)),
          validator: (value) {
            final email = value?.trim() ?? '';
            if (email.isEmpty) return l10n.enterEmail;
            if (!email.contains('@')) return l10n.enterValidEmail;
            return null;
          },
        ),
        const SizedBox(height: 16),
        TextFormField(
          controller: _password,
          obscureText: _obscure,
          autofillHints: const [AutofillHints.password],
          textInputAction: TextInputAction.done,
          onFieldSubmitted: (_) => _busy ? null : _submitPassword(),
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
      ];
}
