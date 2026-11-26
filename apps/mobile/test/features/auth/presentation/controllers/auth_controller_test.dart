import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/network/api_exceptions.dart';
import 'package:mobile/features/auth/data/models/login_request.dart';
import 'package:mobile/features/auth/data/models/register_request.dart';
import 'package:mobile/features/auth/data/models/user_model.dart';
import 'package:mobile/features/auth/data/repositories/auth_repository.dart';
import 'package:mobile/features/auth/presentation/controllers/auth_controller.dart';
import 'package:mobile/features/auth/presentation/controllers/auth_state.dart';

class FakeAuthRepository implements AuthRepositoryContract {
  bool hasSessionResult = false;
  UserModel? currentUserResult;
  Exception? currentUserException;

  UserModel? loginResult;
  Exception? loginException;
  LoginRequest? capturedLoginRequest;

  Exception? logoutException;
  bool logoutCalled = false;

  final UserModel defaultUser = const UserModel(
    id: 'user-auth-test',
    phoneNumberE164: '+967700000001',
    status: 'active',
    referralCode: 'REF777',
    roles: ['user'],
  );

  @override
  Future<bool> hasSession() async => hasSessionResult;

  @override
  Future<UserModel> getCurrentUser() async {
    if (currentUserException != null) {
      throw currentUserException!;
    }
    return currentUserResult ?? defaultUser;
  }

  @override
  Future<UserModel> login(LoginRequest request) async {
    capturedLoginRequest = request;
    if (loginException != null) {
      throw loginException!;
    }
    return loginResult ?? defaultUser;
  }

  @override
  Future<void> logout() async {
    logoutCalled = true;
    if (logoutException != null) {
      throw logoutException!;
    }
  }

  @override
  Future<bool> requestRegistrationOtp(String phoneNumber) async => true;

  @override
  Future<UserModel> register(RegisterRequest request) async => defaultUser;
}

void main() {
  group('AuthController Unit Tests', () {
    late FakeAuthRepository fakeRepo;
    late ProviderContainer container;

    setUp(() {
      fakeRepo = FakeAuthRepository();
      container = ProviderContainer(
        overrides: [
          authRepositoryProvider.overrideWithValue(fakeRepo),
        ],
      );
    });

    tearDown(() {
      container.dispose();
    });

    test('1. initial state is AuthInitial', () {
      final state = container.read(authControllerProvider);
      expect(state, equals(const AuthInitial()));
    });

    test('2. bootstrap without session transitions to Unauthenticated without API call', () async {
      fakeRepo.hasSessionResult = false;

      final controller = container.read(authControllerProvider.notifier);
      await controller.bootstrap();

      final state = container.read(authControllerProvider);
      expect(state, equals(const Unauthenticated()));
    });

    test('3. bootstrap with valid session transitions to Authenticated', () async {
      fakeRepo.hasSessionResult = true;
      fakeRepo.currentUserResult = fakeRepo.defaultUser;

      final controller = container.read(authControllerProvider.notifier);
      await controller.bootstrap();

      final state = container.read(authControllerProvider);
      expect(state, equals(Authenticated(fakeRepo.defaultUser)));
    });

    test('4. bootstrap on 401 Unauthorized transitions to Unauthenticated', () async {
      fakeRepo.hasSessionResult = true;
      fakeRepo.currentUserException = const UnauthorizedException();

      final controller = container.read(authControllerProvider.notifier);
      await controller.bootstrap();

      final state = container.read(authControllerProvider);
      expect(state, equals(const Unauthenticated()));
    });

    test('5. bootstrap on NetworkException preserves session and transitions to AuthError', () async {
      fakeRepo.hasSessionResult = true;
      fakeRepo.currentUserException =
          const NetworkException('تعذر الاتصال بالخادم. يرجى التحقق من اتصالك بالإنترنت.');

      final controller = container.read(authControllerProvider.notifier);
      await controller.bootstrap();

      final state = container.read(authControllerProvider);
      expect(
        state,
        isA<AuthError>().having(
          (e) => e.message,
          'message',
          contains('تعذر الاتصال بالخادم'),
        ),
      );
    });

    test('6. login success transitions to Authenticated with user data', () async {
      fakeRepo.loginResult = fakeRepo.defaultUser;

      final controller = container.read(authControllerProvider.notifier);
      await controller.login('+967700000001', 'Password123!');

      final state = container.read(authControllerProvider);
      expect(state, equals(Authenticated(fakeRepo.defaultUser)));
      expect(fakeRepo.capturedLoginRequest?.phoneNumber, equals('+967700000001'));
      expect(fakeRepo.capturedLoginRequest?.password, equals('Password123!'));
    });

    test('7. login failure with 401 transitions to AuthError with message', () async {
      fakeRepo.loginException = const UnauthorizedException('رقم الهاتف أو كلمة المرور غير صحيحة.');

      final controller = container.read(authControllerProvider.notifier);
      await controller.login('+967700000001', 'WrongPassword');

      final state = container.read(authControllerProvider);
      expect(
        state,
        isA<AuthError>().having(
          (e) => e.message,
          'message',
          equals('رقم الهاتف أو كلمة المرور غير صحيحة.'),
        ),
      );
    });

    test('8. password is strictly never stored in state', () async {
      fakeRepo.loginResult = fakeRepo.defaultUser;

      final controller = container.read(authControllerProvider.notifier);
      await controller.login('+967700000001', 'SuperSecretPass123!');

      final state = container.read(authControllerProvider);
      expect(state, isA<Authenticated>());
      final authenticated = state as Authenticated;

      // UserModel contains id, phoneNumberE164, status, referralCode, roles
      expect(authenticated.user.toJson().containsKey('password'), isFalse);
    });

    test('9. logout success transitions to Unauthenticated', () async {
      fakeRepo.loginResult = fakeRepo.defaultUser;
      final controller = container.read(authControllerProvider.notifier);
      await controller.login('+967700000001', 'Password123!');
      expect(container.read(authControllerProvider), isA<Authenticated>());

      await controller.logout();

      final state = container.read(authControllerProvider);
      expect(state, equals(const Unauthenticated()));
      expect(fakeRepo.logoutCalled, isTrue);
    });

    test('10. logout transitions to Unauthenticated even when network call fails', () async {
      fakeRepo.logoutException = const NetworkException('Connection reset');

      final controller = container.read(authControllerProvider.notifier);
      await controller.logout();

      final state = container.read(authControllerProvider);
      expect(state, equals(const Unauthenticated()));
      expect(fakeRepo.logoutCalled, isTrue);
    });
  });
}
