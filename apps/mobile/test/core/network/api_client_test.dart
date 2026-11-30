import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:mobile/core/network/api_client.dart';
import 'package:mobile/core/network/api_endpoints.dart';
import 'package:mobile/core/network/api_exceptions.dart';
import 'package:mobile/core/storage/session_vault.dart';

/// Lightweight mock HTTP client that delegates request handling to a closure.
class MockHttpClient extends http.BaseClient {
  final Future<http.Response> Function(http.BaseRequest request) _handler;

  MockHttpClient(this._handler);

  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) async {
    final response = await _handler(request);
    return http.StreamedResponse(
      Stream.value(response.bodyBytes),
      response.statusCode,
      headers: response.headers,
      request: request,
    );
  }
}

/// In-memory session vault for testing.
class FakeSessionVault implements SessionVaultContract {
  String? _token;

  FakeSessionVault([this._token]);

  @override
  Future<void> saveToken(String token) async => _token = token;

  @override
  Future<String?> getToken() async => _token;

  @override
  Future<void> deleteToken() async => _token = null;

  @override
  Future<bool> hasToken() async => _token != null;
}

void main() {
  group('ApiClient Unit Tests', () {
    setUp(() {
      ApiEndpoints.resetBaseUrl();
    });

    test('GET request sends default headers and resolves URI against Base URL', () async {
      late http.BaseRequest capturedRequest;

      final mockClient = MockHttpClient((request) async {
        capturedRequest = request;
        return http.Response(
          jsonEncode({'success': true}),
          200,
          headers: {'content-type': 'application/json'},
        );
      });

      final apiClient = ApiClient(
        httpClient: mockClient,
        sessionVault: FakeSessionVault(),
      );

      final response = await apiClient.get('/api/health');

      expect(capturedRequest.method, equals('GET'));
      expect(
        capturedRequest.url.toString(),
        equals('${ApiEndpoints.defaultBaseUrl}/api/health'),
      );
      expect(capturedRequest.headers['content-type'], equals('application/json'));
      expect(capturedRequest.headers['accept'], equals('application/json'));
      expect(capturedRequest.headers.containsKey('cookie'), isFalse);
      expect(capturedRequest.headers.containsKey('authorization'), isFalse);

      expect(response.statusCode, equals(200));
      expect(response.data, equals({'success': true}));
    });

    test('Injects Cookie: webdev_app_session=<token> when session token is present', () async {
      late http.BaseRequest capturedRequest;

      final mockClient = MockHttpClient((request) async {
        capturedRequest = request;
        return http.Response(jsonEncode({'user': 'test'}), 200);
      });

      final apiClient = ApiClient(
        httpClient: mockClient,
        sessionVault: FakeSessionVault('session_token_xyz_999'),
      );

      await apiClient.get('/api/auth/me');

      expect(
        capturedRequest.headers['cookie'],
        equals('webdev_app_session=session_token_xyz_999'),
      );
      // Strictly verify Bearer is NOT used
      expect(capturedRequest.headers.containsKey('authorization'), isFalse);
    });

    test('POST request encodes JSON body and decodes response', () async {
      late http.BaseRequest capturedRequest;

      final mockClient = MockHttpClient((request) async {
        capturedRequest = request;
        return http.Response(
          jsonEncode({'id': 'item-1'}),
          201,
          headers: {
            'content-type': 'application/json',
            'set-cookie': 'webdev_app_session=new_token; Path=/',
          },
        );
      });

      final apiClient = ApiClient(
        httpClient: mockClient,
        sessionVault: FakeSessionVault(),
      );

      final response = await apiClient.post(
        '/api/items',
        body: {'name': 'Test Item', 'qty': 2},
      );

      expect(capturedRequest.method, equals('POST'));
      final req = capturedRequest;
      if (req is http.Request) {
        expect(
          req.body,
          equals(jsonEncode({'name': 'Test Item', 'qty': 2})),
        );
      }

      expect(response.statusCode, equals(201));
      expect(response.data, equals({'id': 'item-1'}));
      expect(response.sessionCookie, equals('new_token'));
    });

    test('401 response throws UnauthorizedException with backend message', () async {
      final mockClient = MockHttpClient((request) async {
        return http.Response(
          jsonEncode({'message': 'انتهت الجلسة أو يجب تسجيل الدخول للمتابعة'}),
          401,
          headers: {'content-type': 'application/json; charset=utf-8'},
        );
      });

      final apiClient = ApiClient(
        httpClient: mockClient,
        sessionVault: FakeSessionVault(),
      );

      expect(
        () => apiClient.get('/api/protected'),
        throwsA(
          isA<UnauthorizedException>().having(
            (e) => e.message,
            'message',
            equals('انتهت الجلسة أو يجب تسجيل الدخول للمتابعة'),
          ),
        ),
      );
    });

    test('403 response throws ForbiddenException', () async {
      final mockClient = MockHttpClient((request) async {
        return http.Response(
          jsonEncode({'message': 'ليس لديك صلاحية للوصول'}),
          403,
          headers: {'content-type': 'application/json; charset=utf-8'},
        );
      });

      final apiClient = ApiClient(
        httpClient: mockClient,
        sessionVault: FakeSessionVault(),
      );

      expect(
        () => apiClient.get('/api/admin'),
        throwsA(isA<ForbiddenException>()),
      );
    });

    test('400 response with list message joins errors in ValidationException', () async {
      final mockClient = MockHttpClient((request) async {
        return http.Response(
          jsonEncode({
            'message': ['رقم الهاتف غير صالح', 'كلمة المرور قصيرة جدًا'],
          }),
          400,
          headers: {'content-type': 'application/json; charset=utf-8'},
        );
      });

      final apiClient = ApiClient(
        httpClient: mockClient,
        sessionVault: FakeSessionVault(),
      );

      expect(
        () => apiClient.post('/api/auth/register', body: {}),
        throwsA(
          isA<ValidationException>().having(
            (e) => e.message,
            'message',
            contains('رقم الهاتف غير صالح، كلمة المرور قصيرة جدًا'),
          ),
        ),
      );
    });

    test('500 response throws ServerException', () async {
      final mockClient = MockHttpClient((request) async {
        return http.Response(
          jsonEncode({'message': 'Internal database connection failed'}),
          500,
        );
      });

      final apiClient = ApiClient(
        httpClient: mockClient,
        sessionVault: FakeSessionVault(),
      );

      expect(
        () => apiClient.get('/api/crash'),
        throwsA(isA<ServerException>()),
      );
    });

    test('Request timeout throws RequestTimeoutException', () async {
      final mockClient = MockHttpClient((request) async {
        await Future<void>.delayed(const Duration(milliseconds: 150));
        return http.Response('{}', 200);
      });

      final apiClient = ApiClient(
        httpClient: mockClient,
        sessionVault: FakeSessionVault(),
        timeout: const Duration(milliseconds: 50),
      );

      expect(
        () => apiClient.get('/api/slow'),
        throwsA(isA<RequestTimeoutException>()),
      );
    });

    test('SocketException throws NetworkException', () async {
      final mockClient = MockHttpClient((request) async {
        throw const SocketException('Connection refused');
      });

      final apiClient = ApiClient(
        httpClient: mockClient,
        sessionVault: FakeSessionVault(),
      );

      expect(
        () => apiClient.get('/api/unreachable'),
        throwsA(isA<NetworkException>()),
      );
    });
  });
}
