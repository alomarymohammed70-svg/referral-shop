/// Represents a single item entry in a create order request.
///
/// Strict Backend Contract:
/// Contains ONLY [productId] and [quantity].
/// Flutter NEVER sends unit prices, totals, or currency.
class CreateOrderItemRequest {
  final String productId;
  final int quantity;

  const CreateOrderItemRequest({
    required this.productId,
    required this.quantity,
  }) : assert(quantity >= 1, 'Quantity must be at least 1');

  /// Serializes strictly to backend schema: {"productId": "...", "quantity": N}
  Map<String, dynamic> toJson() {
    return {
      'productId': productId,
      'quantity': quantity,
    };
  }

  factory CreateOrderItemRequest.fromJson(Map<String, dynamic> json) {
    final rawQuantity = json['quantity'];
    final int parsedQuantity;
    if (rawQuantity is num) {
      parsedQuantity = rawQuantity.toInt();
    } else {
      parsedQuantity = int.tryParse(rawQuantity?.toString() ?? '1') ?? 1;
    }

    return CreateOrderItemRequest(
      productId: json['productId'] as String? ?? '',
      quantity: parsedQuantity,
    );
  }

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is CreateOrderItemRequest &&
          runtimeType == other.runtimeType &&
          productId == other.productId &&
          quantity == other.quantity;

  @override
  int get hashCode => Object.hash(productId, quantity);

  @override
  String toString() =>
      'CreateOrderItemRequest(productId: $productId, quantity: $quantity)';
}

/// Request payload for creating a new order via POST /api/orders.
///
/// Backend Contract Rules:
/// - Contains strictly an `items` array.
/// - Minimum of 1 item required.
/// - No prices, subtotals, discounts, shipping, totals, or currencies are sent.
class CreateOrderRequest {
  final List<CreateOrderItemRequest> items;

  const CreateOrderRequest({
    required this.items,
  });

  /// Serializes strictly to: {"items": [{"productId": "...", "quantity": N}]}
  Map<String, dynamic> toJson() {
    return {
      'items': items.map((item) => item.toJson()).toList(),
    };
  }

  factory CreateOrderRequest.fromJson(Map<String, dynamic> json) {
    final rawItems = json['items'];
    final itemsList = (rawItems is List)
        ? rawItems
            .whereType<Map<String, dynamic>>()
            .map(CreateOrderItemRequest.fromJson)
            .toList()
        : <CreateOrderItemRequest>[];
    return CreateOrderRequest(items: itemsList);
  }

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is CreateOrderRequest &&
          runtimeType == other.runtimeType &&
          _listEquals(items, other.items);

  @override
  int get hashCode => Object.hashAll(items);

  static bool _listEquals(
    List<CreateOrderItemRequest> a,
    List<CreateOrderItemRequest> b,
  ) {
    if (a.length != b.length) return false;
    for (var i = 0; i < a.length; i++) {
      if (a[i] != b[i]) return false;
    }
    return true;
  }

  @override
  String toString() => 'CreateOrderRequest(items: $items)';
}
