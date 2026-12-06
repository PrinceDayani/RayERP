import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../models/session_user.dart';

/// Signed-in state, persisted across launches. Listeners rebuild the app when it changes.
class Session extends ChangeNotifier {
  static const _tokenKey = 'ray_site.token';
  static const _refreshKey = 'ray_site.refresh_token';
  static const _userKey = 'ray_site.user';

  String? _token;
  String? _refreshToken;
  SessionUser? _user;

  String? get token => _token;
  String? get refreshToken => _refreshToken;
  SessionUser? get user => _user;
  bool get isSignedIn => _token != null && _user != null;

  Future<void> restore() async {
    final prefs = await SharedPreferences.getInstance();
    final rawUser = prefs.getString(_userKey);
    _token = prefs.getString(_tokenKey);
    _refreshToken = prefs.getString(_refreshKey);
    _user = rawUser == null ? null : SessionUser.fromJson(jsonDecode(rawUser) as Map<String, dynamic>);
  }

  Future<void> start({required String token, String? refreshToken, required SessionUser user}) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_tokenKey, token);
    await prefs.setString(_userKey, jsonEncode(user.toJson()));
    if (refreshToken != null) {
      await prefs.setString(_refreshKey, refreshToken);
    } else {
      await prefs.remove(_refreshKey);
    }
    _token = token;
    _refreshToken = refreshToken;
    _user = user;
    notifyListeners();
  }

  Future<void> updateToken(String token) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_tokenKey, token);
    _token = token;
  }

  Future<void> clear() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_tokenKey);
    await prefs.remove(_refreshKey);
    await prefs.remove(_userKey);
    final wasSignedIn = isSignedIn;
    _token = null;
    _refreshToken = null;
    _user = null;
    if (wasSignedIn) notifyListeners();
  }
}
