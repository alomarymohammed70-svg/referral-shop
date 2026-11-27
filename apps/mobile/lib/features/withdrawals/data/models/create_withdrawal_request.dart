import '../../../../core/network/api_exceptions.dart';
import 'withdrawal_model.dart';

/// Request DTO for `POST /api/withdrawals`.
///
/// Sends strictly [amount], [method], and [payoutDetails].
/// Server remains the sole authority for currency, fee, netAmount, and status.
class CreateWithdrawalRequest {
  final String amount;
  final WithdrawalMethod method;
  final Map<String, dynamic> payoutDetails;

  const CreateWithdrawalRequest({
    required this.amount,
    required this.method,
    required this.payoutDetails,
  });

  /// Validates basic DTO shape without performing financial authority logic.
  void validate() {
    final trimmedAmount = amount.trim();
    if (!RegExp(r'^\d+(?:\.\d{1,2})?$').hasMatch(trimmedAmount)) {
      throw const ValidationException(
        'يرجى إدخال مبلغ سحب صالح بصيغة عشرية صحيحة.',
      );
    }
    if (method == WithdrawalMethod.unknown) {
      throw const ValidationException('طريقة السحب المختارة غير مدعومة.');
    }

    final requiredFields = switch (method) {
      WithdrawalMethod.bankTransfer => const [
          'bankName',
          'accountHolderName',
          'accountNumber',
        ],
      WithdrawalMethod.exchange => const [
          'providerName',
          'recipientName',
          'recipientPhoneOrReference',
        ],
      WithdrawalMethod.eWallet => const [
          'walletProvider',
          'accountNumber',
          'recipientName',
        ],
      WithdrawalMethod.unknown => const <String>[],
    };

    for (final field in requiredFields) {
      final value = payoutDetails[field];
      if (value is! String || value.trim().isEmpty) {
        throw const ValidationException(
          'يرجى استكمال جميع بيانات جهة الصرف المطلوبة.',
        );
      }
    }
  }

  Map<String, dynamic> toJson() {
    return {
      'amount': amount.trim(),
      'method': method.value,
      'payoutDetails': Map<String, dynamic>.from(payoutDetails),
    };
  }
}
