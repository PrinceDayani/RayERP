import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:ray_site/models/session_user.dart';
import 'package:ray_site/services/api_client.dart';
import 'package:ray_site/services/session.dart';
import 'package:shared_preferences/shared_preferences.dart';

const _user = SessionUser(id: 'u1', name: 'Test User', email: 'user@example.test', role: 'Employee');

Future<Session> _signedInSession() async {
  SharedPreferences.setMockInitialValues({});
  final session = Session();
  await session.start(token: 'expired', refreshToken: 'refresh-1', user: _user);
  return session;
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test('concurrent 401s share a single refresh, then retry with the new token', () async {
    final session = await _signedInSession();
    var refreshCalls = 0;
    final client = MockClient((request) async {
      if (request.url.path.endsWith('/auth/refresh')) {
        refreshCalls++;
        expect(request.headers['Cookie'], 'refreshToken=refresh-1');
        await Future<void>.delayed(const Duration(milliseconds: 20));
        return http.Response(jsonEncode({'token': 'fresh'}), 200);
      }
      if (request.headers['Authorization'] == 'Bearer fresh') {
        return http.Response(jsonEncode({'path': request.url.path}), 200);
      }
      return http.Response(jsonEncode({'message': 'Token expired'}), 401);
    });

    final api = ApiClient(session, httpClient: client);
    final results = await Future.wait([api.get('/attendance/me'), api.get('/attendance/pending')]);

    expect(refreshCalls, 1);
    expect(session.token, 'fresh');
    expect(results.map((r) => (r as Map)['path']), [endsWith('/attendance/me'), endsWith('/attendance/pending')]);
  });

  test('a rejected refresh signs the user out', () async {
    final session = await _signedInSession();
    final client = MockClient((request) async => http.Response(jsonEncode({'message': 'Invalid'}), 401));

    final api = ApiClient(session, httpClient: client);

    await expectLater(
      api.get('/attendance/me'),
      throwsA(isA<ApiException>().having((e) => e.statusCode, 'statusCode', 401)),
    );
    expect(session.isSignedIn, isFalse);
  });

  test('server error messages are surfaced as ApiException', () async {
    final session = await _signedInSession();
    final client = MockClient(
      (request) async => http.Response(jsonEncode({'message': 'Already checked in today'}), 400),
    );

    final api = ApiClient(session, httpClient: client);

    await expectLater(
      api.post('/attendance/checkin', {}),
      throwsA(isA<ApiException>().having((e) => e.message, 'message', 'Already checked in today')),
    );
    expect(session.isSignedIn, isTrue);
  });
}
