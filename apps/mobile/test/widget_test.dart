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
import 'package:mobile/features/auth/presentation/pages/login_page.dart';
import 'package:mobile/features/auth/presentation/pages/password_page.dart';
import 'package:mobile/features/auth/presentation/widgets/password_field.dart';
import 'package:mobile/features/home/presentation/pages/home_hub_page.dart';

class FakeAuthRepository implements AuthRepositoryContract {
  bool hasSessionResult = false;
  UserModel? currentUserResult;
  Exception? currentUserException;

  UserModel? loginResult;
  Exception? loginException;
  LoginRequest? capturedLoginRequest;
  Completer<UserModel>? loginCompleter;
  bool loginCalled = false;

  Exception? logoutException;
  bool logoutCalled = false;

  final UserModel testUser = const UserModel(
    id: 'user-widget-test',
    phoneNumberE164: '+967700000001',
    status: 'active',
    referralCode: 'REF12345',
    roles: ['user'],
  );

  @override
  Future<bool> hasSession() async => hasSessionResult;

  @override
  Future<UserModel> getCurrentUser() async {
    if (currentUserException != null) throw currentUserException!;
    return currentUserResult ?? testUser;
  }

  @override
  Future<UserModel> login(LoginRequest request) async {
    loginCalled = true;
    capturedLoginRequest = request;
    if (loginCompleter != null) {
      return loginCompleter!.future;
    }
    if (loginException != null) throw loginException!;
    return loginResult ?? testUser;
  }

  @override
  Future<void> logout() async {
    logoutCalled = true;
    if (logoutException != null) throw logoutException!;
  }

  @override
  Future<bool> requestRegistrationOtp(String phoneNumber) async => true;

  @override
  Future<UserModel> register(RegisterRequest request) async => testUser;
}

void main() {
  group('Two-Step Login & Auth Integration Widget Tests', () {
    late FakeAuthRepository fakeRepo;

    setUp(() {
      fakeRepo = FakeAuthRepository();
    });

    Widget createTestApp({Widget? child}) {
      return ProviderScope(
        overrides: [
          authRepositoryProvider.overrideWithValue(fakeRepo),
        ],
        child: child ?? const ReferralShopApp(),
      );
    }

    testWidgets('1. renders LoginPage with phone field and متابعة button', (tester) async {
      await tester.pumpWidget(createTestApp());
      await tester.pumpAndSettle();

      expect(find.byType(LoginPage), findsOneWidget);
      expect(find.text('تسجيل الدخول'), findsOneWidget);
      expect(find.text('رقم الهاتف'), findsOneWidget);
      expect(find.widgetWithText(FilledButton, 'متابعة'), findsOneWidget);
      expect(find.text('ليس لديك حساب؟'), findsOneWidget);
      expect(find.text('إنشاء حساب'), findsOneWidget);
    });

    testWidgets('2. invalid or empty phone number does not navigate to PasswordPage', (tester) async {
      await tester.pumpWidget(createTestApp());
      await tester.pumpAndSettle();

      // Empty submission
      final continueButton = find.widgetWithText(FilledButton, 'متابعة');
      await tester.tap(continueButton);
      await tester.pumpAndSettle();

      expect(find.text('يرجى إدخال رقم الهاتف'), findsOneWidget);
      expect(find.byType(PasswordPage), findsNothing);

      // Invalid format submission
      final phoneField = find.byType(TextFormField);
      await tester.enterText(phoneField, '12345');
      await tester.tap(continueButton);
      await tester.pumpAndSettle();

      expect(
        find.text('يرجى إدخال رقم هاتف يمني محلي صالح (مثال: 700000001)'),
        findsOneWidget,
      );
      expect(find.byType(PasswordPage), findsNothing);

      // Rejects country code inside local-number field
      await tester.enterText(phoneField, '+967700000001');
      await tester.tap(continueButton);
      await tester.pumpAndSettle();

      expect(
        find.text('أدخل الرقم المحلي فقط بدون رمز الدولة (+967)'),
        findsOneWidget,
      );
      expect(find.byType(PasswordPage), findsNothing);
    });

    testWidgets('3. valid phone number navigates to PasswordPage with user identity displayed', (tester) async {
      await tester.pumpWidget(createTestApp());
      await tester.pumpAndSettle();

      expect(find.text('+967'), findsOneWidget);
      final phoneField = find.byType(TextFormField);
      await tester.enterText(phoneField, '700000001');

      final continueButton = find.widgetWithText(FilledButton, 'متابعة');
      await tester.tap(continueButton);
      await tester.pumpAndSettle();

      // Verify PasswordPage is shown
      expect(find.byType(PasswordPage), findsOneWidget);
      expect(find.text('أدخل كلمة المرور'), findsOneWidget);
      expect(find.text('+967700000001'), findsOneWidget);
      expect(find.text('تعديل'), findsOneWidget);
      expect(find.text('كلمة المرور'), findsOneWidget);
      expect(find.widgetWithText(FilledButton, 'تسجيل الدخول'), findsOneWidget);
      expect(find.text('العودة لتعديل رقم الهاتف'), findsOneWidget);
    });

    testWidgets('4. empty password on PasswordPage displays validation error', (tester) async {
      await tester.pumpWidget(
        createTestApp(
          child: const MaterialApp(
            home: Directionality(
              textDirection: TextDirection.rtl,
              child: PasswordPage(phoneNumber: '+967700000001'),
            ),
          ),
        ),
      );

      final loginButton = find.widgetWithText(FilledButton, 'تسجيل الدخول');
      expect(loginButton, findsOneWidget);

      await tester.tap(loginButton);
      await tester.pumpAndSettle();

      expect(find.text('يرجى إدخال كلمة المرور'), findsOneWidget);
    });

    testWidgets('5. password field show/hide visibility toggle works', (tester) async {
      await tester.pumpWidget(
        createTestApp(
          child: const MaterialApp(
            home: Directionality(
              textDirection: TextDirection.rtl,
              child: PasswordPage(phoneNumber: '+967700000001'),
            ),
          ),
        ),
      );

      final passwordFieldFinder = find.byType(PasswordField);
      expect(passwordFieldFinder, findsOneWidget);

      final visibilityToggle = find.byType(IconButton).first;
      expect(visibilityToggle, findsOneWidget);

      // Initially obscured
      EditableText editable = tester.widget(find.byType(EditableText));
      expect(editable.obscureText, isTrue);

      // Tap toggle to show password
      await tester.tap(visibilityToggle);
      await tester.pump();

      editable = tester.widget(find.byType(EditableText));
      expect(editable.obscureText, isFalse);

      // Tap toggle to hide password again
      await tester.tap(visibilityToggle);
      await tester.pump();

      editable = tester.widget(find.byType(EditableText));
      expect(editable.obscureText, isTrue);
    });

    testWidgets('6. PasswordPage calls controller and displays loading state on login tap', (tester) async {
      final completer = Completer<UserModel>();
      fakeRepo.loginCompleter = completer;

      await tester.pumpWidget(
        createTestApp(
          child: const MaterialApp(
            home: Directionality(
              textDirection: TextDirection.rtl,
              child: PasswordPage(phoneNumber: '+967700000001'),
            ),
          ),
        ),
      );

      final passwordField = find.byType(TextFormField);
      await tester.enterText(passwordField, 'Password123!');

      final loginButton = find.widgetWithText(FilledButton, 'تسجيل الدخول');
      await tester.tap(loginButton);
      await tester.pump();

      // Check CircularProgressIndicator is visible during in-flight loading
      expect(find.byType(CircularProgressIndicator), findsOneWidget);

      // Complete login
      completer.complete(fakeRepo.testUser);
      await tester.pumpAndSettle();

      expect(fakeRepo.loginCalled, isTrue);
      expect(fakeRepo.capturedLoginRequest?.phoneNumber, equals('+967700000001'));
      expect(fakeRepo.capturedLoginRequest?.password, equals('Password123!'));
    });

    testWidgets('7. AuthError on login failure displays localized Arabic SnackBar message', (tester) async {
      fakeRepo.loginException = const UnauthorizedException('رقم الهاتف أو كلمة المرور غير صحيحة.');

      await tester.pumpWidget(
        createTestApp(
          child: const MaterialApp(
            home: Directionality(
              textDirection: TextDirection.rtl,
              child: PasswordPage(phoneNumber: '+967700000001'),
            ),
          ),
        ),
      );

      final passwordField = find.byType(TextFormField);
      await tester.enterText(passwordField, 'WrongPassword');

      final loginButton = find.widgetWithText(FilledButton, 'تسجيل الدخول');
      await tester.tap(loginButton);
      await tester.pumpAndSettle();

      expect(find.text('رقم الهاتف أو كلمة المرور غير صحيحة.'), findsOneWidget);
    });

    testWidgets('8. can navigate back from PasswordPage to LoginPage', (tester) async {
      await tester.pumpWidget(createTestApp());
      await tester.pumpAndSettle();

      final phoneField = find.byType(TextFormField);
      await tester.enterText(phoneField, '700000001');

      await tester.tap(find.widgetWithText(FilledButton, 'متابعة'));
      await tester.pumpAndSettle();
      expect(find.byType(PasswordPage), findsOneWidget);

      // Tap "العودة لتعديل رقم الهاتف"
      final backLink = find.text('العودة لتعديل رقم الهاتف');
      await tester.ensureVisible(backLink);
      await tester.tap(backLink);
      await tester.pumpAndSettle();

      // Should be back on LoginPage with local phone retained and +967 prefix shown
      expect(find.byType(LoginPage), findsOneWidget);
      expect(find.text('+967'), findsOneWidget);
      expect(
        tester.widget<TextFormField>(find.byType(TextFormField)).controller?.text,
        equals('700000001'),
      );
    });

    testWidgets('9. successful login transitions root to AuthenticatedPlaceholderPage', (tester) async {
      fakeRepo.loginResult = fakeRepo.testUser;

      await tester.pumpWidget(createTestApp());
      await tester.pumpAndSettle();

      // Step 1: Phone
      final phoneField = find.byType(TextFormField);
      await tester.enterText(phoneField, '700000001');
      await tester.tap(find.widgetWithText(FilledButton, 'متابعة'));
      await tester.pumpAndSettle();

      // Step 2: Password
      final passwordField = find.byType(TextFormField);
      await tester.enterText(passwordField, 'Password123!');
      await tester.tap(find.widgetWithText(FilledButton, 'تسجيل الدخول'));
      await tester.pumpAndSettle();

      // Verify HomeHubPage is displayed
      expect(find.byType(HomeHubPage), findsOneWidget);
      expect(find.text('حسابي'), findsOneWidget);
      expect(find.text('REF12345'), findsOneWidget);
      expect(find.text('+967700000001'), findsOneWidget);
    });

    testWidgets('10. logging out from HomeHubPage returns to LoginPage', (tester) async {
      // Start with active session
      fakeRepo.hasSessionResult = true;
      fakeRepo.currentUserResult = fakeRepo.testUser;

      await tester.pumpWidget(createTestApp());
      await tester.pumpAndSettle();

      expect(find.byType(HomeHubPage), findsOneWidget);

      // Tap logout
      final logoutButton = find.widgetWithText(OutlinedButton, 'تسجيل الخروج');
      await tester.ensureVisible(logoutButton);
      await tester.pumpAndSettle();
      await tester.tap(logoutButton);
      await tester.pumpAndSettle();

      // Verify back on LoginPage
      expect(find.byType(LoginPage), findsOneWidget);
      expect(fakeRepo.logoutCalled, isTrue);
    });
  });
}
