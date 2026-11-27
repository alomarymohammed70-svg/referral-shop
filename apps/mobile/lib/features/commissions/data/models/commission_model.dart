import '../../../../core/network/api_exceptions.dart';

/// Lifecycle status of a commission as returned by `GET /api/commissions`.
enum CommissionStatus {
  held('HELD'),
  eligible('ELIGIBLE'),
  reversed('REVERSED'),
  unknown('UNKNOWN');

  final String value;
  const CommissionStatus(this.value);

  static CommissionStatus fromString(String? raw) {
    if (raw == null || raw.trim().isEmpty) return CommissionStatus.unknown;
    final normalized = raw.trim().toUpperCase();
    return CommissionStatus.values.firstWhere(
      (s) => s.value == normalized,
      orElse: () => CommissionStatus.unknown,
    );
  }
}

/// Represents a commission record belonging to the authenticated user.
///
/// Financial precision rule:
/// [rate], [amount], and [eligibleBaseAmount] are preserved strictly as [String]
/// without converting to `double`.
class CommissionModel {
  final String id;
  final String orderId;
  final String orderNumber;
  final int level;
  final String rate;
  final String amount;
  final String eligibleBaseAmount;
  final String currency;
  final CommissionStatus status;
  final String rawStatus;
  final DateTime createdAt;
  final DateTime completedAt;
  final DateTime eligibleAt;
  final DateTime? ledgerCreatedAt;

  const CommissionModel({
    required this.id,
    required this.orderId,
    required this.orderNumber,
    required this.level,
    required this.rate,
    required this.amount,
    required this.eligibleBaseAmount,
    required this.currency,
    required this.status,
    required this.rawStatus,
    required this.createdAt,
    required this.completedAt,
    required this.eligibleAt,
    this.ledgerCreatedAt,
  });

  factory CommissionModel.fromJson(Map<String, dynamic> json) {
    final id = _requireNonEmptyString(json['id'], 'id');
    final orderId = _requireNonEmptyString(json['orderId'], 'orderId');
    final orderNumber = _requireNonEmptyString(
      json['orderNumber'],
      'orderNumber',
    );
    final rawLevel = json['level'];
    if (rawLevel is! int || rawLevel < 1) {
      throw const ValidationException(
        'استجابة غير صالحة للعمولات: مستوى العمولة غير صالح.',
      );
    }

    final rate = _requireDecimalString(json['rate'], 'rate');
    final amount = _requireDecimalString(json['amount'], 'amount');
    final eligibleBaseAmount = _requireDecimalString(
      json['eligibleBaseAmount'],
      'eligibleBaseAmount',
    );
    final currency = _requireNonEmptyString(json['currency'], 'currency');
    final rawStatus = _requireNonEmptyString(json['status'], 'status');

    final createdAt = _requireDateTime(json['createdAt'], 'createdAt');
    final completedAt = _requireDateTime(json['completedAt'], 'completedAt');
    final eligibleAt = _requireDateTime(json['eligibleAt'], 'eligibleAt');
    final ledgerCreatedAt = _nullableDateTime(
      json['ledgerCreatedAt'],
      'ledgerCreatedAt',
    );

    return CommissionModel(
      id: id,
      orderId: orderId,
      orderNumber: orderNumber,
      level: rawLevel,
      rate: rate,
      amount: amount,
      eligibleBaseAmount: eligibleBaseAmount,
      currency: currency,
      status: CommissionStatus.fromString(rawStatus),
      rawStatus: rawStatus,
      createdAt: createdAt,
      completedAt: completedAt,
      eligibleAt: eligibleAt,
      ledgerCreatedAt: ledgerCreatedAt,
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'orderId': orderId,
      'orderNumber': orderNumber,
      'level': level,
      'rate': rate,
      'amount': amount,
      'eligibleBaseAmount': eligibleBaseAmount,
      'currency': currency,
      'status': rawStatus,
      'createdAt': createdAt.toIso8601String(),
      'completedAt': completedAt.toIso8601String(),
      'eligibleAt': eligibleAt.toIso8601String(),
      'ledgerCreatedAt': ledgerCreatedAt?.toIso8601String(),
    };
  }

  static String _requireNonEmptyString(dynamic raw, String field) {
    if (raw is! String || raw.trim().isEmpty) {
      throw ValidationException(
        'استجابة غير صالحة للعمولات: الحقل $field مفقود أو غير صالح.',
      );
    }
    return raw.trim();
  }

  static String _requireDecimalString(dynamic raw, String field) {
    if (raw is! String) {
      throw ValidationException(
        'استجابة غير صالحة للعمولات: الحقل $field يجب أن يكون نصًا.',
      );
    }
    final trimmed = raw.trim();
    if (!RegExp(r'^\d+(?:\.\d+)?$').hasMatch(trimmed)) {
      throw ValidationException(
        'استجابة غير صالحة للعمولات: صيغة الرقم في $field غير صالحة.',
      );
    }
    return trimmed;
  }

  static DateTime _requireDateTime(dynamic raw, String field) {
    if (raw is! String || raw.trim().isEmpty) {
      throw ValidationException(
        'استجابة غير صالحة للعمولات: التاريخ $field مفقود.',
      );
    }
    final parsed = DateTime.tryParse(raw.trim());
    if (parsed == null) {
      throw ValidationException(
        'استجابة غير صالحة للعمولات: التاريخ $field غير صالح.',
      );
    }
    return parsed;
  }

  static DateTime? _nullableDateTime(dynamic raw, String field) {
    if (raw == null) return null;
    if (raw is! String) {
      throw ValidationException(
        'استجابة غير صالحة للعمولات: التاريخ $field غير صالح.',
      );
    }
    if (raw.trim().isEmpty) return null;
    final parsed = DateTime.tryParse(raw.trim());
    if (parsed == null) {
      throw ValidationException(
        'استجابة غير صالحة للعمولات: التاريخ $field غير صالح.',
      );
    }
    return parsed;
  }

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is CommissionModel &&
          runtimeType == other.runtimeType &&
          id == other.id &&
          orderId == other.orderId &&
          orderNumber == other.orderNumber &&
          level == other.level &&
          rate == other.rate &&
          amount == other.amount &&
          eligibleBaseAmount == other.eligibleBaseAmount &&
          currency == other.currency &&
          status == other.status &&
          rawStatus == other.rawStatus &&
          createdAt == other.createdAt &&
          completedAt == other.completedAt &&
          eligibleAt == other.eligibleAt &&
          ledgerCreatedAt == other.ledgerCreatedAt;

  @override
  int get hashCode =>
      id.hashCode ^
      orderId.hashCode ^
      orderNumber.hashCode ^
      level.hashCode ^
      rate.hashCode ^
      amount.hashCode ^
      eligibleBaseAmount.hashCode ^
      currency.hashCode ^
      status.hashCode ^
      createdAt.hashCode ^
      completedAt.hashCode ^
      eligibleAt.hashCode ^
      ledgerCreatedAt.hashCode;

  @override
  String toString() =>
      'CommissionModel(id: $id, orderNumber: $orderNumber, level: $level, amount: $amount $currency, status: $rawStatus)';
}
