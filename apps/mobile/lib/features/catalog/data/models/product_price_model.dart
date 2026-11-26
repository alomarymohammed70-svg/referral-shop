/// Represents an immutable price version for a product as defined by the Backend API.
///
/// Financial precision rule:
/// [amount] is preserved as an exact [String] (e.g. "125.50" or "15000.00")
/// to avoid binary floating-point representation and rounding errors.
class ProductPriceModel {
  final String id;
  final String productId;
  final String amount;
  final String currency;
  final DateTime validFrom;
  final DateTime? validTo;
  final String createdBy;
  final DateTime createdAt;

  const ProductPriceModel({
    required this.id,
    required this.productId,
    required this.amount,
    required this.currency,
    required this.validFrom,
    this.validTo,
    required this.createdBy,
    required this.createdAt,
  });

  /// Creates a [ProductPriceModel] from a backend JSON map.
  factory ProductPriceModel.fromJson(Map<String, dynamic> json) {
    DateTime parsedValidFrom;
    final rawValidFrom = json['validFrom'];
    if (rawValidFrom is String && rawValidFrom.isNotEmpty) {
      parsedValidFrom = DateTime.tryParse(rawValidFrom) ?? DateTime.now();
    } else {
      parsedValidFrom = DateTime.now();
    }

    DateTime? parsedValidTo;
    final rawValidTo = json['validTo'];
    if (rawValidTo is String && rawValidTo.isNotEmpty) {
      parsedValidTo = DateTime.tryParse(rawValidTo);
    }

    DateTime parsedCreatedAt;
    final rawCreatedAt = json['createdAt'];
    if (rawCreatedAt is String && rawCreatedAt.isNotEmpty) {
      parsedCreatedAt = DateTime.tryParse(rawCreatedAt) ?? DateTime.now();
    } else {
      parsedCreatedAt = DateTime.now();
    }

    // Preserve amount as string precision; if numeric is passed, convert cleanly
    final rawAmount = json['amount'];
    final String amountStr = rawAmount != null ? rawAmount.toString() : '0';

    return ProductPriceModel(
      id: json['id'] as String? ?? '',
      productId: json['productId'] as String? ?? '',
      amount: amountStr,
      currency: json['currency'] as String? ?? 'YER',
      validFrom: parsedValidFrom,
      validTo: parsedValidTo,
      createdBy: json['createdBy'] as String? ?? '',
      createdAt: parsedCreatedAt,
    );
  }

  /// Converts the [ProductPriceModel] back to JSON.
  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'productId': productId,
      'amount': amount,
      'currency': currency,
      'validFrom': validFrom.toIso8601String(),
      'validTo': validTo?.toIso8601String(),
      'createdBy': createdBy,
      'createdAt': createdAt.toIso8601String(),
    };
  }

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is ProductPriceModel &&
          runtimeType == other.runtimeType &&
          id == other.id &&
          productId == other.productId &&
          amount == other.amount &&
          currency == other.currency &&
          validFrom == other.validFrom &&
          validTo == other.validTo &&
          createdBy == other.createdBy &&
          createdAt == other.createdAt;

  @override
  int get hashCode =>
      id.hashCode ^
      productId.hashCode ^
      amount.hashCode ^
      currency.hashCode ^
      validFrom.hashCode ^
      validTo.hashCode ^
      createdBy.hashCode ^
      createdAt.hashCode;
}
