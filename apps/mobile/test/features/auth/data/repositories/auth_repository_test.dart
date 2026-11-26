import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/auth/data/models/login_request.dart';
import 'package:mobile/features/auth/data/models/register_request.dart';
import 'package:mobile/features/auth/data/models/user_model.dart';
import 'package:mobile/features/auth/data/repositories/auth_repository.dart';
import 'package:mobile/features/auth/data/sources/auth_remote_data_source.dart';

class FakeAuthRemoteDataSource implements AuthRemoteDataSourceContract {
  bool loginCalled = false;
  bool getCurrentUserCalled = false;
  bool logoutCalled = false;
  bool hasSessionCalled = false;
  bool requestRegistrationOtpCalled = false;
  String? capturedOtpPhoneNumber;
  bool registerCalled = false;
  RegisterRequest? capturedRegisterRequest;

  final UserModel mockUser = const UserModel(
    id: 'u-repo-test',
    phoneNumberE164: '+967700000001',
    status: 'active',
    referralCode: 'REFREPO',
    roles: ['user'],
  );

  @override
  Future<UserModel> login(LoginRequest request) async {
    loginCalled = true;
    return mockUser;
  }

  @override
  Future<UserModel> getCurrentUser() async {
    getCurrentUserCalled = true;
    return mockUser;
  }

  @override
  Future<void> logout() async {
    logoutCalled = true;
  }

  @override
  Future<bool> hasSession() async {
    hasSessionCalled = true;
    return true;
  }

  @override
  Future<bool> requestRegistrationOtp(String phoneNumber) async {
    requestRegistrationOtpCalled = true;
    capturedOtpPhoneNumber = phoneNumber;
    return true;
  }

  @override
  Future<UserModel> register(RegisterRequest request) async {
    registerCalled = true;
    capturedRegisterRequest = request;
    return mockUser;
  }
}

void main() {
  group('AuthRepository Unit Tests', () {
    late FakeAuthRemoteDataSource fakeDataSource;
    late AuthRepository repository;

    setUp(() {
      fakeDataSource = FakeAuthRemoteDataSource();
      repository = AuthRepository(remoteDataSource: fakeDataSource);
    });

    test('login delegates to remoteDataSource', () async {
      const request = LoginRequest(
        phoneNumber: '+967700000001',
        password: 'Password123!',
      );

      final user = await repository.login(request);

      expect(fakeDataSource.loginCalled, isTrue);
      expect(user.id, equals('u-repo-test'));
    });

    test('getCurrentUser delegates to remoteDataSource', () async {
      final user = await repository.getCurrentUser();

      expect(fakeDataSource.getCurrentUserCalled, isTrue);
      expect(user.phoneNumberE164, equals('+967700000001'));
    });

    test('logout delegates to remoteDataSource', () async {
      await repository.logout();

      expect(fakeDataSource.logoutCalled, isTrue);
    });

    test('hasSession delegates to remoteDataSource', () async {
      final hasSession = await repository.hasSession();

      expect(fakeDataSource.hasSessionCalled, isTrue);
      expect(hasSession, isTrue);
    });

    test('requestRegistrationOtp delegates to remoteDataSource', () async {
      final result = await repository.requestRegistrationOtp('+967700000001');

      expect(fakeDataSource.requestRegistrationOtpCalled, isTrue);
      expect(fakeDataSource.capturedOtpPhoneNumber, equals('+967700000001'));
      expect(result, isTrue);
    });

    test('register delegates to remoteDataSource', () async {
      const request = RegisterRequest(
        phoneNumber: '+967700000001',
        password: 'Password123456!',
        otp: '123456',
        referralCode: 'REF123',
      );

      final user = await repository.register(request);

      expect(fakeDataSource.registerCalled, isTrue);
      expect(fakeDataSource.capturedRegisterRequest, equals(request));
      expect(user.id, equals('u-repo-test'));
    });
  });
}
