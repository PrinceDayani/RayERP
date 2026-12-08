import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:http/http.dart' as http;

import '../config/api_config.dart';
import '../models/session_user.dart';
import '../utils/device_fingerprint.dart';
import 'session.dart';

class ApiException implements Exception {
  final int statusCode;
  final String message;

  /// The server's machine-readable reason (e.g. CAPTURED_TOO_OLD), when it sends one.
  final String? code;

  /// How long the server asked the client to wait (Retry-After), e.g. on 429 or 503.
  final Duration? retryAfter;

  const ApiException(this.statusCode, this.message, {this.code, this.retryAfter});

  @override
  String toString() => message;
}

/// HTTP transport for the RayERP API: bearer token + device fingerprint on every call,
/// one transparent refresh on 401, and sign-out when the refresh token is no longer accepted.
class ApiClient {
  ApiClient(this._session, {http.Client? httpClient}) : _http = httpClient ?? http.Client();

  /// A photo upload on a slow site connection takes longer than a JSON call.
  static const Duration uploadTimeout = Duration(minutes: 2);

  final Session _session;
  final http.Client _http;
  Future<bool>? _refreshing;

  /// The server's code when it last refused a refresh and so ended the session (e.g. DEVICE_LOCKED);
  /// the login screen reads and clears it.
  String? signOutCode;

  Future<dynamic> get(String path, {Map<String, String>? query}) => _send('GET', path, query: query);

  /// The raw response body, e.g. an image.
  Future<Uint8List> getBytes(String path) async => (await _authorized(() => _jsonRequest('GET', path))).bodyBytes;

  Future<dynamic> post(String path, Map<String, dynamic> body, {Map<String, String>? headers}) =>
      _send('POST', path, body: body, headers: headers);

  /// Multipart POST of the file at [filePath] as form field [field].
  Future<dynamic> postFile(
    String path, {
    required String field,
    required String filePath,
    Map<String, String>? headers,
  }) async {
    final res = await _authorized(
      () async => http.MultipartRequest('POST', _uri(path))
        // No JSON content type: the multipart request sets its own.
        ..headers.addAll({
          'Accept': 'application/json',
          'User-Agent': userAgent,
          'x-fingerprint': DeviceFingerprint.generate(),
          'X-Device-Id': DeviceId.value,
          'Authorization': 'Bearer ${_session.token ?? ''}',
          ...?headers,
        })
        ..files.add(await http.MultipartFile.fromPath(field, filePath)),
      timeout: uploadTimeout,
    );
    return _decode(res);
  }

  Future<dynamic> put(String path, Map<String, dynamic> body, {Map<String, String>? headers}) =>
      _send('PUT', path, body: body, headers: headers);

  Future<dynamic> patch(String path, [Map<String, dynamic> body = const {}]) => _send('PATCH', path, body: body);

  Future<dynamic> delete(String path, [Map<String, dynamic>? body]) => _send('DELETE', path, body: body);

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
    if (res.statusCode != 200) throw _errorOf(res);
  }

  /// A call outside the signed-in session (joining), authorised by [bearer] when given. A 401 here is
  /// the server refusing [bearer], so there is no refresh and no sign-out.
  Future<dynamic> sendWithoutSession(
    String method,
    String path, {
    String? bearer,
    Map<String, String>? query,
    Map<String, dynamic>? body,
  }) async {
    final request = http.Request(method, _uri(path, query))
      ..headers.addAll({..._baseHeaders(), if (bearer != null) 'Authorization': 'Bearer $bearer'});
    if (body != null) request.body = jsonEncode(body);
    final streamed = await _http.send(request).timeout(ApiConfig.timeout);
    final res = await http.Response.fromStream(streamed).timeout(ApiConfig.timeout);
    if (res.statusCode >= 200 && res.statusCode < 300) return _decode(res);
    throw _errorOf(res);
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
    // Keeps the server's code (e.g. DEVICE_LOCKED, ACCOUNT_PENDING_APPROVAL) for the sign-in screens.
    if (res.statusCode != 200) throw _errorOf(res);
    final data = _decode(res);
    if (data is! Map<String, dynamic> || data['token'] is! String) {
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
  }) async =>
      _decode(await _authorized(() => _jsonRequest(method, path, query: query, body: body, headers: headers)));

  http.Request _jsonRequest(
    String method,
    String path, {
    Map<String, String>? query,
    Map<String, dynamic>? body,
    Map<String, String>? headers,
  }) {
    final request = http.Request(method, _uri(path, query))
      ..headers.addAll({..._baseHeaders(), 'Authorization': 'Bearer ${_session.token ?? ''}', ...?headers});
    if (body != null) request.body = jsonEncode(body);
    return request;
  }

  /// Sends a request from [build], which reads the current access token. On a 401 the token is
  /// refreshed once and a fresh request is built (a request body can only be sent once).
  Future<http.Response> _authorized(
    FutureOr<http.BaseRequest> Function() build, {
    Duration timeout = ApiConfig.timeout,
    bool isRetry = false,
  }) async {
    final streamed = await _http.send(await build()).timeout(timeout);
    // The timeout above ends once the headers arrive; a stalled body must not hang the call.
    final res = await http.Response.fromStream(streamed).timeout(timeout);

    if (res.statusCode == 401) {
      if (!isRetry && await _refreshOnce()) {
        return _authorized(build, timeout: timeout, isRetry: true);
      }
      await _session.clear();
      throw ApiException(401, 'Your session has expired. Please sign in again.', code: signOutCode);
    }

    if (res.statusCode >= 200 && res.statusCode < 300) return res;
    throw _errorOf(res);
  }

  Future<bool> _refreshOnce() => _refreshing ??= _refresh().whenComplete(() => _refreshing = null);

  /// Returns false only when the server rejects the refresh token (401 or 403), which signs the user
  /// out. Anything else (no network, a timeout, 429, a 5xx during a deploy, a garbled reply) throws
  /// and keeps the session, so the next call can try again.
  Future<bool> _refresh() async {
    signOutCode = null;
    final refreshToken = _session.refreshToken;
    if (refreshToken == null) return false;
    final res = await _http
        .post(_uri('/auth/refresh'), headers: {..._baseHeaders(), 'Cookie': 'refreshToken=$refreshToken'})
        .timeout(ApiConfig.timeout);
    if (res.statusCode == 401 || res.statusCode == 403) {
      signOutCode = _errorOf(res).code;
      return false;
    }
    if (res.statusCode != 200) throw _errorOf(res);
    final data = _decode(res);
    if (data is! Map<String, dynamic> || data['token'] is! String) {
      throw ApiException(res.statusCode, 'Unexpected response from server (${res.statusCode}).');
    }
    // A server that rotates refresh tokens sends a new one and stops accepting the old one.
    final rotated = data['refreshToken'];
    await _session.updateTokens(
      data['token'] as String,
      refreshToken: rotated is String && rotated.isNotEmpty ? rotated : null,
    );
    return true;
  }

  Uri _uri(String path, [Map<String, String>? query]) {
    final uri = Uri.parse('${ApiConfig.baseUrl}$path');
    return query == null ? uri : uri.replace(queryParameters: query);
  }

  /// Fixed, because the server ends a session when its User-Agent changes, and the default one
  /// names the Dart version: every SDK update would otherwise sign everyone out.
  static const userAgent = 'RaySite (Android; Flutter)';

  Map<String, String> _baseHeaders() => {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'User-Agent': userAgent,
        'x-fingerprint': DeviceFingerprint.generate(),
        'X-Device-Id': DeviceId.value,
      };

  static dynamic _decode(http.Response res) {
    if (res.body.isEmpty) return null;
    try {
      return jsonDecode(res.body);
    } on FormatException {
      throw ApiException(res.statusCode, 'Unexpected response from server (${res.statusCode}).');
    }
  }

  static ApiException _errorOf(http.Response res) {
    final seconds = int.tryParse(res.headers['retry-after'] ?? '');
    final retryAfter = seconds == null || seconds < 0 ? null : Duration(seconds: seconds);
    try {
      final data = _decode(res);
      final code = data is Map && data['code'] is String ? data['code'] as String : null;
      return ApiException(res.statusCode, _messageOf(data, res.statusCode), code: code, retryAfter: retryAfter);
    } on ApiException catch (notJson) {
      return ApiException(notJson.statusCode, notJson.message, retryAfter: retryAfter);
    }
  }

  static String _messageOf(dynamic data, int statusCode) {
    if (data is Map && data['message'] is String) return data['message'] as String;
    // Some limiters answer with { error } only
    if (data is Map && data['error'] is String) return data['error'] as String;
    return 'Request failed ($statusCode).';
  }
}
