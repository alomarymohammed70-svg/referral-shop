/// Represents a product image record as returned by the Backend API.
class ProductImageModel {
  final String id;
  final String productId;
  final String storageKey;
  final bool isPrimary;
  final int sortOrder;
  final DateTime createdAt;

  const ProductImageModel({
    required this.id,
    required this.productId,
    required this.storageKey,
    required this.isPrimary,
    required this.sortOrder,
    required this.createdAt,
  });

  /// Creates a [ProductImageModel] from a backend JSON map.
  factory ProductImageModel.fromJson(Map<String, dynamic> json) {
    DateTime parsedCreatedAt;
    final rawCreatedAt = json['createdAt'];
    if (rawCreatedAt is String && rawCreatedAt.isNotEmpty) {
      parsedCreatedAt = DateTime.tryParse(rawCreatedAt) ?? DateTime.now();
    } else {
      parsedCreatedAt = DateTime.now();
    }

    return ProductImageModel(
      id: json['id'] as String? ?? '',
      productId: json['productId'] as String? ?? '',
      storageKey: json['storageKey'] as String? ?? '',
      isPrimary: json['isPrimary'] as bool? ?? false,
      sortOrder: (json['sortOrder'] as num?)?.toInt() ?? 0,
      createdAt: parsedCreatedAt,
    );
  }

  /// Converts the [ProductImageModel] back to JSON.
  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'productId': productId,
      'storageKey': storageKey,
      'isPrimary': isPrimary,
      'sortOrder': sortOrder,
      'createdAt': createdAt.toIso8601String(),
    };
  }

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is ProductImageModel &&
          runtimeType == other.runtimeType &&
          id == other.id &&
          productId == other.productId &&
          storageKey == other.storageKey &&
          isPrimary == other.isPrimary &&
          sortOrder == other.sortOrder &&
          createdAt == other.createdAt;

  @override
  int get hashCode =>
      id.hashCode ^
      productId.hashCode ^
      storageKey.hashCode ^
      isPrimary.hashCode ^
      sortOrder.hashCode ^
      createdAt.hashCode;
}
