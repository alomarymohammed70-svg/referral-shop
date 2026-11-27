import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/network/api_exceptions.dart';
import 'package:mobile/features/commissions/data/models/commission_model.dart';

void main() {
  group('CommissionModel Unit Tests', () {
    Map<String, dynamic> buildJson({
      int level = 1,
      String rate = '0.2000',
      String amount = '2000.00',
      String status = 'HELD',
      String? ledgerCreatedAt,
    }) {
      return {
        'id': 'comm-1',
        'orderId': 'ord-1',
        'orderNumber': 'ORD-2026-000044',
        'level': level,
        'rate': rate,
        'amount': amount,
        'eligibleBaseAmount': '10000.00',
        'currency': 'YER',
        'status': status,
        'createdAt': '2026-11-26T18:14:00.000Z',
        'completedAt': '2026-11-26T18:14:00.000Z',
        'eligibleAt': '2026-12-03T18:14:00.000Z',
        'ledgerCreatedAt': ledgerCreatedAt,
      };
    }

    test('parses HELD commission with null ledgerCreatedAt', () {
      final model = CommissionModel.fromJson(buildJson());

      expect(model.status, CommissionStatus.held);
      expect(model.level, 1);
      expect(model.rate, '0.2000');
      expect(model.amount, '2000.00');
      expect(model.eligibleBaseAmount, '10000.00');
      expect(model.currency, 'YER');
      expect(model.ledgerCreatedAt, isNull);
      expect(model.eligibleAt, DateTime.parse('2026-12-03T18:14:00.000Z'));
    });

    test('parses ELIGIBLE L2 and REVERSED L3 commissions with dates', () {
      final l2 = CommissionModel.fromJson(
        buildJson(
          level: 2,
          rate: '0.1000',
          amount: '1000.00',
          status: 'ELIGIBLE',
          ledgerCreatedAt: '2026-12-03T18:14:05.000Z',
        ),
      );
      final l3 = CommissionModel.fromJson(
        buildJson(
          level: 3,
          rate: '0.0500',
          amount: '500.00',
          status: 'REVERSED',
        ),
      );

      expect(l2.status, CommissionStatus.eligible);
      expect(l2.level, 2);
      expect(l2.rate, '0.1000');
      expect(l2.amount, '1000.00');
      expect(l2.ledgerCreatedAt, DateTime.parse('2026-12-03T18:14:05.000Z'));

      expect(l3.status, CommissionStatus.reversed);
      expect(l3.level, 3);
      expect(l3.rate, '0.0500');
      expect(l3.amount, '500.00');
      expect(l3.ledgerCreatedAt, isNull);
    });

    test('handles unknown status without crashing', () {
      final model = CommissionModel.fromJson(
        buildJson(status: 'PENDING_REVIEW_FUTURE'),
      );

      expect(model.status, CommissionStatus.unknown);
      expect(model.rawStatus, 'PENDING_REVIEW_FUTURE');
    });

    test('throws ValidationException on malformed level or missing required fields', () {
      final badLevel = buildJson()..['level'] = '1';
      expect(
        () => CommissionModel.fromJson(badLevel),
        throwsA(isA<ValidationException>()),
      );

      final missingOrderNumber = buildJson()..remove('orderNumber');
      expect(
        () => CommissionModel.fromJson(missingOrderNumber),
        throwsA(isA<ValidationException>()),
      );
    });
  });
}
