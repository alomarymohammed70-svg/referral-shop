/// Represents an immutable order item record as returned by the Backend API.
///
/// Financial precision rule:
/// [unitPriceSnapshot] and [lineTotal] are preserved strictly as [String]
/// (e.g. "18500.00" or "37000.00") to avoid binary floating-point representation
/// and rounding errors. The Backend is the sole financial source of truth.
class OrderItemModel {
  final String id;
  final String orderId;
  final String productId;
  final String productNameSnapshot;
  final String unitPriceSnapshot;
  final int quantity;
  final String lineTotal;
  final DateTime createdAt;

  const OrderItemModel({
    required this.id,
    required this.orderId,
    required this.productId,
    required this.productNameSnapshot,
    required this.unitPriceSnapshot,
    required this.quantity,
    required this.lineTotal,
    required this.createdAt,
  });

  /// Creates an [OrderItemModel] from a backend JSON map.
  factory OrderItemModel.fromJson(Map<String, dynamic> json) {
    DateTime parsedCreatedAt;
    final rawCreatedAt = json['createdAt'];
    if (rawCreatedAt is String && rawCreatedAt.isNotEmpty) {
      parsedCreatedAt = DateTime.tryParse(rawCreatedAt) ?? DateTime.now();
    } else {
      parsedCreatedAt = DateTime.now();
    }

    final rawQuantity = json['quantity'];
    final int parsedQuantity;
    if (rawQuantity is num) {
      parsedQuantity = rawQuantity.toInt();
    } else {
      parsedQuantity = int.tryParse(rawQuantity?.toString() ?? '1') ?? 1;
    }

    return OrderItemModel(
      id: json['id'] as String? ?? '',
      orderId: json['orderId'] as String? ?? '',
      productId: json['productId'] as String? ?? '',
      productNameSnapshot: json['productNameSnapshot'] as String? ?? '',
      unitPriceSnapshot: json['unitPriceSnapshot']?.toString() ?? '0.00',
      quantity: parsedQuantity,
      lineTotal: json['lineTotal']?.toString() ?? '0.00',
      createdAt: parsedCreatedAt,
    );
  }

  /// Converts this model back to a JSON-compatible map.
  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'orderId': orderId,
      'productId': productId,
      'productNameSnapshot': productNameSnapshot,
      'unitPriceSnapshot': unitPriceSnapshot,
      'quantity': quantity,
      'lineTotal': lineTotal,
      'createdAt': createdAt.toIso8601String(),
    };
  }

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is OrderItemModel &&
          runtimeType == other.runtimeType &&
          id == other.id &&
          orderId == other.orderId &&
          productId == other.productId &&
          productNameSnapshot == other.productNameSnapshot &&
          unitPriceSnapshot == other.unitPriceSnapshot &&
          quantity == other.quantity &&
          lineTotal == other.lineTotal &&
          createdAt == other.createdAt;

  @override
  int get hashCode => Object.hash(
        id,
        orderId,
        productId,
        productNameSnapshot,
        unitPriceSnapshot,
        quantity,
        lineTotal,
        createdAt,
      );

  @override
  String toString() {
    return 'OrderItemModel('
        'id: $id, '
        'orderId: $orderId, '
        'productId: $productId, '
        'productNameSnapshot: $productNameSnapshot, '
        'unitPriceSnapshot: $unitPriceSnapshot, '
        'quantity: $quantity, '
        'lineTotal: $lineTotal, '
        'createdAt: $createdAt)';
  }
}
