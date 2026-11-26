import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/auth/data/models/register_request.dart';

void main() {
  group('RegisterRequest Unit Tests', () {
    test('toJson serializes all required fields without referralCode when null', () {
      const request = RegisterRequest(
        phoneNumber: '+967700000001',
        password: 'Password123456!',
        otp: '123456',
      );

      final json = request.toJson();

      expect(
        json,
        equals({
          'phoneNumber': '+967700000001',
          'password': 'Password123456!',
          'otp': '123456',
        }),
      );
      expect(json.containsKey('referralCode'), isFalse);
    });

    test('toJson includes referralCode when non-null and non-empty', () {
      const request = RegisterRequest(
        phoneNumber: '+967700000001',
        password: 'Password123456!',
        otp: '123456',
        referralCode: 'REF12345',
      );

      final json = request.toJson();

      expect(
        json,
        equals({
          'phoneNumber': '+967700000001',
          'password': 'Password123456!',
          'otp': '123456',
          'referralCode': 'REF12345',
        }),
      );
    });

    test('toJson trims and omits referralCode when whitespace only', () {
      const request = RegisterRequest(
        phoneNumber: '+967700000001',
        password: 'Password123456!',
        otp: '123456',
        referralCode: '   ',
      );

      final json = request.toJson();

      expect(json.containsKey('referralCode'), isFalse);
    });

    test('equality and hashCode work as expected', () {
      const req1 = RegisterRequest(
        phoneNumber: '+967700000001',
        password: 'Password123456!',
        otp: '123456',
        referralCode: 'REF123',
      );
      const req2 = RegisterRequest(
        phoneNumber: '+967700000001',
        password: 'Password123456!',
        otp: '123456',
        referralCode: 'REF123',
      );
      const req3 = RegisterRequest(
        phoneNumber: '+967700000002',
        password: 'Password123456!',
        otp: '123456',
        referralCode: 'REF123',
      );

      expect(req1, equals(req2));
      expect(req1.hashCode, equals(req2.hashCode));
      expect(req1 == req3, isFalse);
    });
  });
}
