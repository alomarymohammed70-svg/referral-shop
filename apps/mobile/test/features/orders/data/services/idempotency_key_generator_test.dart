import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/orders/data/services/idempotency_key_generator.dart';

void main() {
  group('IdempotencyKeyGenerator Unit Tests', () {
    test('1. generates a valid RFC 4122 v4 UUID format', () {
      final key = IdempotencyKeyGenerator.generate();

      // RFC 4122 v4 format regex: 8-4-4-4-12 hex characters with version 4
      final uuidRegex = RegExp(
        r'^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$',
      );

      expect(uuidRegex.hasMatch(key), isTrue);
    });

    test('2. key is non-empty and strictly <= 128 characters', () {
      final key = IdempotencyKeyGenerator.generate();

      expect(key.isNotEmpty, isTrue);
      expect(key.length, equals(36));
      expect(key.length, lessThanOrEqualTo(128));
      expect(key.trim(), equals(key));
    });

    test('3. generates distinct keys across successive calls', () {
      final keys = <String>{};
      for (var i = 0; i < 50; i++) {
        final key = IdempotencyKeyGenerator.generate();
        expect(keys.contains(key), isFalse);
        keys.add(key);
      }
      expect(keys.length, equals(50));
    });
  });
}
