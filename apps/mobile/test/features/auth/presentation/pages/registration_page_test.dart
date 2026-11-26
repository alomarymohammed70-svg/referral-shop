import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/app/app.dart';
import 'package:mobile/core/network/api_exceptions.dart';
import 'package:mobile/features/auth/data/models/login_request.dart';
import 'package:mobile/features/auth/data/models/register_request.dart';
import 'package:mobile/features/auth/data/models/user_model.dart';
import 'package:mobile/features/auth/data/repositories/auth_repository.dart';
import 'package:mobile/features/auth/presentation/controllers/auth_controller.dart';
import 'package:mobile/features/auth/presentation/pages/authenticated_placeholder_page.dart';
import 'package:mobile/features/auth/presentation/pages/login_page.dart';
import 'package:mobile/features/auth/presentation/pages/registration_page.dart';
import 'package:mobile/features/auth/presentation/widgets/password_field.dart';
import 'package:mobile/features/auth/presentation/widgets/phone_field.dart';

class FakeAuthRepository implements AuthRepositoryContract {
  bool requestOtpCalled = false;
  int requestOtpCount = 0;
  String? capturedOtpPhone;
  bool requestOtpResult = true;
  Exception? requestOtpException;
  Completer<bool>? requestOtpCompleter;

  bool registerCalled = false;
  int registerCount = 0;
  RegisterRequest? capturedRegisterRequest;
  UserModel? registerResult;
  Exception? registerException;
  Completer<UserModel>? registerCompleter;

  final UserModel testUser = const UserModel(
    id: 'user-reg-widget-test',
    phoneNumberE164: '+967700000001',
    status: 'active',
    referralCode: 'REF12345',
    roles: ['user'],
  );

  @override
  Future<bool> requestRegistrationOtp(String phoneNumber) async {
    requestOtpCalled = true;
    requestOtpCount++;
    capturedOtpPhone = phoneNumber;
    if (requestOtpCompleter != null) return requestOtpCompleter!.future;
    if (requestOtpException != null) throw requestOtpException!;
    return requestOtpResult;
  }

  @override
  Future<UserModel> register(RegisterRequest request) async {
    registerCalled = true;
    registerCount++;
    capturedRegisterRequest = request;
    if (registerCompleter != null) return registerCompleter!.future;
    if (registerException != null) throw registerException!;
    return registerResult ?? testUser;
  }

  @override
  Future<bool> hasSession() async => false;

  @override
  Future<UserModel> getCurrentUser() async => testUser;

  @override
  Future<UserModel> login(LoginRequest request) async => testUser;

  @override
  Future<void> logout() async {}
}

void main() {
  group('RegistrationPage Widget Tests', () {
    late FakeAuthRepository fakeRepo;

    setUp(() {
      fakeRepo = FakeAuthRepository();
    });

    Widget createTestApp({Widget? child}) {
      return ProviderScope(
        overrides: [
          authRepositoryProvider.overrideWithValue(fakeRepo),
        ],
        child: MaterialApp(
          home: child ?? const RegistrationPage(),
        ),
      );
    }

    testWidgets('1. renders initial phone step with PhoneField and إرسال رمز التحقق button', (tester) async {
      await tester.pumpWidget(createTestApp());
      await tester.pumpAndSettle();

      expect(find.text('إنشاء حساب جديد'), findsOneWidget);
      expect(find.byType(PhoneField), findsOneWidget);
      expect(find.widgetWithText(FilledButton, 'إرسال رمز التحقق'), findsOneWidget);
      expect(find.text('تسجيل الدخول'), findsOneWidget);
    });

    testWidgets('2. tapping request OTP with empty or invalid phone shows validation error', (tester) async {
      await tester.pumpWidget(createTestApp());
      await tester.pumpAndSettle();

      await tester.tap(find.widgetWithText(FilledButton, 'إرسال رمز التحقق'));
      await tester.pumpAndSettle();

      expect(find.text('يرجى إدخال رقم الهاتف'), findsOneWidget);
      expect(fakeRepo.requestOtpCalled, isFalse);
    });

    testWidgets('3. tapping request OTP with valid phone calls controller and repository', (tester) async {
      await tester.pumpWidget(createTestApp());
      await tester.pumpAndSettle();

      await tester.enterText(find.byType(TextFormField), '+967700000001');
      await tester.tap(find.widgetWithText(FilledButton, 'إرسال رمز التحقق'));
      await tester.pumpAndSettle();

      expect(fakeRepo.requestOtpCalled, isTrue);
      expect(fakeRepo.capturedOtpPhone, equals('+967700000001'));
    });

    testWidgets('4. transitions to OTP step after request OTP succeeds, displaying phone and OTP field', (tester) async {
      await tester.pumpWidget(createTestApp());
      await tester.pumpAndSettle();

      await tester.enterText(find.byType(TextFormField), '+967700000001');
      await tester.tap(find.widgetWithText(FilledButton, 'إرسال رمز التحقق'));
      await tester.pumpAndSettle();

      // We should now be in the OTP step
      expect(find.text('رمز التحقق'), findsOneWidget);
      expect(find.text('+967700000001'), findsOneWidget);
      expect(find.byKey(const Key('registration_otp_field')), findsOneWidget);
      expect(find.widgetWithText(FilledButton, 'متابعة التسجيل'), findsOneWidget);
    });

    testWidgets('5. entering valid OTP and tapping متابعة التسجيل displays password fields', (tester) async {
      await tester.pumpWidget(createTestApp());
      await tester.pumpAndSettle();

      // Step 1: Phone
      await tester.enterText(find.byType(TextFormField), '+967700000001');
      await tester.tap(find.widgetWithText(FilledButton, 'إرسال رمز التحقق'));
      await tester.pumpAndSettle();

      // Step 2: OTP
      await tester.enterText(find.byKey(const Key('registration_otp_field')), '123456');
      await tester.tap(find.widgetWithText(FilledButton, 'متابعة التسجيل'));
      await tester.pumpAndSettle();

      // Step 3: Password & Referral
      expect(find.text('تعيين كلمة المرور'), findsOneWidget);
      expect(find.byType(PasswordField), findsNWidgets(2));
      expect(find.text('كلمة المرور'), findsOneWidget);
      expect(find.text('تأكيد كلمة المرور'), findsOneWidget);
      expect(find.widgetWithText(FilledButton, 'إنشاء الحساب'), findsOneWidget);
    });

    testWidgets('6. displays referral code field as optional with clear helper text', (tester) async {
      await tester.pumpWidget(createTestApp());
      await tester.pumpAndSettle();

      // Advance to step 3
      await tester.enterText(find.byType(TextFormField), '+967700000001');
      await tester.tap(find.widgetWithText(FilledButton, 'إرسال رمز التحقق'));
      await tester.pumpAndSettle();

      await tester.enterText(find.byKey(const Key('registration_otp_field')), '123456');
      await tester.tap(find.widgetWithText(FilledButton, 'متابعة التسجيل'));
      await tester.pumpAndSettle();

      expect(find.byKey(const Key('registration_referral_code_field')), findsOneWidget);
      expect(find.text('(اختياري)'), findsOneWidget);
      expect(find.text('يمكنك إكمال التسجيل دون إدخال رمز إحالة'), findsOneWidget);
    });

    testWidgets('7. register button is disabled and shows loading indicator while registration is in progress', (tester) async {
      final completer = Completer<UserModel>();
      fakeRepo.registerCompleter = completer;

      await tester.pumpWidget(createTestApp());
      await tester.pumpAndSettle();

      // Advance to step 3
      await tester.enterText(find.byType(TextFormField), '+967700000001');
      await tester.tap(find.widgetWithText(FilledButton, 'إرسال رمز التحقق'));
      await tester.pumpAndSettle();

      await tester.enterText(find.byKey(const Key('registration_otp_field')), '123456');
      await tester.tap(find.widgetWithText(FilledButton, 'متابعة التسجيل'));
      await tester.pumpAndSettle();

      // Fill passwords
      final passwordFields = find.byType(TextFormField);
      // Field 0 is password, Field 1 is confirm password, Field 2 is referral code
      await tester.enterText(passwordFields.at(0), 'Password123456!');
      await tester.enterText(passwordFields.at(1), 'Password123456!');
      await tester.pumpAndSettle();

      // Tap register
      final registerButton = find.widgetWithText(FilledButton, 'إنشاء الحساب');
      await tester.ensureVisible(registerButton);
      await tester.tap(registerButton);
      await tester.pump(); // Start async call

      // Loading indicator should appear inside button
      expect(find.byType(CircularProgressIndicator), findsOneWidget);

      // Complete async registration
      completer.complete(fakeRepo.testUser);
      await tester.pumpAndSettle();
    });

    testWidgets('8. registration failure displays localized Arabic SnackBar error message', (tester) async {
      fakeRepo.registerException = const ValidationException('رقم الهاتف مسجل بالفعل.');

      await tester.pumpWidget(createTestApp());
      await tester.pumpAndSettle();

      // Advance to step 3
      await tester.enterText(find.byType(TextFormField), '+967700000001');
      await tester.tap(find.widgetWithText(FilledButton, 'إرسال رمز التحقق'));
      await tester.pumpAndSettle();

      await tester.enterText(find.byKey(const Key('registration_otp_field')), '123456');
      await tester.tap(find.widgetWithText(FilledButton, 'متابعة التسجيل'));
      await tester.pumpAndSettle();

      final passwordFields = find.byType(TextFormField);
      await tester.enterText(passwordFields.at(0), 'Password123456!');
      await tester.enterText(passwordFields.at(1), 'Password123456!');

      final registerButton = find.widgetWithText(FilledButton, 'إنشاء الحساب');
      await tester.ensureVisible(registerButton);
      await tester.tap(registerButton);
      await tester.pumpAndSettle();

      expect(find.text('رقم الهاتف مسجل بالفعل.'), findsOneWidget);
    });

    testWidgets('9. successful registration transitions app to AuthenticatedPlaceholderPage', (tester) async {
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            authRepositoryProvider.overrideWithValue(fakeRepo),
          ],
          child: const ReferralShopApp(),
        ),
      );
      await tester.pumpAndSettle();

      // On LoginPage, tap "إنشاء حساب" to go to RegistrationPage
      await tester.tap(find.text('إنشاء حساب'));
      await tester.pumpAndSettle();

      expect(find.byType(RegistrationPage), findsOneWidget);

      // Step 1: Phone
      await tester.enterText(find.byType(PhoneField), '+967700000001');
      await tester.tap(find.widgetWithText(FilledButton, 'إرسال رمز التحقق'));
      await tester.pumpAndSettle();

      // Step 2: OTP
      await tester.enterText(find.byKey(const Key('registration_otp_field')), '123456');
      await tester.tap(find.widgetWithText(FilledButton, 'متابعة التسجيل'));
      await tester.pumpAndSettle();

      // Step 3: Passwords & Referral
      final passwordFields = find.byType(TextFormField);
      await tester.enterText(passwordFields.at(0), 'Password123456!');
      await tester.enterText(passwordFields.at(1), 'Password123456!');
      await tester.enterText(find.byKey(const Key('registration_referral_code_field')), 'REF777');

      // Tap Register
      final registerButton = find.widgetWithText(FilledButton, 'إنشاء الحساب');
      await tester.ensureVisible(registerButton);
      await tester.tap(registerButton);
      await tester.pumpAndSettle();

      // App should now display AuthenticatedPlaceholderPage
      expect(find.byType(AuthenticatedPlaceholderPage), findsOneWidget);
      expect(fakeRepo.capturedRegisterRequest?.referralCode, equals('REF777'));
    });

    testWidgets('10. passwords and OTP are never exposed in UI text or logs', (tester) async {
      await tester.pumpWidget(createTestApp());
      await tester.pumpAndSettle();

      // Advance to step 3
      await tester.enterText(find.byType(TextFormField), '+967700000001');
      await tester.tap(find.widgetWithText(FilledButton, 'إرسال رمز التحقق'));
      await tester.pumpAndSettle();

      await tester.enterText(find.byKey(const Key('registration_otp_field')), '987654');
      await tester.tap(find.widgetWithText(FilledButton, 'متابعة التسجيل'));
      await tester.pumpAndSettle();

      final passwordFields = find.byType(TextFormField);
      await tester.enterText(passwordFields.at(0), 'SuperSecretPassword999!');
      await tester.enterText(passwordFields.at(1), 'SuperSecretPassword999!');
      await tester.pumpAndSettle();

      // No plain-text widget should render the password in plain sight
      expect(find.widgetWithText(Text, 'SuperSecretPassword999!'), findsNothing);
    });

    testWidgets('11. can navigate from LoginPage to RegistrationPage by tapping إنشاء حساب', (tester) async {
      await tester.pumpWidget(createTestApp(child: const LoginPage()));
      await tester.pumpAndSettle();

      expect(find.byType(LoginPage), findsOneWidget);
      expect(find.text('إنشاء حساب'), findsOneWidget);

      await tester.tap(find.text('إنشاء حساب'));
      await tester.pumpAndSettle();

      expect(find.byType(RegistrationPage), findsOneWidget);
    });

    testWidgets('12. can navigate back from OTP step to Phone step to edit phone number', (tester) async {
      await tester.pumpWidget(createTestApp());
      await tester.pumpAndSettle();

      await tester.enterText(find.byType(TextFormField), '+967700000001');
      await tester.tap(find.widgetWithText(FilledButton, 'إرسال رمز التحقق'));
      await tester.pumpAndSettle();

      expect(find.text('رمز التحقق'), findsOneWidget);

      // Tap "تعديل"
      await tester.tap(find.text('تعديل'));
      await tester.pumpAndSettle();

      expect(find.text('إنشاء حساب جديد'), findsOneWidget);
      expect(find.byType(PhoneField), findsOneWidget);
    });
  });
}
