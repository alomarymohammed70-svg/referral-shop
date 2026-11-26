import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/auth/presentation/state/registration_state.dart';

void main() {
  group('RegistrationState Unit Tests', () {
    test('initial state has correct defaults', () {
      const state = RegistrationState.initial();

      expect(state.status, equals(RegistrationStatus.initial));
      expect(state.isInitial, isTrue);
      expect(state.isLoading, isFalse);
      expect(state.isSuccess, isFalse);
      expect(state.isError, isFalse);
      expect(state.phoneNumber, isEmpty);
      expect(state.referralCode, isNull);
      expect(state.errorMessage, isNull);
      expect(state.isOtpSent, isFalse);
      expect(state.password, isNull);
      expect(state.otp, isNull);
    });

    test('loading factory sets status to loading with provided parameters', () {
      const state = RegistrationState.loading(
        phoneNumber: '+967700000001',
        referralCode: 'REF123',
        isOtpSent: true,
      );

      expect(state.isLoading, isTrue);
      expect(state.phoneNumber, equals('+967700000001'));
      expect(state.referralCode, equals('REF123'));
      expect(state.isOtpSent, isTrue);
      expect(state.password, isNull);
      expect(state.otp, isNull);
      expect(state.errorMessage, isNull);
    });

    test('otpSent factory sets status to otpSent and isOtpSent=true', () {
      const state = RegistrationState.otpSent(
        phoneNumber: '+967700000001',
        referralCode: 'REF123',
      );

      expect(state.status, equals(RegistrationStatus.otpSent));
      expect(state.isOtpSent, isTrue);
      expect(state.phoneNumber, equals('+967700000001'));
      expect(state.referralCode, equals('REF123'));
      expect(state.password, isNull);
      expect(state.otp, isNull);
    });

    test('success factory sets status to success with password and otp strictly null', () {
      const state = RegistrationState.success(
        phoneNumber: '+967700000001',
        referralCode: 'REF123',
      );

      expect(state.isSuccess, isTrue);
      expect(state.password, isNull);
      expect(state.otp, isNull);
      expect(state.errorMessage, isNull);
    });

    test('error factory sets status to error with provided message', () {
      const state = RegistrationState.error(
        message: 'حدث خطأ ما',
        phoneNumber: '+967700000001',
      );

      expect(state.isError, isTrue);
      expect(state.errorMessage, equals('حدث خطأ ما'));
      expect(state.password, isNull);
      expect(state.otp, isNull);
    });

    test('copyWith updates fields as expected', () {
      const initial = RegistrationState.initial();
      final updated = initial.copyWith(
        status: RegistrationStatus.loading,
        phoneNumber: '+967700000002',
        referralCode: 'REF777',
      );

      expect(updated.status, equals(RegistrationStatus.loading));
      expect(updated.phoneNumber, equals('+967700000002'));
      expect(updated.referralCode, equals('REF777'));
    });

    test('toString never prints password or otp to prevent logging leaks', () {
      const state = RegistrationState(
        status: RegistrationStatus.initial,
        phoneNumber: '+967700000001',
        password: 'HiddenPassword!',
        otp: '999999',
      );

      final str = state.toString();

      expect(str.contains('HiddenPassword!'), isFalse);
      expect(str.contains('999999'), isFalse);
      expect(str.contains('+967700000001'), isTrue);
    });

    test('equality and hashCode match identical states', () {
      const s1 = RegistrationState.initial();
      const s2 = RegistrationState.initial();

      expect(s1, equals(s2));
      expect(s1.hashCode, equals(s2.hashCode));
    });
  });
}
