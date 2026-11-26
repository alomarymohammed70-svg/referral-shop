import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../catalog/data/models/product_model.dart';
import '../domain/models/cart_item.dart';
import 'local_cart_repository.dart';

export '../domain/exceptions/cart_exceptions.dart';
export '../domain/models/cart_item.dart';
export 'local_cart_repository.dart';

/// Riverpod provider exposing the application-wide [CartRepositoryContract].
final cartRepositoryProvider = Provider<CartRepositoryContract>((ref) {
  return LocalCartRepository();
});

/// Contract for client-side shopping cart operations.
///
/// In v1, the cart is a client-side representation of user product selections.
/// - [productId] is the unique primary key of items in the cart.
/// - Adding an existing product increments its quantity rather than creating duplicates.
/// - Quantities must always be positive (> 0).
/// - Unavailable products cannot be added to the cart.
/// - Prices are display indicators; server-side order creation must re-verify prices.
abstract interface class CartRepositoryContract {
  /// Returns the current list of items in the cart.
  Future<List<CartItem>> getCart();

  /// Adds a [CartItem] to the cart.
  /// If an item with the same [productId] already exists, its quantity is incremented.
  /// Throws [InvalidCartQuantityException] if item quantity <= 0.
  /// Throws [ProductUnavailableException] if item is unavailable.
  Future<void> addItem(CartItem item);

  /// Convenience method to add a catalog [ProductModel] to the cart.
  /// If the product is already in the cart, increments its quantity by [quantity].
  /// Throws [InvalidCartQuantityException] if [quantity] <= 0.
  /// Throws [ProductUnavailableException] if product is unavailable.
  Future<void> addProduct(ProductModel product, {int quantity = 1});

  /// Updates the quantity of an existing cart item by [productId].
  /// Throws [InvalidCartQuantityException] if [quantity] <= 0.
  /// Throws [CartItemNotFoundException] if the item does not exist in the cart.
  Future<void> updateQuantity(String productId, int quantity);

  /// Removes the item with [productId] from the cart.
  /// Safe and idempotent if the item does not exist.
  Future<void> removeItem(String productId);

  /// Empties all items from the cart.
  Future<void> clearCart();

  /// Returns the [CartItem] corresponding to [productId], or `null` if not in cart.
  Future<CartItem?> getItem(String productId);

  /// Returns whether a product with [productId] is currently in the cart.
  Future<bool> hasProduct(String productId);

  /// Returns the total quantity across all items (sum of quantities).
  Future<int> getTotalQuantity();

  /// Returns the number of distinct items in the cart.
  Future<int> getItemCount();

  /// Returns whether the cart contains zero items.
  Future<bool> isEmpty();
}
