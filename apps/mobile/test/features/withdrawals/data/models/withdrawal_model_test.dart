import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/network/api_exceptions.dart';
import 'package:mobile/features/withdrawals/data/models/create_withdrawal_request.dart';
import 'package:mobile/features/withdrawals/data/models/withdrawal_model.dart';

void main() {
  group('WithdrawalModel & CreateWithdrawalRequest Unit Tests', () {
    Map<String, dynamic> fullJson({
      String method = 'BANK_TRANSFER',
      String status = 'TRANSFERRED',
      bool withNullableTimestamps = true,
    }) {
      return {
        'id': 'wd-1',
        'withdrawalNumber': 'WD-ABC123',
        'userId': 'user-1',
        'phoneNumber': '+967700000001',
        'amount': '10000.00',
        'currency': 'YER',
        'fee': '0.00',
        'netAmount': '10000.00',
        'method': method,
        'payoutDetailsSnapshot': {
          'bankName': 'Al-Kuraimi',
          'accountHolderName': 'Ali',
          'accountNumber': '123456',
        },
        'status': status,
        'idempotencyKey': 'idem-wd-1',
        'requestedAt': '2026-11-27T10:00:00.000Z',
        'approvedAt':
            withNullableTimestamps ? '2026-11-27T11:00:00.000Z' : null,
        'rejectedAt': null,
        'transferredAt':
            withNullableTimestamps ? '2026-11-27T12:00:00.000Z' : null,
        'failedAt': null,
        'approvedBy': withNullableTimestamps ? 'admin-1' : null,
        'rejectedBy': null,
        'transferredBy': withNullableTimestamps ? 'admin-1' : null,
        'transferReference': withNullableTimestamps ? 'TX-999' : null,
        'failureReason': null,
        'rejectionReason': null,
      };
    }

    test('parses complete response with String monetary fields and snapshot', () {
      final model = WithdrawalModel.fromJson(fullJson());

      expect(model.id, 'wd-1');
      expect(model.withdrawalNumber, 'WD-ABC123');
      expect(model.userId, 'user-1');
      expect(model.phoneNumber, '+967700000001');
      expect(model.amount, isA<String>());
      expect(model.amount, '10000.00');
      expect(model.fee, '0.00');
      expect(model.netAmount, '10000.00');
      expect(model.currency, 'YER');
      expect(model.method, WithdrawalMethod.bankTransfer);
      expect(model.status, WithdrawalStatus.transferred);
      expect(model.payoutDetailsSnapshot['bankName'], 'Al-Kuraimi');
      expect(model.approvedAt, DateTime.parse('2026-11-27T11:00:00.000Z'));
      expect(model.transferredAt, DateTime.parse('2026-11-27T12:00:00.000Z'));
      expect(model.transferReference, 'TX-999');
    });

    test('parses nullable timestamps and optional fields as null', () {
      final model = WithdrawalModel.fromJson(
        fullJson(status: 'PENDING', withNullableTimestamps: false)
          ..remove('phoneNumber'),
      );

      expect(model.phoneNumber, isNull);
      expect(model.approvedAt, isNull);
      expect(model.rejectedAt, isNull);
      expect(model.transferredAt, isNull);
      expect(model.failedAt, isNull);
      expect(model.approvedBy, isNull);
      expect(model.rejectedBy, isNull);
      expect(model.transferredBy, isNull);
      expect(model.transferReference, isNull);
      expect(model.failureReason, isNull);
      expect(model.rejectionReason, isNull);
    });

    test('maps all WithdrawalMethod and WithdrawalStatus enum values', () {
      expect(
        WithdrawalModel.fromJson(fullJson(method: 'BANK_TRANSFER')).method,
        WithdrawalMethod.bankTransfer,
      );
      expect(
        WithdrawalModel.fromJson(fullJson(method: 'EXCHANGE')).method,
        WithdrawalMethod.exchange,
      );
      expect(
        WithdrawalModel.fromJson(fullJson(method: 'E_WALLET')).method,
        WithdrawalMethod.eWallet,
      );

      for (final pair in [
        ('PENDING', WithdrawalStatus.pending),
        ('APPROVED', WithdrawalStatus.approved),
        ('REJECTED', WithdrawalStatus.rejected),
        ('TRANSFERRED', WithdrawalStatus.transferred),
        ('FAILED', WithdrawalStatus.failed),
      ]) {
        expect(
          WithdrawalModel.fromJson(fullJson(status: pair.$1)).status,
          pair.$2,
        );
      }
    });

    test('unknown method/status falls back safely without crashing', () {
      final model = WithdrawalModel.fromJson(
        fullJson(method: 'CRYPTO_FUTURE', status: 'ON_HOLD_FUTURE'),
      );

      expect(model.method, WithdrawalMethod.unknown);
      expect(model.rawMethod, 'CRYPTO_FUTURE');
      expect(model.status, WithdrawalStatus.unknown);
      expect(model.rawStatus, 'ON_HOLD_FUTURE');
    });

    test('throws ValidationException on missing or malformed required fields', () {
      final missingNumber = fullJson()..remove('withdrawalNumber');
      expect(
        () => WithdrawalModel.fromJson(missingNumber),
        throwsA(isA<ValidationException>()),
      );

      final numericAmount = fullJson()..['amount'] = 10000.0;
      expect(
        () => WithdrawalModel.fromJson(numericAmount),
        throwsA(isA<ValidationException>()),
      );

      final badSnapshot = fullJson()..['payoutDetailsSnapshot'] = 'invalid';
      expect(
        () => WithdrawalModel.fromJson(badSnapshot),
        throwsA(isA<ValidationException>()),
      );

      final badDate = fullJson()..['requestedAt'] = 'not-a-date';
      expect(
        () => WithdrawalModel.fromJson(badDate),
        throwsA(isA<ValidationException>()),
      );
    });

    test('CreateWithdrawalRequest serializes strictly amount, method, and payoutDetails', () {
      const request = CreateWithdrawalRequest(
        amount: ' 10000.00 ',
        method: WithdrawalMethod.exchange,
        payoutDetails: {
          'providerName': 'Al-Najm',
          'recipientName': 'Ali',
          'recipientPhoneOrReference': '+967700000001',
        },
      );

      request.validate();
      final json = request.toJson();

      expect(json.keys.toSet(), {'amount', 'method', 'payoutDetails'});
      expect(json['amount'], '10000.00');
      expect(json['method'], 'EXCHANGE');
      expect(json.containsKey('currency'), isFalse);
      expect(json.containsKey('fee'), isFalse);
      expect(json.containsKey('netAmount'), isFalse);
      expect(json.containsKey('status'), isFalse);
      expect(json.containsKey('id'), isFalse);
      expect(json.containsKey('userId'), isFalse);
    });
  });
}
