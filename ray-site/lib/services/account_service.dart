import 'api_client.dart';

/// The current password given for a password change was wrong (the session itself is fine).
class WrongPasswordException implements Exception {
  const WrongPasswordException();
}

class AccountService {
  AccountService(this._api);

  final ApiClient _api;

  /// Server message for a wrong current password (sent with code WRONG_PASSWORD and status 400).
  static const _wrongPasswordMessage = 'Current password is incorrect';

  /// The backend guards password changes with a per-user CSRF token fetched just before the call.
  /// Throws [WrongPasswordException] when [current] is wrong.
  Future<void> changePassword({required String current, required String next}) async {
    final csrf = await _api.get('/csrf/token') as Map<String, dynamic>;
    try {
      await _api.put(
        '/auth/change-password',
        {'currentPassword': current, 'newPassword': next},
        headers: {'X-CSRF-Token': csrf['csrfToken'] as String},
      );
    } on ApiException catch (e) {
      if (e.statusCode == 400 && e.message == _wrongPasswordMessage) throw const WrongPasswordException();
      rethrow;
    }
  }
}
