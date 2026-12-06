import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;

import '../config/api_config.dart';
import '../models/session_user.dart';
import '../utils/device_fingerprint.dart';
import 'session.dart';

class ApiException implements Exception {
  final int statusCode;
  final String message;

  const ApiException(this.statusCode, this.message);

  @override
  String toString() => message;
}

/// HTTP transport for the RayERP API: bearer token + device fingerprint on every call,
/// one transparent refresh on 401, and sign-out when the refresh token is no longer accepted.
class ApiClient {
  ApiClient(this._session, {http.Client? httpClient}) : _http = httpClient ?? http.Client();

  final Session _session;
  final http.Client _http;
  Future<bool>? _refreshing;

  Future<dynamic> get(String path, {Map<String, String>? query}) => _send('GET', path, query: query);

  Future<dynamic> post(String path, Map<String, dynamic> body) => _send('POST', path, body: body);

  Future<dynamic> put(String path, Map<String, dynamic> body, {Map<String, String>? headers}) =>
      _send('PUT', path, body: body, headers: headers);

  Future<dynamic> patch(String path, [Map<String, dynamic> body = const {}]) => _send('PATCH', path, body: body);

  Future<dynamic> delete(String path) => _send('DELETE', path);

  Future<void> login(String email, String password) =>
      _signIn('/auth/login', {'email': email, 'password': password});

  /// [firebaseIdToken] comes from Firebase Phone Auth after the SMS code is confirmed.
  Future<void> loginWithPhone(String firebaseIdToken) => _signIn('/auth/login/phone', {'idToken': firebaseIdToken});

  Future<void> loginWithEmailCode(String phoneE164, String code) =>
      _signIn('/auth/otp/email/verify', {'phone': phoneE164, 'code': code});

  /// Asks the server to email a login code to the account that owns [phoneE164] (SMS fallback).
  /// The server answers the same way whether or not the number is registered.
  Future<void> requestEmailCode(String phoneE164) async {
    final res = await _http
        .post(_uri('/auth/otp/email/request'), headers: _baseHeaders(), body: jsonEncode({'phone': phoneE164}))
        .timeout(ApiConfig.timeout);
    if (res.statusCode != 200) throw ApiException(res.statusCode, _messageOf(_decode(res), res.statusCode));
  }

  /// Every login method returns the same session payload. Sent without the bearer/refresh
  /// handling of [_send]: a 401 here means wrong credentials, not an expired session.
  Future<void> _signIn(String path, Map<String, String> body) async {
    final res = await _http
        .post(
          _uri(path),
          headers: _baseHeaders(),
          body: jsonEncode(body),
        )
        .timeout(ApiConfig.timeout);
    final data = _decode(res);
    if (res.statusCode != 200 || data is! Map<String, dynamic> || data['token'] is! String) {
      throw ApiException(res.statusCode, _messageOf(data, res.statusCode));
    }
    await _session.start(
      token: data['token'] as String,
      refreshToken: data['refreshToken'] as String?,
      user: SessionUser.fromJson(data['user'] as Map<String, dynamic>),
    );
  }

  /// Ends the server session, then always clears the local one; a network failure is rethrown
  /// after local sign-out so the caller can tell the user the server session will expire on its own.
  Future<void> logout() async {
    final token = _session.token;
    final refreshToken = _session.refreshToken;
    try {
      if (token != null) {
        await _http
            .post(_uri('/auth/logout'), headers: {
              ..._baseHeaders(),
              'Authorization': 'Bearer $token',
              if (refreshToken != null) 'Cookie': 'refreshToken=$refreshToken',
            })
            .timeout(const Duration(seconds: 10));
      }
    } finally {
      await _session.clear();
    }
  }

  Future<dynamic> _send(
    String method,
    String path, {
    Map<String, String>? query,
    Map<String, dynamic>? body,
    Map<String, String>? headers,
    bool isRetry = false,
  }) async {
    final request = http.Request(method, _uri(path, query))
      ..headers.addAll({..._baseHeaders(), 'Authorization': 'Bearer ${_session.token ?? ''}', ...?headers});
    if (body != null) request.body = jsonEncode(body);

    final res = await http.Response.fromStream(await _http.send(request).timeout(ApiConfig.timeout));

    if (res.statusCode == 401) {
      if (!isRetry && await _refreshOnce()) {
        return _send(method, path, query: query, body: body, headers: headers, isRetry: true);
      }
      await _session.clear();
      throw const ApiException(401, 'Your session has expired. Please sign in again.');
    }

    final data = _decode(res);
    if (res.statusCode >= 200 && res.statusCode < 300) return data;
    throw ApiException(res.statusCode, _messageOf(data, res.statusCode));
  }

  Future<bool> _refreshOnce() => _refreshing ??= _refresh().whenComplete(() => _refreshing = null);

  /// Network errors propagate (a flaky connection must not sign the user out);
  /// only an explicit rejection from the server returns false.
  Future<bool> _refresh() async {
    final refreshToken = _session.refreshToken;
    if (refreshToken == null) return false;
    final res = await _http
        .post(_uri('/auth/refresh'), headers: {..._baseHeaders(), 'Cookie': 'refreshToken=$refreshToken'})
        .timeout(ApiConfig.timeout);
    if (res.statusCode != 200) return false;
    final data = _decode(res);
    if (data is! Map<String, dynamic> || data['token'] is! String) return false;
    await _session.updateToken(data['token'] as String);
    return true;
  }

  Uri _uri(String path, [Map<String, String>? query]) {
    final uri = Uri.parse('${ApiConfig.baseUrl}$path');
    return query == null ? uri : uri.replace(queryParameters: query);
  }

  Map<String, String> _baseHeaders() => {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'x-fingerprint': DeviceFingerprint.generate(),
      };

  static dynamic _decode(http.Response res) {
    if (res.body.isEmpty) return null;
    try {
      return jsonDecode(res.body);
    } on FormatException {
      throw ApiException(res.statusCode, 'Unexpected response from server (${res.statusCode}).');
    }
  }

  static String _messageOf(dynamic data, int statusCode) {
    if (data is Map && data['message'] is String) return data['message'] as String;
    return 'Request failed ($statusCode).';
  }
}
