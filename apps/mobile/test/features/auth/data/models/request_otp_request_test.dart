import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/auth/data/models/request_otp_request.dart';

void main() {
  group('RequestOtpRequest Unit Tests', () {
    test('toJson serializes phoneNumber accurately', () {
      const request = RequestOtpRequest(
        phoneNumber: '+967700000001',
      );

      final json = request.toJson();

      expect(
        json,
        equals({
          'phoneNumber': '+967700000001',
        }),
      );
    });

    test('equality and hashCode match identical instances', () {
      const req1 = RequestOtpRequest(phoneNumber: '+967700000001');
      const req2 = RequestOtpRequest(phoneNumber: '+967700000001');
      const req3 = RequestOtpRequest(phoneNumber: '+967700000002');

      expect(req1, equals(req2));
      expect(req1.hashCode, equals(req2.hashCode));
      expect(req1 == req3, isFalse);
    });
  });
}
