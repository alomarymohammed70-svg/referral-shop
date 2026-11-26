import '../../../catalog/data/models/product_model.dart';
import '../exceptions/cart_exceptions.dart';
import 'cart_product_snapshot.dart';

export '../exceptions/cart_exceptions.dart';
export 'cart_product_snapshot.dart';

/// Represents a distinct product item placed within the user's shopping cart.
///
/// Rules:
/// - [productId] serves as the unique identifier for items in the cart.
/// - [product] holds the immutable product display snapshot.
/// - [quantity] must strictly be a positive integer (> 0).
/// - Unavailable products cannot be added to or placed in the cart.
/// - Financial amounts are preserved as [String] without floating-point conversion.
/// - Cart item prices are indicative client-side values and are NOT the final source
///   of financial truth for orders.
class CartItem {
  final String productId;
  final CartProductSnapshot product;
  final int quantity;

  const CartItem({
    required this.productId,
    required this.product,
    required this.quantity,
  }) : assert(quantity > 0, 'Cart item quantity must be greater than zero');

  /// Creates a [CartItem] from a catalog [ProductModel].
  ///
  /// Throws [InvalidCartQuantityException] if [quantity] <= 0.
  /// Throws [ProductUnavailableException] if [product] is not available.
  factory CartItem.fromProduct(
    ProductModel product, {
    int quantity = 1,
  }) {
    if (quantity <= 0) {
      throw InvalidCartQuantityException(
        'لا يمكن إضافة كمية أقل من 1 إلى السلة (القيمة المعطاة: $quantity).',
      );
    }
    if (!product.isAvailable) {
      throw ProductUnavailableException(
        'لا يمكن إضافة منتج غير متاح إلى السلة: ${product.name}',
      );
    }

    return CartItem(
      productId: product.id,
      product: CartProductSnapshot.fromProduct(product),
      quantity: quantity,
    );
  }

  /// Creates a [CartItem] from a [CartProductSnapshot].
  ///
  /// Throws [InvalidCartQuantityException] if [quantity] <= 0.
  /// Throws [ProductUnavailableException] if [snapshot] is unavailable.
  factory CartItem.fromSnapshot({
    required String productId,
    required CartProductSnapshot snapshot,
    int quantity = 1,
  }) {
    if (quantity <= 0) {
      throw InvalidCartQuantityException(
        'لا يمكن إضافة كمية أقل من 1 إلى السلة (القيمة المعطاة: $quantity).',
      );
    }
    if (!snapshot.isAvailable) {
      throw ProductUnavailableException(
        'لا يمكن إضافة منتج غير متاح إلى السلة: ${snapshot.name}',
      );
    }

    return CartItem(
      productId: productId,
      product: snapshot,
      quantity: quantity,
    );
  }

  /// Convenience factory constructing a [CartItem] with flat snapshot parameters.
  ///
  /// Throws [InvalidCartQuantityException] if [quantity] <= 0.
  /// Throws [ProductUnavailableException] if [availability] != 'available'.
  factory CartItem.flat({
    required String productId,
    required String name,
    String? image,
    required String price,
    required String currency,
    String availability = 'available',
    int quantity = 1,
  }) {
    if (quantity <= 0) {
      throw InvalidCartQuantityException(
        'لا يمكن إضافة كمية أقل من 1 إلى السلة (القيمة المعطاة: $quantity).',
      );
    }
    if (availability != 'available') {
      throw ProductUnavailableException(
        'لا يمكن إضافة منتج غير متاح إلى السلة: $name',
      );
    }

    return CartItem(
      productId: productId,
      product: CartProductSnapshot(
        name: name,
        image: image,
        price: price,
        currency: currency,
        availability: availability,
      ),
      quantity: quantity,
    );
  }

  /// Deserializes a [CartItem] from a JSON map.
  /// Supports both nested (`product`/`snapshot`) and flat JSON structures.
  factory CartItem.fromJson(Map<String, dynamic> json) {
    final productId = json['productId'] as String? ?? '';
    final quantity = json['quantity'] as int? ?? 1;

    final Map<String, dynamic> snapshotData;
    if (json['product'] is Map<String, dynamic>) {
      snapshotData = json['product'] as Map<String, dynamic>;
    } else if (json['snapshot'] is Map<String, dynamic>) {
      snapshotData = json['snapshot'] as Map<String, dynamic>;
    } else {
      snapshotData = json;
    }

    final snapshot = CartProductSnapshot.fromJson(snapshotData);

    return CartItem.fromSnapshot(
      productId: productId,
      snapshot: snapshot,
      quantity: quantity,
    );
  }

  /// Serializes the [CartItem] to a standard JSON map.
  Map<String, dynamic> toJson() {
    return {
      'productId': productId,
      'product': product.toJson(),
      'quantity': quantity,
    };
  }

  // --- Convenience Getters ---

  /// Product display name.
  String get name => product.name;

  /// Product image URL or null.
  String? get image => product.image;

  /// Product price as exact decimal string without floating-point conversion.
  String get price => product.price;

  /// Currency code (e.g. YER).
  String get currency => product.currency;

  /// Product availability status string ('available' | 'unavailable').
  String get availability => product.availability;

  /// Whether the item is available.
  bool get isAvailable => product.isAvailable;

  /// Creates a copy of this cart item with optional property replacements.
  /// If [quantity] is specified, it must be > 0.
  CartItem copyWith({
    String? productId,
    CartProductSnapshot? product,
    int? quantity,
    String? name,
    String? image,
    String? price,
    String? currency,
    String? availability,
  }) {
    final effectiveQuantity = quantity ?? this.quantity;
    if (effectiveQuantity <= 0) {
      throw InvalidCartQuantityException(
        'لا يمكن تعديل كمية المنتج إلى صفر أو قيمة سالبة (القيمة المعطاة: $effectiveQuantity).',
      );
    }

    final effectiveProduct = product ??
        ((name != null ||
                image != null ||
                price != null ||
                currency != null ||
                availability != null)
            ? this.product.copyWith(
                  name: name,
                  image: image,
                  price: price,
                  currency: currency,
                  availability: availability,
                )
            : this.product);

    return CartItem(
      productId: productId ?? this.productId,
      product: effectiveProduct,
      quantity: effectiveQuantity,
    );
  }

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is CartItem &&
          runtimeType == other.runtimeType &&
          productId == other.productId &&
          product == other.product &&
          quantity == other.quantity;

  @override
  int get hashCode =>
      productId.hashCode ^ product.hashCode ^ quantity.hashCode;

  @override
  String toString() =>
      'CartItem(productId: $productId, name: $name, quantity: $quantity, price: $price $currency)';
}
