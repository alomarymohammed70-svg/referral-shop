import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/auth/data/models/login_request.dart';

void main() {
  group('LoginRequest Unit Tests', () {
    test('toJson serializes strictly phoneNumber and password', () {
      const request = LoginRequest(
        phoneNumber: '+967700000001',
        password: 'Password123!',
      );

      final json = request.toJson();

      expect(json, equals({
        'phoneNumber': '+967700000001',
        'password': 'Password123!',
      }));
      expect(json.keys, containsAllInOrder(['phoneNumber', 'password']));
      expect(json.keys.length, equals(2));
      expect(json.containsKey('otp'), isFalse);
      expect(json.containsKey('sessionToken'), isFalse);
    });
  });
}
