import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/cart/data/cart_repository.dart';
import 'package:mobile/features/cart/presentation/controllers/cart_controller.dart';
import 'package:mobile/features/catalog/data/models/product_model.dart';

/// Fake repository designed to simulate exceptions for error condition testing.
class ErrorThrowingCartRepository implements CartRepositoryContract {
  final CartRepositoryContract _inner = LocalCartRepository();
  bool shouldThrowOnGetCart = false;
  bool shouldThrowOnAddItem = false;
  bool shouldThrowOnUpdateQuantity = false;
  bool shouldThrowOnRemoveItem = false;
  bool shouldThrowOnClearCart = false;

  @override
  Future<List<CartItem>> getCart() async {
    if (shouldThrowOnGetCart) {
      throw const CartItemNotFoundException('Database disk read error with sensitive token: abc_token_123');
    }
    return _inner.getCart();
  }

  @override
  Future<void> addItem(CartItem item) async {
    if (shouldThrowOnAddItem) {
      throw Exception('Database constraint failed while storing password_hash');
    }
    return _inner.addItem(item);
  }

  @override
  Future<void> addProduct(ProductModel product, {int quantity = 1}) async {
    if (shouldThrowOnAddItem) {
      throw Exception('Unexpected error with otp secret 987654');
    }
    return _inner.addProduct(product, quantity: quantity);
  }

  @override
  Future<void> updateQuantity(String productId, int quantity) async {
    if (shouldThrowOnUpdateQuantity) {
      throw const CartItemNotFoundException('Failed to update quantity');
    }
    return _inner.updateQuantity(productId, quantity);
  }

  @override
  Future<void> removeItem(String productId) async {
    if (shouldThrowOnRemoveItem) {
      throw Exception('Failed to remove item');
    }
    return _inner.removeItem(productId);
  }

  @override
  Future<void> clearCart() async {
    if (shouldThrowOnClearCart) {
      throw Exception('Failed to clear cart');
    }
    return _inner.clearCart();
  }

  @override
  Future<CartItem?> getItem(String productId) => _inner.getItem(productId);

  @override
  Future<bool> hasProduct(String productId) => _inner.hasProduct(productId);

  @override
  Future<int> getTotalQuantity() => _inner.getTotalQuantity();

  @override
  Future<int> getItemCount() => _inner.getItemCount();

  @override
  Future<bool> isEmpty() => _inner.isEmpty();
}

void main() {
  group('CartController Unit Tests', () {
    late LocalCartRepository repository;
    late ProviderContainer container;

    ProductModel createSampleProduct({
      String id = 'prod-001',
      String name = 'بن خولاني درجة أولى',
      String availabilityStatus = 'available',
      String amount = '18500.00',
      String currency = 'YER',
      String? storageKey = 'products/coffee.jpg',
    }) {
      return ProductModel(
        id: id,
        name: name,
        availabilityStatus: availabilityStatus,
        status: 'active',
        createdBy: 'admin',
        updatedBy: 'admin',
        createdAt: DateTime(2026, 1, 1),
        updatedAt: DateTime(2026, 1, 2),
        images: storageKey != null
            ? [
                ProductImageModel(
                  id: 'img-$id',
                  productId: id,
                  storageKey: storageKey,
                  isPrimary: true,
                  sortOrder: 0,
                  createdAt: DateTime(2026, 1, 1),
                ),
              ]
            : const [],
        currentPrice: ProductPriceModel(
          id: 'price-$id',
          productId: id,
          amount: amount,
          currency: currency,
          validFrom: DateTime(2026, 1, 1),
          createdBy: 'admin',
          createdAt: DateTime(2026, 1, 1),
        ),
      );
    }

    setUp(() {
      repository = LocalCartRepository();
      container = ProviderContainer(
        overrides: [
          cartRepositoryProvider.overrideWithValue(repository),
        ],
      );
    });

    tearDown(() {
      container.dispose();
    });

    // Requirement 1: initial state
    test('1. Initial state is CartInitial before any operation', () {
      final state = container.read(cartControllerProvider);

      expect(state, isA<CartInitial>());
      expect(state.isInitial, isTrue);
      expect(state.isLoading, isFalse);
      expect(state.isLoaded, isFalse);
      expect(state.items, isEmpty);
      expect(state.totalQuantity, equals(0));
      expect(state.itemCount, equals(0));
      expect(state.isEmpty, isTrue);
    });

    // Requirement 2: loadCart مع Cart فارغة
    test('2. loadCart on empty repository transitions to CartLoaded with empty list', () async {
      final controller = container.read(cartControllerProvider.notifier);

      await controller.loadCart();

      final state = container.read(cartControllerProvider);
      expect(state, isA<CartLoaded>());
      expect(state.isLoaded, isTrue);
      expect(state.items, isEmpty);
      expect(state.isEmpty, isTrue);
      expect(state.totalQuantity, equals(0));
      expect(state.itemCount, equals(0));
    });

    // Requirement 3: loadCart مع عناصر
    test('3. loadCart with pre-existing items loads all items and calculates totals', () async {
      final product1 = createSampleProduct(id: 'prod-001', name: 'بن خولاني');
      final product2 = createSampleProduct(id: 'prod-002', name: 'عسل سدر');
      await repository.addProduct(product1, quantity: 2);
      await repository.addProduct(product2, quantity: 3);

      final controller = container.read(cartControllerProvider.notifier);
      await controller.loadCart();

      final state = container.read(cartControllerProvider);
      expect(state, isA<CartLoaded>());
      expect(state.itemCount, equals(2));
      expect(state.totalQuantity, equals(5));
      expect(state.items.first.productId, equals('prod-001'));
      expect(state.items.last.productId, equals('prod-002'));
    });

    // Requirement 4: addItem
    test('4. addItem adds a CartItem and updates controller state to CartLoaded', () async {
      final controller = container.read(cartControllerProvider.notifier);
      final item = CartItem.flat(
        productId: 'prod-001',
        name: 'بن خولاني درجة أولى',
        price: '18500.00',
        currency: 'YER',
        quantity: 3,
      );

      await controller.addItem(item);

      final state = container.read(cartControllerProvider);
      expect(state, isA<CartLoaded>());
      expect(state.itemCount, equals(1));
      expect(state.totalQuantity, equals(3));
      expect(state.items.first.name, equals('بن خولاني درجة أولى'));
      expect(state.items.first.price, equals('18500.00'));
    });

    // Requirement 5: addProduct
    test('5. addProduct adds product snapshot to cart and transitions state', () async {
      final controller = container.read(cartControllerProvider.notifier);
      final product = createSampleProduct(id: 'prod-005', name: 'عسل سدر ملكي');

      await controller.addProduct(product, quantity: 2);

      final state = container.read(cartControllerProvider);
      expect(state, isA<CartLoaded>());
      expect(state.itemCount, equals(1));
      expect(state.totalQuantity, equals(2));
      expect(state.items.first.productId, equals('prod-005'));
      expect(state.items.first.name, equals('عسل سدر ملكي'));
    });

    // Requirement 6: duplicate product → quantity تتحدث
    test('6. Adding duplicate product increments quantity without duplicating item', () async {
      final controller = container.read(cartControllerProvider.notifier);
      final product = createSampleProduct(id: 'prod-001');

      await controller.addProduct(product, quantity: 2);
      expect(container.read(cartControllerProvider).totalQuantity, equals(2));

      // Add same product again with quantity 3
      await controller.addProduct(product, quantity: 3);

      final state = container.read(cartControllerProvider);
      expect(state.itemCount, equals(1), reason: 'Item must not be duplicated');
      expect(state.totalQuantity, equals(5));
      expect(state.items.first.quantity, equals(5));

      // Add same product using addItem
      final item = CartItem.flat(
        productId: 'prod-001',
        name: 'بن خولاني',
        price: '18500.00',
        currency: 'YER',
        quantity: 1,
      );
      await controller.addItem(item);

      final updatedState = container.read(cartControllerProvider);
      expect(updatedState.itemCount, equals(1));
      expect(updatedState.totalQuantity, equals(6));
    });

    // Requirement 7: updateQuantity
    test('7. updateQuantity updates quantity of target item and synchronizes state', () async {
      final controller = container.read(cartControllerProvider.notifier);
      final product = createSampleProduct(id: 'prod-001');
      await controller.addProduct(product, quantity: 2);

      await controller.updateQuantity('prod-001', 8);

      final state = container.read(cartControllerProvider);
      expect(state.items.first.quantity, equals(8));
      expect(state.totalQuantity, equals(8));
    });

    // Requirement 8: removeItem
    test('8. removeItem removes target item from cart and state', () async {
      final controller = container.read(cartControllerProvider.notifier);
      final product1 = createSampleProduct(id: 'prod-001');
      final product2 = createSampleProduct(id: 'prod-002');

      await controller.addProduct(product1, quantity: 1);
      await controller.addProduct(product2, quantity: 4);
      expect(container.read(cartControllerProvider).itemCount, equals(2));

      await controller.removeItem('prod-001');

      final state = container.read(cartControllerProvider);
      expect(state.itemCount, equals(1));
      expect(state.items.first.productId, equals('prod-002'));
      expect(state.totalQuantity, equals(4));

      // Removing non-existent item is safe and idempotent
      await controller.removeItem('non-existent');
      expect(container.read(cartControllerProvider).itemCount, equals(1));
    });

    // Requirement 9: clearCart
    test('9. clearCart empties cart and sets state to empty CartLoaded', () async {
      final controller = container.read(cartControllerProvider.notifier);
      await controller.addProduct(createSampleProduct(id: 'prod-001'), quantity: 2);
      await controller.addProduct(createSampleProduct(id: 'prod-002'), quantity: 3);

      expect(container.read(cartControllerProvider).itemCount, equals(2));

      await controller.clearCart();

      final state = container.read(cartControllerProvider);
      expect(state, isA<CartLoaded>());
      expect(state.items, isEmpty);
      expect(state.isEmpty, isTrue);
      expect(state.totalQuantity, equals(0));
      expect(state.itemCount, equals(0));
    });

    // Requirement 10: loading state
    test('10. loadCart passes through CartLoading state', () async {
      final states = <CartState>[];
      container.listen<CartState>(
        cartControllerProvider,
        (previous, next) => states.add(next),
        fireImmediately: false,
      );

      final controller = container.read(cartControllerProvider.notifier);
      await controller.loadCart();

      expect(states.any((s) => s is CartLoading), isTrue);
      expect(states.last, isA<CartLoaded>());
    });

    // Requirement 11: repository exception → error state
    test('11. Repository exception transitions controller state to CartError', () async {
      final errorRepo = ErrorThrowingCartRepository()..shouldThrowOnGetCart = true;
      final errorContainer = ProviderContainer(
        overrides: [
          cartRepositoryProvider.overrideWithValue(errorRepo),
        ],
      );
      addTearDown(errorContainer.dispose);

      final controller = errorContainer.read(cartControllerProvider.notifier);
      await controller.loadCart();

      final state = errorContainer.read(cartControllerProvider);
      expect(state, isA<CartError>());
      expect((state as CartError).message, isNotEmpty);
    });

    // Requirement 12: unavailable product → error state
    test('12. Attempting to add an unavailable product transitions to CartError', () async {
      final controller = container.read(cartControllerProvider.notifier);
      final unavailableProduct = createSampleProduct(
        id: 'prod-unavail',
        name: 'منتج غير متوفر',
        availabilityStatus: 'unavailable',
      );

      await controller.addProduct(unavailableProduct, quantity: 1);

      final state = container.read(cartControllerProvider);
      expect(state, isA<CartError>());
      expect((state as CartError).message, contains('غير متاح'));
      expect(await repository.isEmpty(), isTrue);
    });

    // Requirement 13: invalid quantity → error state
    test('13. Attempting invalid quantity (<= 0) transitions to CartError', () async {
      final controller = container.read(cartControllerProvider.notifier);
      final product = createSampleProduct();

      // Add with 0 quantity
      await controller.addProduct(product, quantity: 0);
      expect(container.read(cartControllerProvider), isA<CartError>());

      // Add with negative quantity
      await controller.addProduct(product, quantity: -3);
      expect(container.read(cartControllerProvider), isA<CartError>());

      // Add valid product first
      await controller.addProduct(product, quantity: 2);
      expect(container.read(cartControllerProvider), isA<CartLoaded>());

      // Update quantity to 0
      await controller.updateQuantity('prod-001', 0);
      expect(container.read(cartControllerProvider), isA<CartError>());

      // Update quantity to -1
      await controller.updateQuantity('prod-001', -1);
      expect(container.read(cartControllerProvider), isA<CartError>());
    });

    // Requirement 14: totalQuantity
    test('14. totalQuantity accurately accumulates quantities across distinct items', () async {
      final controller = container.read(cartControllerProvider.notifier);

      await controller.addProduct(createSampleProduct(id: 'prod-1'), quantity: 3);
      await controller.addProduct(createSampleProduct(id: 'prod-2'), quantity: 7);
      await controller.addProduct(createSampleProduct(id: 'prod-3'), quantity: 5);

      final state = container.read(cartControllerProvider);
      expect(state.totalQuantity, equals(15));
    });

    // Requirement 15: itemCount
    test('15. itemCount accurately reflects distinct items count regardless of quantity', () async {
      final controller = container.read(cartControllerProvider.notifier);

      await controller.addProduct(createSampleProduct(id: 'prod-1'), quantity: 50);
      await controller.addProduct(createSampleProduct(id: 'prod-2'), quantity: 100);

      final state = container.read(cartControllerProvider);
      expect(state.itemCount, equals(2));
      expect(state.totalQuantity, equals(150));
    });

    // Requirement 16: state لا تسمح بتعديل القائمة داخليًا
    test('16. CartLoaded items list strictly prevents direct external modification', () async {
      final controller = container.read(cartControllerProvider.notifier);
      await controller.addProduct(createSampleProduct(id: 'prod-001'), quantity: 1);

      final state = container.read(cartControllerProvider) as CartLoaded;

      expect(
        () => state.items.add(CartItem.flat(
          productId: 'prod-hack',
          name: 'تسلل',
          price: '0.0',
          currency: 'YER',
        )),
        throwsA(isA<UnsupportedError>()),
      );
      expect(
        () => state.items.removeAt(0),
        throwsA(isA<UnsupportedError>()),
      );
    });

    // Requirement 17: mutation متزامنة لا تنتج state غير متسقة
    test('17. Concurrent mutations are serialized and produce consistent state without lost updates', () async {
      final controller = container.read(cartControllerProvider.notifier);
      final product = createSampleProduct(id: 'prod-race');

      // Dispatch 5 concurrent addProduct operations simultaneously
      await Future.wait([
        controller.addProduct(product, quantity: 1),
        controller.addProduct(product, quantity: 2),
        controller.addProduct(product, quantity: 3),
        controller.addProduct(product, quantity: 4),
        controller.addProduct(product, quantity: 5),
      ]);

      final state = container.read(cartControllerProvider);
      expect(state, isA<CartLoaded>());
      expect(state.itemCount, equals(1));
      // 1 + 2 + 3 + 4 + 5 = 15
      expect(state.totalQuantity, equals(15));
      expect(state.items.first.quantity, equals(15));
    });

    // Additional test: Sanitization of sensitive data in error messages
    test('18. Error messages strictly sanitize sensitive keywords (tokens, passwords, OTPs)', () async {
      final errorRepo = ErrorThrowingCartRepository()..shouldThrowOnAddItem = true;
      final errorContainer = ProviderContainer(
        overrides: [
          cartRepositoryProvider.overrideWithValue(errorRepo),
        ],
      );
      addTearDown(errorContainer.dispose);

      final controller = errorContainer.read(cartControllerProvider.notifier);
      final product = createSampleProduct();

      await controller.addProduct(product);

      final state = errorContainer.read(cartControllerProvider);
      expect(state, isA<CartError>());
      final message = (state as CartError).message.toLowerCase();

      expect(message.contains('password'), isFalse);
      expect(message.contains('otp'), isFalse);
      expect(message.contains('token'), isFalse);
      expect(message.contains('secret'), isFalse);
    });
  });
}
