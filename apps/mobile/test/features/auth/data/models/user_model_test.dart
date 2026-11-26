import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/auth/data/models/user_model.dart';

void main() {
  group('UserModel Unit Tests', () {
    test('fromJson parses complete backend contract payload', () {
      final json = {
        'id': 'usr-12345-uuid',
        'phoneNumberE164': '+967700000001',
        'phoneVerifiedAt': '2026-02-01T12:00:00.000Z',
        'status': 'active',
        'referralCode': 'REF12345',
        'referredByUserId': null,
        'roles': ['user'],
      };

      final user = UserModel.fromJson(json);

      expect(user.id, equals('usr-12345-uuid'));
      expect(user.phoneNumberE164, equals('+967700000001'));
      expect(user.phoneVerifiedAt, equals(DateTime.parse('2026-02-01T12:00:00.000Z')));
      expect(user.status, equals('active'));
      expect(user.referralCode, equals('REF12345'));
      expect(user.referredByUserId, isNull);
      expect(user.roles, equals(['user']));
    });

    test('fromJson correctly handles null or absent phoneVerifiedAt', () {
      final jsonNull = {
        'id': 'usr-null-verify',
        'phoneNumberE164': '+967711111111',
        'phoneVerifiedAt': null,
        'status': 'pending',
        'referralCode': 'REF999',
        'referredByUserId': 'ref-parent-id',
        'roles': ['user', 'order_employee'],
      };

      final user = UserModel.fromJson(jsonNull);

      expect(user.phoneVerifiedAt, isNull);
      expect(user.referredByUserId, equals('ref-parent-id'));
      expect(user.roles, equals(['user', 'order_employee']));
    });

    test('toJson serializes correctly to map', () {
      final user = UserModel(
        id: 'usr-serial-test',
        phoneNumberE164: '+967722222222',
        phoneVerifiedAt: DateTime.parse('2026-01-15T08:30:00.000Z'),
        status: 'active',
        referralCode: 'REFSUM',
        referredByUserId: null,
        roles: const ['user'],
      );

      final json = user.toJson();

      expect(json['id'], equals('usr-serial-test'));
      expect(json['phoneNumberE164'], equals('+967722222222'));
      expect(json['phoneVerifiedAt'], equals('2026-01-15T08:30:00.000Z'));
      expect(json['status'], equals('active'));
      expect(json['referralCode'], equals('REFSUM'));
      expect(json['referredByUserId'], isNull);
      expect(json['roles'], equals(['user']));
    });

    test('equality and hashCode work as expected', () {
      final user1 = UserModel(
        id: 'u1',
        phoneNumberE164: '+967700000001',
        phoneVerifiedAt: DateTime.parse('2026-01-01T00:00:00.000Z'),
        status: 'active',
        referralCode: 'REF1',
        referredByUserId: null,
        roles: const ['user'],
      );

      final user2 = UserModel(
        id: 'u1',
        phoneNumberE164: '+967700000001',
        phoneVerifiedAt: DateTime.parse('2026-01-01T00:00:00.000Z'),
        status: 'active',
        referralCode: 'REF1',
        referredByUserId: null,
        roles: const ['user'],
      );

      expect(user1, equals(user2));
      expect(user1.hashCode, equals(user2.hashCode));
    });
  });
}
