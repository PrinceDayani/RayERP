import 'dart:async';
import 'dart:io';

import 'package:firebase_auth/firebase_auth.dart' show FirebaseAuthException;
import 'package:http/http.dart' as http;

import '../l10n/l10n.dart';
import '../services/api_client.dart';
import '../services/location_service.dart';

/// No connection or the server could not be reached in time; worth retrying later.
bool isNetworkError(Object error) =>
    error is SocketException || error is http.ClientException || error is TimeoutException;

/// Worth sending again later: no connection or a timeout, a request timeout or rate limit (408, 429),
/// a server failure (5xx), or a reply that was not the API's (e.g. a Wi-Fi login page). Any other 4xx
/// is the server refusing the request itself.
bool isTransientFailure(Object error) {
  if (isNetworkError(error)) return true;
  if (error is! ApiException) return false;
  final status = error.statusCode;
  return status < 400 || status == 408 || status == 429 || status >= 500;
}

/// Localised text for an error. Statuses with a generic meaning get the app's own wording; other
/// refusals keep the server's message, which carries the specific reason.
String describeError(AppLocalizations l10n, Object error) {
  if (error is ApiException) {
    final byCode = _codeMessage(l10n, error.code);
    if (byCode != null) return byCode;
    final status = error.statusCode;
    if (status == 401) return l10n.errSessionExpired;
    if (status == 403) return l10n.errNotAllowed;
    if (status == 429) return l10n.errTooManyRequests;
    if (status >= 500) return l10n.errServer;
    return error.message;
  }
  if (error is FirebaseAuthException) return phoneAuthMessage(l10n, error);
  if (error is LocationFailure) return locationMessage(l10n, error);
  if (error is TimeoutException) return l10n.serverTimeout;
  if (error is SocketException || error is http.ClientException) return l10n.serverUnreachable;
  // A reply the app could not read (a model cast failing) is the app's problem, not the user's input
  if (error is TypeError || error is FormatException) return l10n.errUnexpectedReply;
  return l10n.somethingWentWrong('$error');
}

/// Sign-in, joining and phone-lock refusals, which the generic status wording would hide.
String? _codeMessage(AppLocalizations l10n, String? code) => switch (code) {
      'PHONE_LOGIN_DISABLED' => l10n.errPhoneLoginDisabled,
      'JOIN_INVALID' => l10n.errJoinInvalid,
      'JOINING_DISABLED' => l10n.errJoiningDisabled,
      'EMAIL_IN_USE' => l10n.errEmailInUse,
      'DEVICE_IN_USE' => l10n.errDeviceInUse,
      'DEVICE_LOCKED' => l10n.errDeviceLocked,
      'DAY_ALREADY_RECORDED' => l10n.errDayAlreadyRecorded,
      'PAYROLL_LOCKED' => l10n.errPayrollLocked,
      'ACCOUNT_PENDING_APPROVAL' => l10n.errAccountPending,
      'JOIN_TOKEN_INVALID' => l10n.joinSessionEnded,
      'EMPLOYEE_INVALID' || 'EMPLOYEE_NOT_FOUND' => l10n.errEmployeeNotFound,
      'EMAIL_INVALID' => l10n.enterValidEmail,
      'PASSWORD_TOO_SHORT' => l10n.errPasswordLength,
      'EMAIL_NOT_ALLOWED' => l10n.errEmailNotAllowed,
      'DEVICE_ID_INVALID' => l10n.errDeviceIdInvalid,
      'ALREADY_CLAIMED' => l10n.errAlreadyClaimed,
      'CLAIM_NOT_FOUND' || 'CLAIM_ALREADY_DECIDED' => l10n.errClaimDecided,
      'INVALID_REASON' => l10n.errInvalidReason,
      'FORBIDDEN' => l10n.errNotAllowed,
      _ => null,
    };

String phoneAuthMessage(AppLocalizations l10n, FirebaseAuthException error) => switch (error.code) {
      'invalid-phone-number' => l10n.enterMobile,
      'invalid-verification-code' => l10n.smsWrongCode,
      'session-expired' || 'code-expired' => l10n.smsExpired,
      'too-many-requests' || 'quota-exceeded' => l10n.smsTooMany,
      'network-request-failed' => l10n.serverUnreachable,
      _ => l10n.smsFailed,
    };

String locationMessage(AppLocalizations l10n, LocationFailure failure) => switch (failure.problem) {
      LocationProblem.gpsOff => l10n.locGpsOff,
      LocationProblem.blocked => l10n.locBlocked,
      LocationProblem.permissionNeeded => l10n.locPermissionNeeded,
      LocationProblem.preciseNeeded => l10n.locPreciseNeeded,
      LocationProblem.noFix => l10n.locNoFix,
      LocationProblem.unverified => l10n.locUnverified,
      LocationProblem.tooCoarse =>
        l10n.locTooCoarse(failure.accuracyMeters ?? 0, LocationService.maxAccuracyMeters.round()),
    };
