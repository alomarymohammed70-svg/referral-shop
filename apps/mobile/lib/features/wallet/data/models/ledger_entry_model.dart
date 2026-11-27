import '../../../../core/network/api_exceptions.dart';

/// Entry type in the financial ledger.
enum LedgerEntryType {
  commission('COMMISSION'),
  withdrawal('WITHDRAWAL'),
  adjustment('ADJUSTMENT'),
  unknown('UNKNOWN');

  final String value;
  const LedgerEntryType(this.value);

  static LedgerEntryType fromString(String? raw) {
    if (raw == null || raw.trim().isEmpty) return LedgerEntryType.unknown;
    final normalized = raw.trim().toUpperCase();
    return LedgerEntryType.values.firstWhere(
      (e) => e.value == normalized,
      orElse: () => LedgerEntryType.unknown,
    );
  }
}

/// Direction of a ledger entry.
enum LedgerDirection {
  credit('CREDIT'),
  debit('DEBIT'),
  unknown('UNKNOWN');

  final String value;
  const LedgerDirection(this.value);

  static LedgerDirection fromString(String? raw) {
    if (raw == null || raw.trim().isEmpty) return LedgerDirection.unknown;
    final normalized = raw.trim().toUpperCase();
    return LedgerDirection.values.firstWhere(
      (e) => e.value == normalized,
      orElse: () => LedgerDirection.unknown,
    );
  }
}

/// Represents an immutable ledger transaction record from `GET /api/wallet/transactions`.
///
/// Financial precision rule:
/// [amount] is preserved strictly as [String] without converting to `double`.
class LedgerEntryModel {
  final String id;
  final String userId;
  final LedgerEntryType entryType;
  final String rawEntryType;
  final LedgerDirection direction;
  final String rawDirection;
  final String amount;
  final String currency;
  final String referenceType;
  final String referenceId;
  final String? commissionId;
  final String? withdrawalId;
  final String? adjustmentId;
  final String description;
  final DateTime createdAt;

  const LedgerEntryModel({
    required this.id,
    required this.userId,
    required this.entryType,
    required this.rawEntryType,
    required this.direction,
    required this.rawDirection,
    required this.amount,
    required this.currency,
    required this.referenceType,
    required this.referenceId,
    this.commissionId,
    this.withdrawalId,
    this.adjustmentId,
    required this.description,
    required this.createdAt,
  });

  factory LedgerEntryModel.fromJson(Map<String, dynamic> json) {
    final id = _requireNonEmptyString(json['id'], 'id');
    final userId = _requireNonEmptyString(json['userId'], 'userId');
    final rawEntryType = _requireNonEmptyString(json['entryType'], 'entryType');
    final rawDirection = _requireNonEmptyString(json['direction'], 'direction');
    final amount = _requireMoneyString(json['amount'], 'amount');
    final currency = _requireNonEmptyString(json['currency'], 'currency');
    final referenceType = _requireNonEmptyString(
      json['referenceType'],
      'referenceType',
    );
    final referenceId = _requireNonEmptyString(
      json['referenceId'],
      'referenceId',
    );
    final description = json['description'] is String
        ? (json['description'] as String).trim()
        : '';
    final createdAt = _requireDateTime(json['createdAt'], 'createdAt');

    return LedgerEntryModel(
      id: id,
      userId: userId,
      entryType: LedgerEntryType.fromString(rawEntryType),
      rawEntryType: rawEntryType,
      direction: LedgerDirection.fromString(rawDirection),
      rawDirection: rawDirection,
      amount: amount,
      currency: currency,
      referenceType: referenceType,
      referenceId: referenceId,
      commissionId: _nullableString(json['commissionId']),
      withdrawalId: _nullableString(json['withdrawalId']),
      adjustmentId: _nullableString(json['adjustmentId']),
      description: description,
      createdAt: createdAt,
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'userId': userId,
      'entryType': rawEntryType,
      'direction': rawDirection,
      'amount': amount,
      'currency': currency,
      'referenceType': referenceType,
      'referenceId': referenceId,
      'commissionId': commissionId,
      'withdrawalId': withdrawalId,
      'adjustmentId': adjustmentId,
      'description': description,
      'createdAt': createdAt.toIso8601String(),
    };
  }

  static String _requireNonEmptyString(dynamic raw, String field) {
    if (raw is! String || raw.trim().isEmpty) {
      throw ValidationException(
        'استجابة غير صالحة لسجل الحركات: الحقل $field مفقود أو غير صالح.',
      );
    }
    return raw.trim();
  }

  static String? _nullableString(dynamic raw) {
    if (raw == null) return null;
    if (raw is String) {
      final trimmed = raw.trim();
      return trimmed.isEmpty ? null : trimmed;
    }
    throw const ValidationException(
      'استجابة غير صالحة لسجل الحركات: حقل معرّف مرجعي غير صالح.',
    );
  }

  static String _requireMoneyString(dynamic raw, String field) {
    if (raw is! String) {
      throw ValidationException(
        'استجابة غير صالحة لسجل الحركات: الحقل $field يجب أن يكون نصًا.',
      );
    }
    final trimmed = raw.trim();
    if (!RegExp(r'^\d+(?:\.\d{1,2})?$').hasMatch(trimmed)) {
      throw ValidationException(
        'استجابة غير صالحة لسجل الحركات: صيغة المبلغ في $field غير صالحة.',
      );
    }
    return trimmed;
  }

  static DateTime _requireDateTime(dynamic raw, String field) {
    if (raw is! String || raw.trim().isEmpty) {
      throw ValidationException(
        'استجابة غير صالحة لسجل الحركات: التاريخ $field مفقود.',
      );
    }
    final parsed = DateTime.tryParse(raw.trim());
    if (parsed == null) {
      throw ValidationException(
        'استجابة غير صالحة لسجل الحركات: التاريخ $field غير صالح.',
      );
    }
    return parsed;
  }

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is LedgerEntryModel &&
          runtimeType == other.runtimeType &&
          id == other.id &&
          userId == other.userId &&
          entryType == other.entryType &&
          rawEntryType == other.rawEntryType &&
          direction == other.direction &&
          rawDirection == other.rawDirection &&
          amount == other.amount &&
          currency == other.currency &&
          referenceType == other.referenceType &&
          referenceId == other.referenceId &&
          commissionId == other.commissionId &&
          withdrawalId == other.withdrawalId &&
          adjustmentId == other.adjustmentId &&
          description == other.description &&
          createdAt == other.createdAt;

  @override
  int get hashCode =>
      id.hashCode ^
      userId.hashCode ^
      entryType.hashCode ^
      direction.hashCode ^
      amount.hashCode ^
      currency.hashCode ^
      referenceType.hashCode ^
      referenceId.hashCode ^
      commissionId.hashCode ^
      withdrawalId.hashCode ^
      adjustmentId.hashCode ^
      description.hashCode ^
      createdAt.hashCode;

  @override
  String toString() =>
      'LedgerEntryModel(id: $id, entryType: $rawEntryType, direction: $rawDirection, amount: $amount $currency)';
}
