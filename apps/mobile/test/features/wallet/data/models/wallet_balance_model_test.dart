import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/network/api_exceptions.dart';
import 'package:mobile/features/wallet/data/models/wallet_balance_model.dart';

void main() {
  group('WalletBalanceModel Unit Tests', () {
    test('parses valid response with decimal strings', () {
      final model = WalletBalanceModel.fromJson({
        'userId': 'user-1',
        'currency': 'YER',
        'availableBalance': '3500.00',
        'ledgerDerivedBalance': '3500.00',
        'reconciled': true,
      });

      expect(model.userId, 'user-1');
      expect(model.currency, 'YER');
      expect(model.availableBalance, '3500.00');
      expect(model.ledgerDerivedBalance, '3500.00');
      expect(model.reconciled, isTrue);
    });

    test('accepts "0" and "0.00" without requiring fixed trailing decimals', () {
      final model = WalletBalanceModel.fromJson({
        'userId': 'user-1',
        'currency': 'YER',
        'availableBalance': '0.00',
        'ledgerDerivedBalance': '0',
        'reconciled': true,
      });

      expect(model.availableBalance, '0.00');
      expect(model.ledgerDerivedBalance, '0');
      expect(model.reconciled, isTrue);
    });

    test('throws ValidationException when required field is missing or malformed', () {
      expect(
        () => WalletBalanceModel.fromJson({
          'currency': 'YER',
          'availableBalance': '0.00',
          'ledgerDerivedBalance': '0',
          'reconciled': true,
        }),
        throwsA(isA<ValidationException>()),
      );

      expect(
        () => WalletBalanceModel.fromJson({
          'userId': 'user-1',
          'currency': 'YER',
          'availableBalance': 3500.0,
          'ledgerDerivedBalance': '3500.00',
          'reconciled': true,
        }),
        throwsA(isA<ValidationException>()),
      );

      expect(
        () => WalletBalanceModel.fromJson({
          'userId': 'user-1',
          'currency': 'YER',
          'availableBalance': 'invalid',
          'ledgerDerivedBalance': '0',
          'reconciled': true,
        }),
        throwsA(isA<ValidationException>()),
      );

      expect(
        () => WalletBalanceModel.fromJson({
          'userId': 'user-1',
          'currency': 'YER',
          'availableBalance': '0.00',
          'ledgerDerivedBalance': '0',
          'reconciled': 'true',
        }),
        throwsA(isA<ValidationException>()),
      );
    });
  });
}
