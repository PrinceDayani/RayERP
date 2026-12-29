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

  /// When the signed-in person asked for their account to be deleted; null when no request is open.
  Future<DateTime?> deletionRequestedAt() async => _requestedAt(await _api.get('/auth/account-deletion/me'));

  /// Asks for the account to be deleted. Throws [WrongPasswordException] when [password] is wrong.
  Future<DateTime?> requestDeletion({required String password}) async {
    try {
      return _requestedAt(await _api.post('/auth/account-deletion/me', {'password': password}));
    } on ApiException catch (e) {
      if (e.code == 'WRONG_PASSWORD') throw const WrongPasswordException();
      rethrow;
    }
  }

  Future<void> withdrawDeletion() async => _api.delete('/auth/account-deletion/me');

  static DateTime? _requestedAt(dynamic reply) {
    final value = ((reply as Map<String, dynamic>)['data'] as Map<String, dynamic>)['requestedAt'] as String?;
    return value == null ? null : DateTime.parse(value);
  }
}
