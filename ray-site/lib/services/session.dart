import 'dart:convert';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:path_provider/path_provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../models/session_user.dart';

/// Signed-in state, persisted across launches. Listeners rebuild the app when it changes.
/// Tokens live in the platform keystore/keychain; only the user's display details use SharedPreferences.
class Session extends ChangeNotifier {
  Session({FlutterSecureStorage secureStorage = const FlutterSecureStorage()}) : _secure = secureStorage;

  static const _tokenKey = 'ray_site.token';
  static const _refreshKey = 'ray_site.refresh_token';
  static const _userKey = 'ray_site.user';

  final FlutterSecureStorage _secure;
  String? _token;
  String? _refreshToken;
  SessionUser? _user;

  String? get token => _token;
  String? get refreshToken => _refreshToken;
  SessionUser? get user => _user;
  bool get isSignedIn => _token != null && _user != null;

  /// A saved session that cannot be read (corrupt user record, unreadable keystore) starts the app
  /// signed out instead of stopping it from launching.
  Future<void> restore() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      await _moveTokensToSecureStorage(prefs);
      _token = await _secure.read(key: _tokenKey);
      _refreshToken = await _secure.read(key: _refreshKey);
      final rawUser = prefs.getString(_userKey);
      _user = rawUser == null ? null : SessionUser.fromJson(jsonDecode(rawUser) as Map<String, dynamic>);
    } on Object catch (error) {
      if (kDebugMode) debugPrint('Saved session could not be read; starting signed out: $error');
      try {
        await clear();
      } on Object catch (error) {
        if (kDebugMode) debugPrint('Could not wipe the saved session: $error');
      }
    }
  }

  /// Earlier builds kept the tokens in SharedPreferences, a plain file. Copied once, then removed there.
  Future<void> _moveTokensToSecureStorage(SharedPreferences prefs) async {
    for (final key in const [_tokenKey, _refreshKey]) {
      final legacy = prefs.getString(key);
      if (legacy == null) continue;
      await _secure.write(key: key, value: legacy);
      await prefs.remove(key);
    }
  }

  Future<void> start({required String token, String? refreshToken, required SessionUser user}) async {
    final prefs = await SharedPreferences.getInstance();
    await _secure.write(key: _tokenKey, value: token);
    if (refreshToken != null) {
      await _secure.write(key: _refreshKey, value: refreshToken);
    } else {
      await _secure.delete(key: _refreshKey);
    }
    await prefs.setString(_userKey, jsonEncode(user.toJson()));
    _token = token;
    _refreshToken = refreshToken;
    _user = user;
    notifyListeners();
  }

  /// [refreshToken] is set when the server rotated it; the previous one is no longer accepted.
  Future<void> updateTokens(String token, {String? refreshToken}) async {
    if (refreshToken != null) {
      await _secure.write(key: _refreshKey, value: refreshToken);
      _refreshToken = refreshToken;
    }
    await _secure.write(key: _tokenKey, value: token);
    _token = token;
  }

  /// Forgets the session in memory first, so the app is signed out even if storage cannot be wiped.
  Future<void> clear() async {
    final wasSignedIn = isSignedIn;
    _token = null;
    _refreshToken = null;
    _user = null;
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.remove(_userKey);
      await _secure.delete(key: _tokenKey);
      await _secure.delete(key: _refreshKey);
    } finally {
      if (wasSignedIn) notifyListeners();
    }
  }
}

/// Stamped photos, exported reports and camera captures are written to the cache folder while signed
/// in. None of them should outlive the session on a shared phone. Queued offline photos are kept
/// elsewhere (see OfflineQueue) and survive sign-out with the rest of that user's queue.
Future<void> deleteSessionFiles() async {
  try {
    final directory = await getTemporaryDirectory();
    if (!await directory.exists()) return;
    await for (final entity in directory.list(followLinks: false)) {
      try {
        await entity.delete(recursive: true);
      } on FileSystemException catch (error) {
        if (kDebugMode) debugPrint('Could not delete ${entity.path}: $error');
      }
    }
  } on Exception catch (error) {
    if (kDebugMode) debugPrint('Could not clear the cache folder: $error');
  }
}
