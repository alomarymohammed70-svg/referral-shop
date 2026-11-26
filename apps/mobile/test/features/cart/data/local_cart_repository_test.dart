import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/cart/data/cart_repository.dart';
import 'package:mobile/features/catalog/data/models/product_model.dart';

void main() {
  group('LocalCartRepository Unit Tests', () {
    late LocalCartRepository repository;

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
    });

    // Requirement 1: Cart فارغة
    test('1. Empty cart returns empty list and correct initial metadata', () async {
      final items = await repository.getCart();

      expect(items, isEmpty);
      expect(await repository.isEmpty(), isTrue);
      expect(await repository.getItemCount(), equals(0));
      expect(await repository.getTotalQuantity(), equals(0));
      expect(await repository.getItem('non-existent-id'), isNull);
      expect(await repository.hasProduct('non-existent-id'), isFalse);
    });

    // Requirement 2: إضافة منتج متاح
    test('2. Adding an available product populates cart item with accurate snapshot', () async {
      final product = createSampleProduct();

      await repository.addProduct(product, quantity: 2);

      final items = await repository.getCart();
      expect(items.length, equals(1));
      expect(await repository.isEmpty(), isFalse);
      expect(await repository.getItemCount(), equals(1));
      expect(await repository.getTotalQuantity(), equals(2));

      final item = items.first;
      expect(item.productId, equals('prod-001'));
      expect(item.name, equals('بن خولاني درجة أولى'));
      expect(item.image, equals('products/coffee.jpg'));
      expect(item.price, equals('18500.00'));
      expect(item.currency, equals('YER'));
      expect(item.availability, equals('available'));
      expect(item.isAvailable, isTrue);
      expect(item.quantity, equals(2));

      expect(await repository.hasProduct('prod-001'), isTrue);
      final fetched = await repository.getItem('prod-001');
      expect(fetched, equals(item));
    });

    // Requirement 3: إضافة نفس المنتج مرة ثانية → quantity تزيد
    test('3. Adding the same product again increments quantity instead of duplicating', () async {
      final product = createSampleProduct();

      // First addition: quantity 2
      await repository.addProduct(product, quantity: 2);
      expect(await repository.getTotalQuantity(), equals(2));
      expect(await repository.getItemCount(), equals(1));

      // Second addition of same product: quantity 3
      await repository.addProduct(product, quantity: 3);

      final items = await repository.getCart();
      expect(items.length, equals(1), reason: 'Must not create a duplicate item');
      expect(items.first.quantity, equals(5));
      expect(await repository.getTotalQuantity(), equals(5));
      expect(await repository.getItemCount(), equals(1));

      // Third addition using addItem(CartItem)
      final extraItem = CartItem.flat(
        productId: 'prod-001',
        name: 'بن خولاني درجة أولى',
        price: '18500.00',
        currency: 'YER',
        quantity: 1,
      );
      await repository.addItem(extraItem);

      final itemsAfterThird = await repository.getCart();
      expect(itemsAfterThird.length, equals(1));
      expect(itemsAfterThird.first.quantity, equals(6));
      expect(await repository.getTotalQuantity(), equals(6));
    });

    // Requirement 4: تحديث quantity
    test('4. updateQuantity updates the quantity of an existing item', () async {
      final product = createSampleProduct();
      await repository.addProduct(product, quantity: 2);

      await repository.updateQuantity('prod-001', 7);

      final items = await repository.getCart();
      expect(items.length, equals(1));
      expect(items.first.quantity, equals(7));
      expect(await repository.getTotalQuantity(), equals(7));

      // Updating a non-existent item throws CartItemNotFoundException
      expect(
        () => repository.updateQuantity('unknown-id', 3),
        throwsA(isA<CartItemNotFoundException>()),
      );
    });

    // Requirement 5: إزالة item
    test('5. removeItem removes item from cart and is idempotent for non-existing', () async {
      final product1 = createSampleProduct(id: 'prod-001', name: 'بن خولاني');
      final product2 = createSampleProduct(id: 'prod-002', name: 'عسل سدر');

      await repository.addProduct(product1, quantity: 1);
      await repository.addProduct(product2, quantity: 3);

      expect(await repository.getItemCount(), equals(2));
      expect(await repository.getTotalQuantity(), equals(4));

      // Remove product 1
      await repository.removeItem('prod-001');

      final itemsAfterRemove = await repository.getCart();
      expect(itemsAfterRemove.length, equals(1));
      expect(itemsAfterRemove.first.productId, equals('prod-002'));
      expect(await repository.hasProduct('prod-001'), isFalse);
      expect(await repository.hasProduct('prod-002'), isTrue);
      expect(await repository.getTotalQuantity(), equals(3));

      // Removing non-existent item does not crash or corrupt cart
      await repository.removeItem('non-existent-product');
      expect((await repository.getCart()).length, equals(1));
    });

    // Requirement 6: clearCart
    test('6. clearCart removes all items and resets cart to empty', () async {
      final product1 = createSampleProduct(id: 'prod-001');
      final product2 = createSampleProduct(id: 'prod-002');
      final product3 = createSampleProduct(id: 'prod-003');

      await repository.addProduct(product1, quantity: 1);
      await repository.addProduct(product2, quantity: 2);
      await repository.addProduct(product3, quantity: 4);

      expect(await repository.getItemCount(), equals(3));
      expect(await repository.getTotalQuantity(), equals(7));

      await repository.clearCart();

      final items = await repository.getCart();
      expect(items, isEmpty);
      expect(await repository.isEmpty(), isTrue);
      expect(await repository.getItemCount(), equals(0));
      expect(await repository.getTotalQuantity(), equals(0));
    });

    // Requirement 7: منع quantity = 0 أو negative
    test('7. Prohibits quantity = 0 or negative across add and update operations', () async {
      final product = createSampleProduct();

      // Adding with quantity 0
      expect(
        () => repository.addProduct(product, quantity: 0),
        throwsA(isA<InvalidCartQuantityException>()),
      );

      // Adding with negative quantity
      expect(
        () => repository.addProduct(product, quantity: -5),
        throwsA(isA<InvalidCartQuantityException>()),
      );

      // Cart remains empty after rejected additions
      expect(await repository.isEmpty(), isTrue);

      // Add valid item first
      await repository.addProduct(product, quantity: 3);

      // Updating quantity to 0
      expect(
        () => repository.updateQuantity('prod-001', 0),
        throwsA(isA<InvalidCartQuantityException>()),
      );

      // Updating quantity to negative
      expect(
        () => repository.updateQuantity('prod-001', -1),
        throwsA(isA<InvalidCartQuantityException>()),
      );

      // Cart quantity remains unchanged at 3
      final item = await repository.getItem('prod-001');
      expect(item?.quantity, equals(3));
    });

    // Requirement 8: منع إضافة product غير متاح
    test('8. Prohibits adding unavailable product and keeps cart unchanged', () async {
      final unavailableProduct = createSampleProduct(
        id: 'prod-unavail',
        name: 'منتج منتهي الصلاحية أو غير متوفر',
        availabilityStatus: 'unavailable',
      );

      expect(
        () => repository.addProduct(unavailableProduct, quantity: 1),
        throwsA(isA<ProductUnavailableException>()),
      );

      // Cart remains empty
      expect(await repository.isEmpty(), isTrue);
      expect(await repository.hasProduct('prod-unavail'), isFalse);

      // Adding unavailable CartItem via addItem
      const unavailableSnapshot = CartProductSnapshot(
        name: 'منتج غير متاح',
        price: '500.00',
        currency: 'YER',
        availability: 'unavailable',
      );
      final unavailableItem = CartItem(
        productId: 'prod-unavail-2',
        product: unavailableSnapshot,
        quantity: 1,
      );

      expect(
        () => repository.addItem(unavailableItem),
        throwsA(isA<ProductUnavailableException>()),
      );
      expect(await repository.isEmpty(), isTrue);
    });

    // Requirement 9: عدم فقدان دقة السعر
    test('9. Exact price precision is strictly preserved without double/floating-point conversion', () async {
      final testPrices = [
        '18500.00',
        '0.0001',
        '999999999999.99',
        '125.500',
        '38000.00',
      ];

      for (var i = 0; i < testPrices.length; i++) {
        final priceStr = testPrices[i];
        final product = createSampleProduct(
          id: 'prod-$i',
          name: 'منتج بدقة $priceStr',
          amount: priceStr,
        );

        await repository.addProduct(product, quantity: 1);
      }

      final items = await repository.getCart();
      expect(items.length, equals(testPrices.length));

      for (var i = 0; i < testPrices.length; i++) {
        final item = items.firstWhere((it) => it.productId == 'prod-$i');
        expect(
          item.price,
          equals(testPrices[i]),
          reason: 'Price string must exactly match without float rounding',
        );
      }
    });

    // Requirement 10: عدم وجود duplicate productId داخل cart
    test('10. Guaranteed unique productIds without duplicate items in cart', () async {
      final productA = createSampleProduct(id: 'prod-A', name: 'منتج أ');
      final productB = createSampleProduct(id: 'prod-B', name: 'منتج ب');

      // Sequence: Add A, Add B, Add A again, Add B again
      await repository.addProduct(productA, quantity: 2);
      await repository.addProduct(productB, quantity: 1);
      await repository.addProduct(productA, quantity: 3);
      await repository.addProduct(productB, quantity: 4);

      final items = await repository.getCart();

      // Distinct items count
      expect(items.length, equals(2));

      final productIds = items.map((i) => i.productId).toList();
      final uniqueProductIds = productIds.toSet();

      expect(
        productIds.length,
        equals(uniqueProductIds.length),
        reason: 'No duplicate productIds must exist in the cart',
      );
      expect(uniqueProductIds, containsAll(['prod-A', 'prod-B']));

      // Quantities accumulated properly
      final itemA = items.firstWhere((i) => i.productId == 'prod-A');
      final itemB = items.firstWhere((i) => i.productId == 'prod-B');

      expect(itemA.quantity, equals(5));
      expect(itemB.quantity, equals(5));
      expect(await repository.getTotalQuantity(), equals(10));
    });

    // Requirement 11: Riverpod Provider resolution
    test('11. Riverpod cartRepositoryProvider resolves to LocalCartRepository', () {
      final container = ProviderContainer();
      addTearDown(container.dispose);

      final repo = container.read(cartRepositoryProvider);

      expect(repo, isA<CartRepositoryContract>());
      expect(repo, isA<LocalCartRepository>());
    });

    // Requirement 12: LocalCartRepository with initial items
    test('12. LocalCartRepository can be pre-populated with initial items', () async {
      final initialItem = CartItem.flat(
        productId: 'prod-init',
        name: 'منتج أولي',
        price: '5000.00',
        currency: 'YER',
        quantity: 2,
      );

      final prePopulatedRepo = LocalCartRepository(
        initialItems: {initialItem.productId: initialItem},
      );

      expect(await prePopulatedRepo.getItemCount(), equals(1));
      expect(await prePopulatedRepo.hasProduct('prod-init'), isTrue);
      expect(await prePopulatedRepo.getTotalQuantity(), equals(2));
    });
  });
}
