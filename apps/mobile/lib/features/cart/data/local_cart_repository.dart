import '../../catalog/data/models/product_model.dart';
import 'cart_repository.dart';

/// In-memory implementation of [CartRepositoryContract].
///
/// Stores user cart selections locally in-memory for Phase 11-F-1.
/// Guarantees:
/// - O(1) primary-key lookups by [CartItem.productId].
/// - Strictly prevents duplicate [productId]s.
/// - Increments existing quantity on subsequent additions of the same product.
/// - Rejects non-positive quantities and unavailable products.
/// - Preserves exact financial string values without precision loss.
class LocalCartRepository implements CartRepositoryContract {
  final Map<String, CartItem> _items;

  LocalCartRepository({Map<String, CartItem>? initialItems})
      : _items = initialItems != null
            ? Map<String, CartItem>.from(initialItems)
            : <String, CartItem>{};

  @override
  Future<List<CartItem>> getCart() async {
    return List<CartItem>.unmodifiable(_items.values.toList());
  }

  @override
  Future<void> addItem(CartItem item) async {
    if (item.quantity <= 0) {
      throw InvalidCartQuantityException(
        'لا يمكن إضافة كمية أقل من 1 إلى السلة (القيمة المعطاة: ${item.quantity}).',
      );
    }
    if (!item.isAvailable) {
      throw ProductUnavailableException(
        'لا يمكن إضافة منتج غير متاح إلى السلة: ${item.name}',
      );
    }

    final existing = _items[item.productId];
    if (existing != null) {
      _items[item.productId] = existing.copyWith(
        quantity: existing.quantity + item.quantity,
      );
    } else {
      _items[item.productId] = item;
    }
  }

  @override
  Future<void> addProduct(ProductModel product, {int quantity = 1}) async {
    final item = CartItem.fromProduct(product, quantity: quantity);
    await addItem(item);
  }

  @override
  Future<void> updateQuantity(String productId, int quantity) async {
    if (quantity <= 0) {
      throw InvalidCartQuantityException(
        'لا يمكن تعديل كمية المنتج إلى صفر أو قيمة سالبة (القيمة المعطاة: $quantity).',
      );
    }

    final existing = _items[productId];
    if (existing == null) {
      throw CartItemNotFoundException(
        'لم يتم العثور على المنتج ($productId) في السلة.',
      );
    }

    _items[productId] = existing.copyWith(quantity: quantity);
  }

  @override
  Future<void> removeItem(String productId) async {
    _items.remove(productId);
  }

  @override
  Future<void> clearCart() async {
    _items.clear();
  }

  @override
  Future<CartItem?> getItem(String productId) async {
    return _items[productId];
  }

  @override
  Future<bool> hasProduct(String productId) async {
    return _items.containsKey(productId);
  }

  @override
  Future<int> getTotalQuantity() async {
    return _items.values.fold<int>(0, (sum, item) => sum + item.quantity);
  }

  @override
  Future<int> getItemCount() async {
    return _items.length;
  }

  @override
  Future<bool> isEmpty() async {
    return _items.isEmpty;
  }
}
