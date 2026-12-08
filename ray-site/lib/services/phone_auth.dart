import 'dart:async';

import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_core/firebase_core.dart';

/// Firebase project values, passed at build time: --dart-define-from-file=firebase_options.json
const firebaseOptions = FirebaseOptions(
  apiKey: String.fromEnvironment('FIREBASE_API_KEY'),
  appId: String.fromEnvironment('FIREBASE_APP_ID'),
  messagingSenderId: String.fromEnvironment('FIREBASE_MESSAGING_SENDER_ID'),
  projectId: String.fromEnvironment('FIREBASE_PROJECT_ID'),
);

Future<void>? _firebaseReady;

/// The one Firebase app, shared by SMS sign-in and push; set up on first use.
Future<void> ensureFirebase() => _firebaseReady ??= (Firebase.apps.isEmpty
        ? Firebase.initializeApp(options: firebaseOptions).then((_) {})
        : Future<void>.value())
    .catchError((Object error, StackTrace stack) {
  // A failed start (e.g. no Play services) may be tried again later.
  _firebaseReady = null;
  Error.throwWithStackTrace(error, stack);
});

/// The SMS went out; [resendToken] lets "Resend code" skip a second device check.
class SmsCodeSent {
  const SmsCodeSent(this.verificationId, this.resendToken);

  final String verificationId;
  final int? resendToken;
}

/// Firebase Phone Auth proves the user owns the number. The RayERP session comes from
/// POST /auth/login/phone with the Firebase ID token; the Firebase session is dropped right away.
class PhoneAuth {
  /// SMS sign-in is on only when the build was given the Firebase values; otherwise the code goes by email.
  static bool get available => firebaseOptions.apiKey.isNotEmpty && firebaseOptions.projectId.isNotEmpty;

  Future<FirebaseAuth> _auth() async {
    await ensureFirebase();
    return FirebaseAuth.instance;
  }

  /// Sends the SMS code to an E.164 number. Android may read the SMS by itself; [onAutoVerified]
  /// then receives the credential and nobody has to type the code. Returns null when the phone
  /// was verified instantly without an SMS.
  Future<SmsCodeSent?> sendCode(
    String phoneE164, {
    int? resendToken,
    required void Function(PhoneAuthCredential credential) onAutoVerified,
  }) async {
    final auth = await _auth();
    final sent = Completer<SmsCodeSent?>();
    await auth.verifyPhoneNumber(
      phoneNumber: phoneE164,
      forceResendingToken: resendToken,
      timeout: const Duration(seconds: 60),
      verificationCompleted: (credential) {
        if (!sent.isCompleted) sent.complete(null);
        onAutoVerified(credential);
      },
      verificationFailed: (error) {
        if (!sent.isCompleted) sent.completeError(error);
      },
      codeSent: (verificationId, token) {
        if (!sent.isCompleted) sent.complete(SmsCodeSent(verificationId, token));
      },
      codeAutoRetrievalTimeout: (_) {},
    );
    return sent.future;
  }

  PhoneAuthCredential codeCredential(SmsCodeSent sent, String smsCode) =>
      PhoneAuthProvider.credential(verificationId: sent.verificationId, smsCode: smsCode);

  /// Signs in to Firebase with the credential and returns the ID token for the RayERP backend.
  Future<String> idToken(PhoneAuthCredential credential) async {
    final auth = await _auth();
    final result = await auth.signInWithCredential(credential);
    final token = (await result.user!.getIdToken())!;
    await auth.signOut();
    return token;
  }
}
