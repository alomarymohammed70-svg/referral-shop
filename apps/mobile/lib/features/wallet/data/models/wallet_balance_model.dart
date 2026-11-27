import '../../../../core/network/api_exceptions.dart';

/// Represents the authenticated user's wallet balance projection as returned by `GET /api/wallet`.
///
/// Financial precision rule:
/// [availableBalance] and [ledgerDerivedBalance] are preserved strictly as [String]
/// (e.g. `"0"`, `"0.00"`, `"3500.00"`) without converting to `double`.
class WalletBalanceModel {
  final String userId;
  final String currency;
  final String availableBalance;
  final String ledgerDerivedBalance;
  final bool reconciled;

  const WalletBalanceModel({
    required this.userId,
    required this.currency,
    required this.availableBalance,
    required this.ledgerDerivedBalance,
    required this.reconciled,
  });

  factory WalletBalanceModel.fromJson(Map<String, dynamic> json) {
    final userId = _requireNonEmptyString(json['userId'], 'userId');
    final currency = _requireNonEmptyString(json['currency'], 'currency');
    final availableBalance = _requireMoneyString(
      json['availableBalance'],
      'availableBalance',
    );
    final ledgerDerivedBalance = _requireMoneyString(
      json['ledgerDerivedBalance'],
      'ledgerDerivedBalance',
    );
    final reconciled = json['reconciled'];
    if (reconciled is! bool) {
      throw const ValidationException(
        'استجابة غير صالحة لبيانات المحفظة: حقل reconciled غير صالح.',
      );
    }

    return WalletBalanceModel(
      userId: userId,
      currency: currency,
      availableBalance: availableBalance,
      ledgerDerivedBalance: ledgerDerivedBalance,
      reconciled: reconciled,
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'userId': userId,
      'currency': currency,
      'availableBalance': availableBalance,
      'ledgerDerivedBalance': ledgerDerivedBalance,
      'reconciled': reconciled,
    };
  }

  static String _requireNonEmptyString(dynamic raw, String field) {
    if (raw is! String || raw.trim().isEmpty) {
      throw ValidationException(
        'استجابة غير صالحة لبيانات المحفظة: الحقل $field مفقود أو غير صالح.',
      );
    }
    return raw.trim();
  }

  static String _requireMoneyString(dynamic raw, String field) {
    if (raw is! String) {
      throw ValidationException(
        'استجابة غير صالحة لبيانات المحفظة: الحقل $field يجب أن يكون نصًا.',
      );
    }
    final trimmed = raw.trim();
    if (!RegExp(r'^-?\d+(?:\.\d{1,2})?$').hasMatch(trimmed)) {
      throw ValidationException(
        'استجابة غير صالحة لبيانات المحفظة: صيغة المبلغ في $field غير صالحة.',
      );
    }
    return trimmed;
  }

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is WalletBalanceModel &&
          runtimeType == other.runtimeType &&
          userId == other.userId &&
          currency == other.currency &&
          availableBalance == other.availableBalance &&
          ledgerDerivedBalance == other.ledgerDerivedBalance &&
          reconciled == other.reconciled;

  @override
  int get hashCode =>
      userId.hashCode ^
      currency.hashCode ^
      availableBalance.hashCode ^
      ledgerDerivedBalance.hashCode ^
      reconciled.hashCode;

  @override
  String toString() =>
      'WalletBalanceModel(userId: $userId, currency: $currency, availableBalance: $availableBalance, ledgerDerivedBalance: $ledgerDerivedBalance, reconciled: $reconciled)';
}
