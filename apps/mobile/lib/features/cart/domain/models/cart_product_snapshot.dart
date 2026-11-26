import '../../../catalog/data/models/product_model.dart';

/// An immutable display snapshot of a product captured when added to the cart.
///
/// Contains the minimum set of attributes needed to display the item in the cart:
/// - [name]: product display name
/// - [image]: product primary image URL or null
/// - [price]: exact price string (e.g. "18500.00") without floating-point conversion
/// - [currency]: currency code (e.g. "YER")
/// - [availability]: availability status ('available' | 'unavailable')
///
/// Financial note:
/// [price] is strictly stored as a [String] matching [ProductPriceModel.amount]
/// to avoid binary floating-point rounding errors. It is NOT the final financial source
/// of truth; order prices must always be re-verified server-side.
class CartProductSnapshot {
  final String name;
  final String? image;
  final String price;
  final String currency;
  final String availability;

  const CartProductSnapshot({
    required this.name,
    this.image,
    required this.price,
    required this.currency,
    required this.availability,
  });

  /// Creates a snapshot directly from a catalog [ProductModel].
  factory CartProductSnapshot.fromProduct(ProductModel product) {
    return CartProductSnapshot(
      name: product.name,
      image: product.primaryImage?.storageKey,
      price: product.currentPrice?.amount ?? '0',
      currency: product.currentPrice?.currency ?? 'YER',
      availability: product.availabilityStatus,
    );
  }

  /// Deserializes a [CartProductSnapshot] from a JSON map.
  factory CartProductSnapshot.fromJson(Map<String, dynamic> json) {
    final rawPrice = json['price'] ?? json['amount'] ?? '0';
    return CartProductSnapshot(
      name: json['name'] as String? ?? '',
      image: json['image'] as String? ??
          json['storageKey'] as String? ??
          json['imageUrl'] as String?,
      price: rawPrice.toString(),
      currency: json['currency'] as String? ?? 'YER',
      availability: json['availability'] as String? ??
          json['availabilityStatus'] as String? ??
          'available',
    );
  }

  /// Serializes the snapshot to a JSON map.
  Map<String, dynamic> toJson() {
    return {
      'name': name,
      'image': image,
      'price': price,
      'currency': currency,
      'availability': availability,
    };
  }

  /// Whether the snapshot represents an available product.
  bool get isAvailable => availability == 'available';

  /// Creates a copy of this snapshot with optional field replacements.
  CartProductSnapshot copyWith({
    String? name,
    String? image,
    String? price,
    String? currency,
    String? availability,
  }) {
    return CartProductSnapshot(
      name: name ?? this.name,
      image: image ?? this.image,
      price: price ?? this.price,
      currency: currency ?? this.currency,
      availability: availability ?? this.availability,
    );
  }

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is CartProductSnapshot &&
          runtimeType == other.runtimeType &&
          name == other.name &&
          image == other.image &&
          price == other.price &&
          currency == other.currency &&
          availability == other.availability;

  @override
  int get hashCode =>
      name.hashCode ^
      image.hashCode ^
      price.hashCode ^
      currency.hashCode ^
      availability.hashCode;

  @override
  String toString() =>
      'CartProductSnapshot(name: $name, price: $price $currency, availability: $availability)';
}
