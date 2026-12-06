import 'api_client.dart';

class AccountService {
  AccountService(this._api);

  final ApiClient _api;

  /// The backend guards password changes with a per-user CSRF token fetched just before the call.
  Future<void> changePassword({required String current, required String next}) async {
    final csrf = await _api.get('/csrf/token') as Map<String, dynamic>;
    await _api.put(
      '/auth/change-password',
      {'currentPassword': current, 'newPassword': next},
      headers: {'X-CSRF-Token': csrf['csrfToken'] as String},
    );
  }
}
