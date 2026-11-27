import '../../../../core/network/api_exceptions.dart';

/// Payout method supported by `/api/withdrawals`.
enum WithdrawalMethod {
  bankTransfer('BANK_TRANSFER'),
  exchange('EXCHANGE'),
  eWallet('E_WALLET'),
  unknown('UNKNOWN');

  final String value;
  const WithdrawalMethod(this.value);

  static WithdrawalMethod fromString(String? raw) {
    if (raw == null || raw.trim().isEmpty) return WithdrawalMethod.unknown;
    final normalized = raw.trim().toUpperCase();
    return WithdrawalMethod.values.firstWhere(
      (m) => m.value == normalized,
      orElse: () => WithdrawalMethod.unknown,
    );
  }
}

/// Lifecycle status of a withdrawal record.
enum WithdrawalStatus {
  pending('PENDING'),
  approved('APPROVED'),
  rejected('REJECTED'),
  transferred('TRANSFERRED'),
  failed('FAILED'),
  unknown('UNKNOWN');

  final String value;
  const WithdrawalStatus(this.value);

  static WithdrawalStatus fromString(String? raw) {
    if (raw == null || raw.trim().isEmpty) return WithdrawalStatus.unknown;
    final normalized = raw.trim().toUpperCase();
    return WithdrawalStatus.values.firstWhere(
      (s) => s.value == normalized,
      orElse: () => WithdrawalStatus.unknown,
    );
  }
}

/// Represents a withdrawal record as returned by `/api/withdrawals`.
///
/// Financial precision rule:
/// [amount], [fee], and [netAmount] are preserved strictly as [String].
class WithdrawalModel {
  final String id;
  final String withdrawalNumber;
  final String userId;
  final String? phoneNumber;
  final String amount;
  final String currency;
  final String fee;
  final String netAmount;
  final WithdrawalMethod method;
  final String rawMethod;
  final Map<String, dynamic> payoutDetailsSnapshot;
  final WithdrawalStatus status;
  final String rawStatus;
  final String idempotencyKey;
  final DateTime requestedAt;
  final DateTime? approvedAt;
  final DateTime? rejectedAt;
  final DateTime? transferredAt;
  final DateTime? failedAt;
  final String? approvedBy;
  final String? rejectedBy;
  final String? transferredBy;
  final String? transferReference;
  final String? failureReason;
  final String? rejectionReason;

  const WithdrawalModel({
    required this.id,
    required this.withdrawalNumber,
    required this.userId,
    this.phoneNumber,
    required this.amount,
    required this.currency,
    required this.fee,
    required this.netAmount,
    required this.method,
    required this.rawMethod,
    required this.payoutDetailsSnapshot,
    required this.status,
    required this.rawStatus,
    required this.idempotencyKey,
    required this.requestedAt,
    this.approvedAt,
    this.rejectedAt,
    this.transferredAt,
    this.failedAt,
    this.approvedBy,
    this.rejectedBy,
    this.transferredBy,
    this.transferReference,
    this.failureReason,
    this.rejectionReason,
  });

  factory WithdrawalModel.fromJson(Map<String, dynamic> json) {
    final id = _requireNonEmptyString(json['id'], 'id');
    final withdrawalNumber = _requireNonEmptyString(
      json['withdrawalNumber'],
      'withdrawalNumber',
    );
    final userId = _requireNonEmptyString(json['userId'], 'userId');
    final phoneNumber = _nullableString(json['phoneNumber'], 'phoneNumber');
    final amount = _requireMoneyString(json['amount'], 'amount');
    final currency = _requireNonEmptyString(json['currency'], 'currency');
    final fee = _requireMoneyString(json['fee'], 'fee');
    final netAmount = _requireMoneyString(json['netAmount'], 'netAmount');
    final rawMethod = _requireNonEmptyString(json['method'], 'method');
    final rawStatus = _requireNonEmptyString(json['status'], 'status');
    final idempotencyKey = _requireNonEmptyString(
      json['idempotencyKey'],
      'idempotencyKey',
    );

    final rawSnapshot = json['payoutDetailsSnapshot'];
    if (rawSnapshot is! Map<String, dynamic>) {
      throw const ValidationException(
        'استجابة غير صالحة لبيانات السحب: تفاصيل الدفع غير صالحة.',
      );
    }

    final requestedAt = _requireDateTime(json['requestedAt'], 'requestedAt');

    return WithdrawalModel(
      id: id,
      withdrawalNumber: withdrawalNumber,
      userId: userId,
      phoneNumber: phoneNumber,
      amount: amount,
      currency: currency,
      fee: fee,
      netAmount: netAmount,
      method: WithdrawalMethod.fromString(rawMethod),
      rawMethod: rawMethod,
      payoutDetailsSnapshot: Map<String, dynamic>.unmodifiable(rawSnapshot),
      status: WithdrawalStatus.fromString(rawStatus),
      rawStatus: rawStatus,
      idempotencyKey: idempotencyKey,
      requestedAt: requestedAt,
      approvedAt: _nullableDateTime(json['approvedAt'], 'approvedAt'),
      rejectedAt: _nullableDateTime(json['rejectedAt'], 'rejectedAt'),
      transferredAt: _nullableDateTime(json['transferredAt'], 'transferredAt'),
      failedAt: _nullableDateTime(json['failedAt'], 'failedAt'),
      approvedBy: _nullableString(json['approvedBy'], 'approvedBy'),
      rejectedBy: _nullableString(json['rejectedBy'], 'rejectedBy'),
      transferredBy: _nullableString(json['transferredBy'], 'transferredBy'),
      transferReference: _nullableString(
        json['transferReference'],
        'transferReference',
      ),
      failureReason: _nullableString(json['failureReason'], 'failureReason'),
      rejectionReason: _nullableString(
        json['rejectionReason'],
        'rejectionReason',
      ),
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'withdrawalNumber': withdrawalNumber,
      'userId': userId,
      if (phoneNumber != null) 'phoneNumber': phoneNumber,
      'amount': amount,
      'currency': currency,
      'fee': fee,
      'netAmount': netAmount,
      'method': rawMethod,
      'payoutDetailsSnapshot': payoutDetailsSnapshot,
      'status': rawStatus,
      'idempotencyKey': idempotencyKey,
      'requestedAt': requestedAt.toIso8601String(),
      'approvedAt': approvedAt?.toIso8601String(),
      'rejectedAt': rejectedAt?.toIso8601String(),
      'transferredAt': transferredAt?.toIso8601String(),
      'failedAt': failedAt?.toIso8601String(),
      'approvedBy': approvedBy,
      'rejectedBy': rejectedBy,
      'transferredBy': transferredBy,
      'transferReference': transferReference,
      'failureReason': failureReason,
      'rejectionReason': rejectionReason,
    };
  }

  static String _requireNonEmptyString(dynamic raw, String field) {
    if (raw is! String || raw.trim().isEmpty) {
      throw ValidationException(
        'استجابة غير صالحة لبيانات السحب: الحقل $field مفقود أو غير صالح.',
      );
    }
    return raw.trim();
  }

  static String? _nullableString(dynamic raw, String field) {
    if (raw == null) return null;
    if (raw is! String) {
      throw ValidationException(
        'استجابة غير صالحة لبيانات السحب: الحقل $field غير صالح.',
      );
    }
    final trimmed = raw.trim();
    return trimmed.isEmpty ? null : trimmed;
  }

  static String _requireMoneyString(dynamic raw, String field) {
    if (raw is! String) {
      throw ValidationException(
        'استجابة غير صالحة لبيانات السحب: الحقل $field يجب أن يكون نصًا.',
      );
    }
    final trimmed = raw.trim();
    if (!RegExp(r'^\d+(?:\.\d{1,2})?$').hasMatch(trimmed)) {
      throw ValidationException(
        'استجابة غير صالحة لبيانات السحب: صيغة المبلغ في $field غير صالحة.',
      );
    }
    return trimmed;
  }

  static DateTime _requireDateTime(dynamic raw, String field) {
    if (raw is! String || raw.trim().isEmpty) {
      throw ValidationException(
        'استجابة غير صالحة لبيانات السحب: التاريخ $field مفقود.',
      );
    }
    final parsed = DateTime.tryParse(raw.trim());
    if (parsed == null) {
      throw ValidationException(
        'استجابة غير صالحة لبيانات السحب: التاريخ $field غير صالح.',
      );
    }
    return parsed;
  }

  static DateTime? _nullableDateTime(dynamic raw, String field) {
    if (raw == null) return null;
    if (raw is! String) {
      throw ValidationException(
        'استجابة غير صالحة لبيانات السحب: التاريخ $field غير صالح.',
      );
    }
    if (raw.trim().isEmpty) return null;
    final parsed = DateTime.tryParse(raw.trim());
    if (parsed == null) {
      throw ValidationException(
        'استجابة غير صالحة لبيانات السحب: التاريخ $field غير صالح.',
      );
    }
    return parsed;
  }

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is WithdrawalModel &&
          runtimeType == other.runtimeType &&
          id == other.id &&
          withdrawalNumber == other.withdrawalNumber &&
          userId == other.userId &&
          amount == other.amount &&
          currency == other.currency &&
          fee == other.fee &&
          netAmount == other.netAmount &&
          status == other.status &&
          idempotencyKey == other.idempotencyKey;

  @override
  int get hashCode =>
      id.hashCode ^
      withdrawalNumber.hashCode ^
      userId.hashCode ^
      amount.hashCode ^
      status.hashCode ^
      idempotencyKey.hashCode;

  @override
  String toString() =>
      'WithdrawalModel(id: $id, withdrawalNumber: $withdrawalNumber, status: $rawStatus)';
}
