import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/network/api_exceptions.dart';
import 'package:mobile/features/wallet/data/models/ledger_entry_model.dart';

void main() {
  group('LedgerEntryModel Unit Tests', () {
    test('parses CREDIT commission entry with nullable withdrawalId and adjustmentId', () {
      final entry = LedgerEntryModel.fromJson({
        'id': 'led-1',
        'userId': 'user-1',
        'entryType': 'COMMISSION',
        'direction': 'CREDIT',
        'amount': '2000.00',
        'currency': 'YER',
        'referenceType': 'COMMISSION',
        'referenceId': 'comm-1',
        'commissionId': 'comm-1',
        'withdrawalId': null,
        'adjustmentId': null,
        'description': 'Commission credit',
        'createdAt': '2026-11-26T18:14:00.000Z',
      });

      expect(entry.entryType, LedgerEntryType.commission);
      expect(entry.direction, LedgerDirection.credit);
      expect(entry.amount, '2000.00');
      expect(entry.commissionId, 'comm-1');
      expect(entry.withdrawalId, isNull);
      expect(entry.adjustmentId, isNull);
      expect(entry.createdAt, DateTime.parse('2026-11-26T18:14:00.000Z'));
    });

    test('parses DEBIT withdrawal entry with nullable commissionId and adjustmentId', () {
      final entry = LedgerEntryModel.fromJson({
        'id': 'led-2',
        'userId': 'user-1',
        'entryType': 'WITHDRAWAL',
        'direction': 'DEBIT',
        'amount': '10000.00',
        'currency': 'YER',
        'referenceType': 'WITHDRAWAL',
        'referenceId': 'wd-1',
        'commissionId': null,
        'withdrawalId': 'wd-1',
        'adjustmentId': null,
        'description': 'Withdrawal reservation',
        'createdAt': '2026-11-27T10:00:00.000Z',
      });

      expect(entry.entryType, LedgerEntryType.withdrawal);
      expect(entry.direction, LedgerDirection.debit);
      expect(entry.amount, '10000.00');
      expect(entry.commissionId, isNull);
      expect(entry.withdrawalId, 'wd-1');
      expect(entry.adjustmentId, isNull);
    });

    test('parses ADJUSTMENT entry with adjustmentId and nullable commissionId/withdrawalId', () {
      final entry = LedgerEntryModel.fromJson({
        'id': 'led-3',
        'userId': 'user-1',
        'entryType': 'ADJUSTMENT',
        'direction': 'CREDIT',
        'amount': '500.00',
        'currency': 'YER',
        'referenceType': 'ADJUSTMENT',
        'referenceId': 'adj-1',
        'commissionId': null,
        'withdrawalId': null,
        'adjustmentId': 'adj-1',
        'description': 'Manual credit',
        'createdAt': '2026-11-27T12:00:00.000Z',
      });

      expect(entry.entryType, LedgerEntryType.adjustment);
      expect(entry.adjustmentId, 'adj-1');
      expect(entry.commissionId, isNull);
      expect(entry.withdrawalId, isNull);
    });

    test('handles unknown entryType and direction gracefully without crashing', () {
      final entry = LedgerEntryModel.fromJson({
        'id': 'led-4',
        'userId': 'user-1',
        'entryType': 'BONUS_FUTURE',
        'direction': 'HOLD_FUTURE',
        'amount': '100.00',
        'currency': 'YER',
        'referenceType': 'BONUS_FUTURE',
        'referenceId': 'ref-4',
        'commissionId': null,
        'withdrawalId': null,
        'adjustmentId': null,
        'description': 'Future type',
        'createdAt': '2026-11-27T12:00:00.000Z',
      });

      expect(entry.entryType, LedgerEntryType.unknown);
      expect(entry.rawEntryType, 'BONUS_FUTURE');
      expect(entry.direction, LedgerDirection.unknown);
      expect(entry.rawDirection, 'HOLD_FUTURE');
    });

    test('throws ValidationException when required date or amount is invalid', () {
      expect(
        () => LedgerEntryModel.fromJson({
          'id': 'led-5',
          'userId': 'user-1',
          'entryType': 'COMMISSION',
          'direction': 'CREDIT',
          'amount': '2000.00',
          'currency': 'YER',
          'referenceType': 'COMMISSION',
          'referenceId': 'comm-1',
          'description': 'Invalid date',
          'createdAt': 'not-a-date',
        }),
        throwsA(isA<ValidationException>()),
      );
    });
  });
}
