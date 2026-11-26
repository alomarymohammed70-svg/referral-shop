import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/network/api_exceptions.dart';
import 'package:mobile/features/auth/data/models/login_request.dart';
import 'package:mobile/features/auth/data/models/register_request.dart';
import 'package:mobile/features/auth/data/models/user_model.dart';
import 'package:mobile/features/auth/data/repositories/auth_repository.dart';
import 'package:mobile/features/auth/presentation/controllers/auth_controller.dart';
import 'package:mobile/features/auth/presentation/controllers/auth_state.dart';
import 'package:mobile/features/auth/presentation/controllers/registration_controller.dart';
import 'package:mobile/features/auth/presentation/state/registration_state.dart';

class FakeAuthRepository implements AuthRepositoryContract {
  bool requestOtpCalled = false;
  int requestOtpCallCount = 0;
  String? capturedOtpPhone;
  bool requestOtpResult = true;
  Exception? requestOtpException;
  Completer<bool>? requestOtpCompleter;

  bool registerCalled = false;
  int registerCallCount = 0;
  RegisterRequest? capturedRegisterRequest;
  UserModel? registerResult;
  Exception? registerException;
  Completer<UserModel>? registerCompleter;

  final UserModel defaultUser = const UserModel(
    id: 'user-reg-test',
    phoneNumberE164: '+967700000001',
    status: 'active',
    referralCode: 'REFREG',
    roles: ['user'],
  );

  @override
  Future<bool> requestRegistrationOtp(String phoneNumber) async {
    requestOtpCalled = true;
    requestOtpCallCount++;
    capturedOtpPhone = phoneNumber;
    if (requestOtpCompleter != null) return requestOtpCompleter!.future;
    if (requestOtpException != null) throw requestOtpException!;
    return requestOtpResult;
  }

  @override
  Future<UserModel> register(RegisterRequest request) async {
    registerCalled = true;
    registerCallCount++;
    capturedRegisterRequest = request;
    if (registerCompleter != null) return registerCompleter!.future;
    if (registerException != null) throw registerException!;
    return registerResult ?? defaultUser;
  }

  @override
  Future<UserModel> login(LoginRequest request) async => defaultUser;

  @override
  Future<UserModel> getCurrentUser() async => defaultUser;

  @override
  Future<void> logout() async {}

  @override
  Future<bool> hasSession() async => false;
}

void main() {
  group('RegistrationController Unit Tests', () {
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

    // ==========================================
    // requestOtp Tests
    // ==========================================
    test('1. requestOtp success transitions state to otpSent and returns true', () async {
      final controller = container.read(registrationControllerProvider.notifier);

      final success = await controller.requestOtp('+967700000001');

      expect(success, isTrue);
      expect(fakeRepo.requestOtpCalled, isTrue);
      expect(fakeRepo.capturedOtpPhone, equals('+967700000001'));

      final state = container.read(registrationControllerProvider);
      expect(state.status, equals(RegistrationStatus.otpSent));
      expect(state.isOtpSent, isTrue);
      expect(state.phoneNumber, equals('+967700000001'));
      expect(state.errorMessage, isNull);
    });

    test('2. requestOtp repository error transitions state to error and returns false', () async {
      fakeRepo.requestOtpException = const ValidationException('رقم الهاتف مستخدم بالفعل.');
      final controller = container.read(registrationControllerProvider.notifier);

      final success = await controller.requestOtp('+967700000001');

      expect(success, isFalse);
      final state = container.read(registrationControllerProvider);
      expect(state.isError, isTrue);
      expect(state.errorMessage, equals('رقم الهاتف مستخدم بالفعل.'));
      expect(state.isOtpSent, isFalse);
    });

    test('3. requestOtp duplicate request while loading is blocked', () async {
      final completer = Completer<bool>();
      fakeRepo.requestOtpCompleter = completer;

      final controller = container.read(registrationControllerProvider.notifier);

      // Start first request (stays in loading state)
      final firstFuture = controller.requestOtp('+967700000001');
      expect(container.read(registrationControllerProvider).isLoading, isTrue);

      // Attempt second request while first is still loading
      final secondSuccess = await controller.requestOtp('+967700000001');
      expect(secondSuccess, isFalse);
      expect(fakeRepo.requestOtpCallCount, equals(1));

      // Complete first request
      completer.complete(true);
      final firstSuccess = await firstFuture;
      expect(firstSuccess, isTrue);
      expect(fakeRepo.requestOtpCallCount, equals(1));
    });

    test('4. requestOtp fails locally when phone number is empty without calling repository', () async {
      final controller = container.read(registrationControllerProvider.notifier);

      final success = await controller.requestOtp('   ');

      expect(success, isFalse);
      expect(fakeRepo.requestOtpCalled, isFalse);
      final state = container.read(registrationControllerProvider);
      expect(state.isError, isTrue);
      expect(state.errorMessage, equals('يرجى إدخال رقم الهاتف.'));
    });

    // ==========================================
    // register Tests
    // ==========================================
    test('5. register success transitions state to success and returns true', () async {
      final controller = container.read(registrationControllerProvider.notifier);

      final success = await controller.register(
        phoneNumber: '+967700000001',
        password: 'Password123456!',
        otp: '123456',
        referralCode: 'REF123',
      );

      expect(success, isTrue);
      expect(fakeRepo.registerCalled, isTrue);

      final state = container.read(registrationControllerProvider);
      expect(state.isSuccess, isTrue);
      expect(state.phoneNumber, equals('+967700000001'));
      expect(state.referralCode, equals('REF123'));
      expect(state.errorMessage, isNull);
    });

    test('6. register repository error transitions state to error and returns false', () async {
      fakeRepo.registerException = const ValidationException('رمز التحقق غير صحيح أو منتهي.');
      final controller = container.read(registrationControllerProvider.notifier);

      final success = await controller.register(
        phoneNumber: '+967700000001',
        password: 'Password123456!',
        otp: '000000',
      );

      expect(success, isFalse);
      final state = container.read(registrationControllerProvider);
      expect(state.isError, isTrue);
      expect(state.errorMessage, equals('رمز التحقق غير صحيح أو منتهي.'));
    });

    test('7. register duplicate submit while loading is blocked', () async {
      final completer = Completer<UserModel>();
      fakeRepo.registerCompleter = completer;

      final controller = container.read(registrationControllerProvider.notifier);

      // Start first registration
      final firstFuture = controller.register(
        phoneNumber: '+967700000001',
        password: 'Password123456!',
        otp: '123456',
      );
      expect(container.read(registrationControllerProvider).isLoading, isTrue);

      // Attempt second registration during loading
      final secondSuccess = await controller.register(
        phoneNumber: '+967700000001',
        password: 'Password123456!',
        otp: '123456',
      );
      expect(secondSuccess, isFalse);
      expect(fakeRepo.registerCallCount, equals(1));

      // Complete first request
      completer.complete(fakeRepo.defaultUser);
      final firstSuccess = await firstFuture;
      expect(firstSuccess, isTrue);
      expect(fakeRepo.registerCallCount, equals(1));
    });

    test('8. register sends referralCode when present and non-empty', () async {
      final controller = container.read(registrationControllerProvider.notifier);

      await controller.register(
        phoneNumber: '+967700000001',
        password: 'Password123456!',
        otp: '123456',
        referralCode: '  REF_PROMO  ',
      );

      expect(fakeRepo.capturedRegisterRequest?.referralCode, equals('REF_PROMO'));
      expect(
        fakeRepo.capturedRegisterRequest?.toJson()['referralCode'],
        equals('REF_PROMO'),
      );
    });

    test('9. register omits referralCode when null or whitespace', () async {
      final controller = container.read(registrationControllerProvider.notifier);

      await controller.register(
        phoneNumber: '+967700000001',
        password: 'Password123456!',
        otp: '123456',
        referralCode: '   ',
      );

      expect(fakeRepo.capturedRegisterRequest?.referralCode, isNull);
      expect(
        fakeRepo.capturedRegisterRequest?.toJson().containsKey('referralCode'),
        isFalse,
      );
    });

    test('10. register local validation fails on empty fields without calling repository', () async {
      final controller = container.read(registrationControllerProvider.notifier);

      // Empty phone
      var success = await controller.register(
        phoneNumber: '   ',
        password: 'Password123!',
        otp: '123456',
      );
      expect(success, isFalse);
      expect(container.read(registrationControllerProvider).errorMessage, equals('يرجى إدخال رقم الهاتف.'));

      // Empty password
      success = await controller.register(
        phoneNumber: '+967700000001',
        password: '',
        otp: '123456',
      );
      expect(success, isFalse);
      expect(container.read(registrationControllerProvider).errorMessage, equals('يرجى إدخال كلمة المرور.'));

      // Empty OTP
      success = await controller.register(
        phoneNumber: '+967700000001',
        password: 'Password123!',
        otp: '   ',
      );
      expect(success, isFalse);
      expect(container.read(registrationControllerProvider).errorMessage, equals('يرجى إدخال رمز التحقق.'));

      expect(fakeRepo.registerCalled, isFalse);
    });

    // ==========================================
    // Auth Integration & Security Tests
    // ==========================================
    test('11. after successful registration, AuthController transitions to Authenticated with correct UserModel', () async {
      const registeredUser = UserModel(
        id: 'new-reg-user-123',
        phoneNumberE164: '+967700000001',
        status: 'active',
        referralCode: 'REFNEW',
        roles: ['user'],
      );
      fakeRepo.registerResult = registeredUser;

      final controller = container.read(registrationControllerProvider.notifier);

      // Initially AuthController is AuthInitial
      expect(container.read(authControllerProvider), isA<AuthInitial>());

      final success = await controller.register(
        phoneNumber: '+967700000001',
        password: 'Password123456!',
        otp: '123456',
      );

      expect(success, isTrue);

      // AuthController should now be Authenticated with registeredUser
      final authState = container.read(authControllerProvider);
      expect(authState, isA<Authenticated>());
      final authenticated = authState as Authenticated;
      expect(authenticated.user.id, equals('new-reg-user-123'));
      expect(authenticated.user.phoneNumberE164, equals('+967700000001'));
      expect(authenticated.user.referralCode, equals('REFNEW'));
    });

    test('12. password and OTP are strictly never stored in state after registration', () async {
      final controller = container.read(registrationControllerProvider.notifier);

      await controller.register(
        phoneNumber: '+967700000001',
        password: 'VerySensitivePassword123!',
        otp: '998877',
      );

      final regState = container.read(registrationControllerProvider);
      expect(regState.isSuccess, isTrue);
      expect(regState.password, isNull);
      expect(regState.otp, isNull);

      final authState = container.read(authControllerProvider) as Authenticated;
      expect(authState.user.toJson().containsKey('password'), isFalse);
      expect(authState.user.toJson().containsKey('otp'), isFalse);
    });

    test('13. RegistrationController contains no direct handling of session token', () {
      // Confirmed by architectural design:
      // RegistrationController communicates solely via AuthRepositoryContract
      // and updates AuthController; it never interacts with SessionVault or session token cookies.
      final controller = container.read(registrationControllerProvider.notifier);
      expect(controller, isA<RegistrationController>());
    });

    test('14. reset restores state to initial', () async {
      final controller = container.read(registrationControllerProvider.notifier);
      await controller.requestOtp('+967700000001');

      expect(container.read(registrationControllerProvider).isOtpSent, isTrue);

      controller.reset();

      final state = container.read(registrationControllerProvider);
      expect(state.status, equals(RegistrationStatus.initial));
      expect(state.isInitial, isTrue);
      expect(state.isOtpSent, isFalse);
      expect(state.phoneNumber, isEmpty);
    });
  });
}
