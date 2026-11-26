import '../../domain/models/cart_item.dart';

/// Base class representing the immutable state of the shopping cart.
sealed class CartState {
  const CartState();

  /// Whether the cart is in its initial uninitialized state.
  bool get isInitial => this is CartInitial;

  /// Whether a cart operation or fetch is actively in progress.
  bool get isLoading => this is CartLoading;

  /// Whether the cart is loaded and holding items.
  bool get isLoaded => this is CartLoaded;

  /// Whether the last cart operation resulted in an error.
  bool get isError => this is CartError;

  /// List of items currently in the cart, or an empty list if not loaded.
  List<CartItem> get items => switch (this) {
        CartLoaded(:final items) => items,
        _ => const <CartItem>[],
      };

  /// Total quantity of all units across all items in the cart.
  int get totalQuantity => switch (this) {
        CartLoaded(:final totalQuantity) => totalQuantity,
        _ => 0,
      };

  /// Count of distinct product items in the cart.
  int get itemCount => switch (this) {
        CartLoaded(:final itemCount) => itemCount,
        _ => 0,
      };

  /// Whether the cart contains zero items.
  bool get isEmpty => switch (this) {
        CartLoaded(:final isEmpty) => isEmpty,
        _ => true,
      };

  /// Whether the cart contains at least one item.
  bool get hasItems => switch (this) {
        CartLoaded(:final hasItems) => hasItems,
        _ => false,
      };
}

/// Initial state before the cart has been loaded from storage/repository.
class CartInitial extends CartState {
  const CartInitial();

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is CartInitial && runtimeType == other.runtimeType;

  @override
  int get hashCode => runtimeType.hashCode;

  @override
  String toString() => 'CartInitial()';
}

/// Loading state while a cart fetch is in-flight.
class CartLoading extends CartState {
  const CartLoading();

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is CartLoading && runtimeType == other.runtimeType;

  @override
  int get hashCode => runtimeType.hashCode;

  @override
  String toString() => 'CartLoading()';
}

/// Loaded state representing a successful cart state.
///
/// Guarantees:
/// - [items] is an unmodifiable list preventing external mutation.
/// - [totalQuantity] is the exact sum of all item quantities.
/// - [itemCount] is the exact number of distinct items.
class CartLoaded extends CartState {
  @override
  final List<CartItem> items;
  @override
  final int totalQuantity;
  @override
  final int itemCount;

  CartLoaded(List<CartItem> items)
      : items = List<CartItem>.unmodifiable(items),
        totalQuantity = items.fold<int>(0, (sum, item) => sum + item.quantity),
        itemCount = items.length;

  @override
  bool get isEmpty => items.isEmpty;

  @override
  bool get hasItems => items.isNotEmpty;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is CartLoaded &&
          runtimeType == other.runtimeType &&
          _listEquals(items, other.items);

  @override
  int get hashCode => Object.hash(
        runtimeType,
        Object.hashAll(items),
        totalQuantity,
        itemCount,
      );

  static bool _listEquals(List<CartItem> a, List<CartItem> b) {
    if (a.length != b.length) return false;
    for (var i = 0; i < a.length; i++) {
      if (a[i] != b[i]) return false;
    }
    return true;
  }

  @override
  String toString() =>
      'CartLoaded(itemCount: $itemCount, totalQuantity: $totalQuantity, items: $items)';
}

/// Error state when a cart operation or fetch fails.
class CartError extends CartState {
  final String message;

  const CartError(this.message);

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is CartError &&
          runtimeType == other.runtimeType &&
          message == other.message;

  @override
  int get hashCode => Object.hash(runtimeType, message);

  @override
  String toString() => 'CartError(message: $message)';
}
