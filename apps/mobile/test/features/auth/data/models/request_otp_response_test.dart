import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/auth/data/models/request_otp_response.dart';

void main() {
  group('RequestOtpResponse Unit Tests', () {
    test('fromJson parses valid accepted: true response', () {
      final json = {'accepted': true};

      final response = RequestOtpResponse.fromJson(json);

      expect(response.accepted, isTrue);
    });

    test('fromJson parses valid accepted: false response', () {
      final json = {'accepted': false};

      final response = RequestOtpResponse.fromJson(json);

      expect(response.accepted, isFalse);
    });

    test('fromJson throws FormatException when accepted is missing', () {
      final json = <String, dynamic>{};

      expect(
        () => RequestOtpResponse.fromJson(json),
        throwsA(isA<FormatException>()),
      );
    });

    test('fromJson throws FormatException when accepted is a String instead of bool', () {
      final json = {'accepted': 'true'};

      expect(
        () => RequestOtpResponse.fromJson(json),
        throwsA(isA<FormatException>()),
      );
    });

    test('fromJson throws FormatException when accepted is an integer', () {
      final json = {'accepted': 1};

      expect(
        () => RequestOtpResponse.fromJson(json),
        throwsA(isA<FormatException>()),
      );
    });

    test('toJson serializes accepted field correctly', () {
      const response = RequestOtpResponse(accepted: true);

      expect(response.toJson(), equals({'accepted': true}));
    });

    test('equality and hashCode work as expected', () {
      const res1 = RequestOtpResponse(accepted: true);
      const res2 = RequestOtpResponse(accepted: true);
      const res3 = RequestOtpResponse(accepted: false);

      expect(res1, equals(res2));
      expect(res1.hashCode, equals(res2.hashCode));
      expect(res1 == res3, isFalse);
    });
  });
}
