import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:mobile/core/network/api_client.dart';
import 'package:mobile/core/network/api_exceptions.dart';
import 'package:mobile/core/storage/session_vault.dart';
import 'package:mobile/features/auth/data/models/login_request.dart';
import 'package:mobile/features/auth/data/models/register_request.dart';
import 'package:mobile/features/auth/data/sources/auth_remote_data_source.dart';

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
  group('AuthRemoteDataSource Unit Tests', () {
    late FakeSessionVault fakeVault;

    setUp(() {
      fakeVault = FakeSessionVault();
    });

    final validUserJson = {
      'user': {
        'id': 'u-99',
        'phoneNumberE164': '+967700000001',
        'phoneVerifiedAt': '2026-02-01T12:00:00.000Z',
        'status': 'active',
        'referralCode': 'REF99',
        'referredByUserId': null,
        'roles': ['user'],
      },
    };

    test('login success extracts and saves session cookie, returning UserModel', () async {
      late http.BaseRequest capturedRequest;

      final mockClient = MockHttpClient((request) async {
        capturedRequest = request;
        return http.Response(
          jsonEncode(validUserJson),
          200,
          headers: {
            'content-type': 'application/json; charset=utf-8',
            'set-cookie':
                'webdev_app_session=auth_token_secret_123; Path=/; HttpOnly; SameSite=Lax',
          },
        );
      });

      final apiClient = ApiClient(
        httpClient: mockClient,
        sessionVault: fakeVault,
      );

      final dataSource = AuthRemoteDataSource(
        apiClient: apiClient,
        sessionVault: fakeVault,
      );

      const request = LoginRequest(
        phoneNumber: '+967700000001',
        password: 'Password123!',
      );

      final user = await dataSource.login(request);

      expect(user.id, equals('u-99'));
      expect(user.phoneNumberE164, equals('+967700000001'));
      expect(user.status, equals('active'));
      expect(user.referralCode, equals('REF99'));

      // Verify token was persisted to SessionVault
      expect(await fakeVault.getToken(), equals('auth_token_secret_123'));
      expect(await fakeVault.hasToken(), isTrue);

      // Verify request payload
      final req = capturedRequest;
      if (req is http.Request) {
        expect(
          req.body,
          equals(jsonEncode({
            'phoneNumber': '+967700000001',
            'password': 'Password123!',
          })),
        );
      }
    });

    test('login response without Set-Cookie throws UnauthorizedException', () async {
      final mockClient = MockHttpClient((request) async {
        return http.Response(
          jsonEncode(validUserJson),
          200,
          headers: {'content-type': 'application/json; charset=utf-8'},
        );
      });

      final apiClient = ApiClient(
        httpClient: mockClient,
        sessionVault: fakeVault,
      );

      final dataSource = AuthRemoteDataSource(
        apiClient: apiClient,
        sessionVault: fakeVault,
      );

      const request = LoginRequest(
        phoneNumber: '+967700000001',
        password: 'Password123!',
      );

      expect(
        () => dataSource.login(request),
        throwsA(isA<UnauthorizedException>()),
      );
      expect(await fakeVault.hasToken(), isFalse);
    });

    test('login with invalid response body throws ValidationException', () async {
      final mockClient = MockHttpClient((request) async {
        return http.Response(
          jsonEncode({'somethingElse': 123}),
          200,
          headers: {
            'content-type': 'application/json; charset=utf-8',
            'set-cookie': 'webdev_app_session=token_abc; Path=/',
          },
        );
      });

      final apiClient = ApiClient(
        httpClient: mockClient,
        sessionVault: fakeVault,
      );

      final dataSource = AuthRemoteDataSource(
        apiClient: apiClient,
        sessionVault: fakeVault,
      );

      const request = LoginRequest(
        phoneNumber: '+967700000001',
        password: 'Password123!',
      );

      expect(
        () => dataSource.login(request),
        throwsA(isA<ValidationException>()),
      );
    });

    test('getCurrentUser success returns UserModel', () async {
      late http.BaseRequest capturedRequest;

      final mockClient = MockHttpClient((request) async {
        capturedRequest = request;
        return http.Response(
          jsonEncode(validUserJson),
          200,
          headers: {'content-type': 'application/json; charset=utf-8'},
        );
      });

      await fakeVault.saveToken('active_session_token_me');

      final apiClient = ApiClient(
        httpClient: mockClient,
        sessionVault: fakeVault,
      );

      final dataSource = AuthRemoteDataSource(
        apiClient: apiClient,
        sessionVault: fakeVault,
      );

      final user = await dataSource.getCurrentUser();

      expect(user.id, equals('u-99'));
      expect(user.phoneNumberE164, equals('+967700000001'));
      expect(
        capturedRequest.headers['cookie'],
        equals('webdev_app_session=active_session_token_me'),
      );
    });

    test('getCurrentUser with invalid body throws ValidationException', () async {
      final mockClient = MockHttpClient((request) async {
        return http.Response(
          jsonEncode({'user': 'invalid_string_not_map'}),
          200,
          headers: {'content-type': 'application/json; charset=utf-8'},
        );
      });

      final apiClient = ApiClient(
        httpClient: mockClient,
        sessionVault: fakeVault,
      );

      final dataSource = AuthRemoteDataSource(
        apiClient: apiClient,
        sessionVault: fakeVault,
      );

      expect(
        () => dataSource.getCurrentUser(),
        throwsA(isA<ValidationException>()),
      );
    });

    test('logout success clears session token from SessionVault', () async {
      await fakeVault.saveToken('token_to_logout');
      expect(await fakeVault.hasToken(), isTrue);

      final mockClient = MockHttpClient((request) async {
        return http.Response(
          jsonEncode({'success': true}),
          200,
          headers: {'content-type': 'application/json; charset=utf-8'},
        );
      });

      final apiClient = ApiClient(
        httpClient: mockClient,
        sessionVault: fakeVault,
      );

      final dataSource = AuthRemoteDataSource(
        apiClient: apiClient,
        sessionVault: fakeVault,
      );

      await dataSource.logout();

      expect(await fakeVault.hasToken(), isFalse);
      expect(await fakeVault.getToken(), isNull);
    });

    test('logout failure still safely deletes session token locally', () async {
      await fakeVault.saveToken('token_offline_logout');
      expect(await fakeVault.hasToken(), isTrue);

      final mockClient = MockHttpClient((request) async {
        throw const SocketException('Device is offline');
      });

      final apiClient = ApiClient(
        httpClient: mockClient,
        sessionVault: fakeVault,
      );

      final dataSource = AuthRemoteDataSource(
        apiClient: apiClient,
        sessionVault: fakeVault,
      );

      // Should complete without unhandled exception and clear local session
      await dataSource.logout();

      expect(await fakeVault.hasToken(), isFalse);
      expect(await fakeVault.getToken(), isNull);
    });

    // ==========================================
    // Registration OTP Request Tests
    // ==========================================
    test('requestRegistrationOtp sends correct POST to /api/auth/otp/request with correct body', () async {
      final mockClient = MockHttpClient((request) async {
        expect(request.url.path, equals('/api/auth/otp/request'));
        expect(request.method, equals('POST'));
        final bodyBytes = await request.finalize().toBytes();
        final body = jsonDecode(utf8.decode(bodyBytes)) as Map<String, dynamic>;
        expect(body, equals({'phoneNumber': '+967700000001'}));

        return http.Response(
          jsonEncode({'accepted': true}),
          200,
          headers: {'content-type': 'application/json; charset=utf-8'},
        );
      });

      final apiClient = ApiClient(
        httpClient: mockClient,
        sessionVault: fakeVault,
      );
      final dataSource = AuthRemoteDataSource(
        apiClient: apiClient,
        sessionVault: fakeVault,
      );

      final result = await dataSource.requestRegistrationOtp('+967700000001');

      expect(result, isTrue);
      // Security check: Must NOT store any session token
      expect(await fakeVault.hasToken(), isFalse);
    });

    test('requestRegistrationOtp returns false when response accepted is false', () async {
      final mockClient = MockHttpClient((request) async {
        return http.Response(
          jsonEncode({'accepted': false}),
          200,
          headers: {'content-type': 'application/json; charset=utf-8'},
        );
      });

      final apiClient = ApiClient(
        httpClient: mockClient,
        sessionVault: fakeVault,
      );
      final dataSource = AuthRemoteDataSource(
        apiClient: apiClient,
        sessionVault: fakeVault,
      );

      final result = await dataSource.requestRegistrationOtp('+967700000001');

      expect(result, isFalse);
    });

    test('requestRegistrationOtp throws ValidationException when response is not a Map', () async {
      final mockClient = MockHttpClient((request) async {
        return http.Response(
          jsonEncode(['not', 'a', 'map']),
          200,
          headers: {'content-type': 'application/json; charset=utf-8'},
        );
      });

      final apiClient = ApiClient(
        httpClient: mockClient,
        sessionVault: fakeVault,
      );
      final dataSource = AuthRemoteDataSource(
        apiClient: apiClient,
        sessionVault: fakeVault,
      );

      expect(
        () => dataSource.requestRegistrationOtp('+967700000001'),
        throwsA(isA<ValidationException>()),
      );
    });

    test('requestRegistrationOtp throws ValidationException when accepted field is missing or invalid type', () async {
      final mockClient = MockHttpClient((request) async {
        return http.Response(
          jsonEncode({'accepted': 'true'}),
          200,
          headers: {'content-type': 'application/json; charset=utf-8'},
        );
      });

      final apiClient = ApiClient(
        httpClient: mockClient,
        sessionVault: fakeVault,
      );
      final dataSource = AuthRemoteDataSource(
        apiClient: apiClient,
        sessionVault: fakeVault,
      );

      expect(
        () => dataSource.requestRegistrationOtp('+967700000001'),
        throwsA(isA<ValidationException>()),
      );
    });

    test('requestRegistrationOtp throws ApiException on HTTP 400 error', () async {
      final mockClient = MockHttpClient((request) async {
        return http.Response(
          jsonEncode({'message': 'Invalid phone number'}),
          400,
          headers: {'content-type': 'application/json; charset=utf-8'},
        );
      });

      final apiClient = ApiClient(
        httpClient: mockClient,
        sessionVault: fakeVault,
      );
      final dataSource = AuthRemoteDataSource(
        apiClient: apiClient,
        sessionVault: fakeVault,
      );

      expect(
        () => dataSource.requestRegistrationOtp('+967700000001'),
        throwsA(isA<ValidationException>()),
      );
    });

    test('requestRegistrationOtp throws ServerException on HTTP 500 error', () async {
      final mockClient = MockHttpClient((request) async {
        return http.Response(
          jsonEncode({'message': 'Internal server error'}),
          500,
          headers: {'content-type': 'application/json; charset=utf-8'},
        );
      });

      final apiClient = ApiClient(
        httpClient: mockClient,
        sessionVault: fakeVault,
      );
      final dataSource = AuthRemoteDataSource(
        apiClient: apiClient,
        sessionVault: fakeVault,
      );

      expect(
        () => dataSource.requestRegistrationOtp('+967700000001'),
        throwsA(isA<ServerException>()),
      );
    });

    // ==========================================
    // Registration Tests
    // ==========================================
    test('register sends correct POST to /api/auth/register with all fields including referralCode', () async {
      final mockClient = MockHttpClient((request) async {
        expect(request.url.path, equals('/api/auth/register'));
        expect(request.method, equals('POST'));
        final bodyBytes = await request.finalize().toBytes();
        final body = jsonDecode(utf8.decode(bodyBytes)) as Map<String, dynamic>;
        expect(
          body,
          equals({
            'phoneNumber': '+967700000001',
            'password': 'Password123456!',
            'otp': '123456',
            'referralCode': 'REF12345',
          }),
        );

        return http.Response(
          jsonEncode(validUserJson),
          201,
          headers: {
            'content-type': 'application/json; charset=utf-8',
            'set-cookie': 'webdev_app_session=token-reg-abc; Path=/; HttpOnly',
          },
        );
      });

      final apiClient = ApiClient(
        httpClient: mockClient,
        sessionVault: fakeVault,
      );
      final dataSource = AuthRemoteDataSource(
        apiClient: apiClient,
        sessionVault: fakeVault,
      );

      const regRequest = RegisterRequest(
        phoneNumber: '+967700000001',
        password: 'Password123456!',
        otp: '123456',
        referralCode: 'REF12345',
      );

      final user = await dataSource.register(regRequest);

      expect(user.id, equals('u-99'));
      expect(user.phoneNumberE164, equals('+967700000001'));
      expect(user.referralCode, equals('REF99'));
      expect(await fakeVault.getToken(), equals('token-reg-abc'));
    });

    test('register sends correct body omitting referralCode when null', () async {
      final mockClient = MockHttpClient((request) async {
        final bodyBytes = await request.finalize().toBytes();
        final body = jsonDecode(utf8.decode(bodyBytes)) as Map<String, dynamic>;
        expect(body.containsKey('referralCode'), isFalse);
        expect(body['phoneNumber'], equals('+967700000001'));
        expect(body['password'], equals('Password123456!'));
        expect(body['otp'], equals('123456'));

        return http.Response(
          jsonEncode(validUserJson),
          201,
          headers: {
            'content-type': 'application/json; charset=utf-8',
            'set-cookie': 'webdev_app_session=token-reg-no-ref; Path=/; HttpOnly',
          },
        );
      });

      final apiClient = ApiClient(
        httpClient: mockClient,
        sessionVault: fakeVault,
      );
      final dataSource = AuthRemoteDataSource(
        apiClient: apiClient,
        sessionVault: fakeVault,
      );

      const regRequest = RegisterRequest(
        phoneNumber: '+967700000001',
        password: 'Password123456!',
        otp: '123456',
      );

      final user = await dataSource.register(regRequest);

      expect(user.id, equals('u-99'));
      expect(await fakeVault.getToken(), equals('token-reg-no-ref'));
    });

    test('register without Set-Cookie throws UnauthorizedException and does not save session', () async {
      final mockClient = MockHttpClient((request) async {
        return http.Response(
          jsonEncode(validUserJson),
          201,
          headers: {'content-type': 'application/json; charset=utf-8'},
        );
      });

      final apiClient = ApiClient(
        httpClient: mockClient,
        sessionVault: fakeVault,
      );
      final dataSource = AuthRemoteDataSource(
        apiClient: apiClient,
        sessionVault: fakeVault,
      );

      const regRequest = RegisterRequest(
        phoneNumber: '+967700000001',
        password: 'Password123456!',
        otp: '123456',
      );

      expect(
        () => dataSource.register(regRequest),
        throwsA(isA<UnauthorizedException>()),
      );
      expect(await fakeVault.hasToken(), isFalse);
    });

    test('register with invalid user response throws ValidationException', () async {
      final mockClient = MockHttpClient((request) async {
        return http.Response(
          jsonEncode({'user': 'invalid_user'}),
          201,
          headers: {
            'content-type': 'application/json; charset=utf-8',
            'set-cookie': 'webdev_app_session=token-test; Path=/; HttpOnly',
          },
        );
      });

      final apiClient = ApiClient(
        httpClient: mockClient,
        sessionVault: fakeVault,
      );
      final dataSource = AuthRemoteDataSource(
        apiClient: apiClient,
        sessionVault: fakeVault,
      );

      const regRequest = RegisterRequest(
        phoneNumber: '+967700000001',
        password: 'Password123456!',
        otp: '123456',
      );

      expect(
        () => dataSource.register(regRequest),
        throwsA(isA<ValidationException>()),
      );
    });

    test('register throws ValidationException on 400 response from backend', () async {
      final mockClient = MockHttpClient((request) async {
        return http.Response(
          jsonEncode({'message': ['password must be longer than or equal to 12 characters']}),
          400,
          headers: {'content-type': 'application/json; charset=utf-8'},
        );
      });

      final apiClient = ApiClient(
        httpClient: mockClient,
        sessionVault: fakeVault,
      );
      final dataSource = AuthRemoteDataSource(
        apiClient: apiClient,
        sessionVault: fakeVault,
      );

      const regRequest = RegisterRequest(
        phoneNumber: '+967700000001',
        password: 'short',
        otp: '123456',
      );

      expect(
        () => dataSource.register(regRequest),
        throwsA(isA<ValidationException>()),
      );
    });

    test('register throws ServerException on 500 response from backend', () async {
      final mockClient = MockHttpClient((request) async {
        return http.Response(
          jsonEncode({'message': 'Server error'}),
          500,
          headers: {'content-type': 'application/json; charset=utf-8'},
        );
      });

      final apiClient = ApiClient(
        httpClient: mockClient,
        sessionVault: fakeVault,
      );
      final dataSource = AuthRemoteDataSource(
        apiClient: apiClient,
        sessionVault: fakeVault,
      );

      const regRequest = RegisterRequest(
        phoneNumber: '+967700000001',
        password: 'Password123456!',
        otp: '123456',
      );

      expect(
        () => dataSource.register(regRequest),
        throwsA(isA<ServerException>()),
      );
    });
  });
}
