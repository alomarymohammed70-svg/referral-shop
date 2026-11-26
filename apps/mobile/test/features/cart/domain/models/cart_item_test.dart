import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/cart/domain/models/cart_item.dart';
import 'package:mobile/features/catalog/data/models/product_model.dart';

void main() {
  group('CartProductSnapshot Unit Tests', () {
    test('1. fromProduct maps catalog ProductModel properties correctly', () {
      final product = ProductModel(
        id: 'prod-001',
        name: 'بن خولاني درجة أولى',
        description: 'بن يمني ممتاز',
        availabilityStatus: 'available',
        status: 'active',
        createdBy: 'admin',
        updatedBy: 'admin',
        createdAt: DateTime(2026, 1, 1),
        updatedAt: DateTime(2026, 1, 2),
        images: [
          ProductImageModel(
            id: 'img-1',
            productId: 'prod-001',
            storageKey: 'https://images.example.com/coffee.jpg',
            isPrimary: true,
            sortOrder: 0,
            createdAt: DateTime(2026, 1, 1),
          ),
        ],
        currentPrice: ProductPriceModel(
          id: 'price-1',
          productId: 'prod-001',
          amount: '18500.00',
          currency: 'YER',
          validFrom: DateTime(2026, 1, 1),
          createdBy: 'admin',
          createdAt: DateTime(2026, 1, 1),
        ),
      );

      final snapshot = CartProductSnapshot.fromProduct(product);

      expect(snapshot.name, equals('بن خولاني درجة أولى'));
      expect(snapshot.image, equals('https://images.example.com/coffee.jpg'));
      expect(snapshot.price, equals('18500.00'));
      expect(snapshot.currency, equals('YER'));
      expect(snapshot.availability, equals('available'));
      expect(snapshot.isAvailable, isTrue);
    });

    test('2. fromJson and toJson roundtrip preserves exact values', () {
      final json = {
        'name': 'عسل سدر دوعني ملكي',
        'image': 'products/honey.jpg',
        'price': '38000.00',
        'currency': 'YER',
        'availability': 'available',
      };

      final snapshot = CartProductSnapshot.fromJson(json);

      expect(snapshot.name, equals('عسل سدر دوعني ملكي'));
      expect(snapshot.image, equals('products/honey.jpg'));
      expect(snapshot.price, equals('38000.00'));
      expect(snapshot.currency, equals('YER'));
      expect(snapshot.availability, equals('available'));
      expect(snapshot.isAvailable, isTrue);

      final serialized = snapshot.toJson();
      expect(serialized['name'], equals('عسل سدر دوعني ملكي'));
      expect(serialized['price'], equals('38000.00'));
      expect(serialized['currency'], equals('YER'));
      expect(serialized['image'], equals('products/honey.jpg'));
      expect(serialized['availability'], equals('available'));
    });

    test('3. copyWith creates new instance with overridden fields', () {
      const original = CartProductSnapshot(
        name: 'منتج قديم',
        image: 'img.jpg',
        price: '1000.00',
        currency: 'YER',
        availability: 'available',
      );

      final updated = original.copyWith(
        name: 'منتج محدث',
        price: '1200.00',
      );

      expect(updated.name, equals('منتج محدث'));
      expect(updated.price, equals('1200.00'));
      expect(updated.image, equals('img.jpg'));
      expect(updated.currency, equals('YER'));
      expect(updated.availability, equals('available'));
    });

    test('4. value equality and hashCode work correctly', () {
      const snap1 = CartProductSnapshot(
        name: 'بن خولاني',
        image: 'img.jpg',
        price: '18500.00',
        currency: 'YER',
        availability: 'available',
      );
      const snap2 = CartProductSnapshot(
        name: 'بن خولاني',
        image: 'img.jpg',
        price: '18500.00',
        currency: 'YER',
        availability: 'available',
      );
      const snap3 = CartProductSnapshot(
        name: 'بن خولاني مختلف',
        image: 'img.jpg',
        price: '18500.00',
        currency: 'YER',
        availability: 'available',
      );

      expect(snap1, equals(snap2));
      expect(snap1.hashCode, equals(snap2.hashCode));
      expect(snap1, isNot(equals(snap3)));
    });
  });

  group('CartItem Unit Tests', () {
    ProductModel createSampleProduct({
      String id = 'prod-001',
      String name = 'بن خولاني درجة أولى',
      String availabilityStatus = 'available',
      String amount = '18500.00',
      String currency = 'YER',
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
        currentPrice: ProductPriceModel(
          id: 'price-1',
          productId: id,
          amount: amount,
          currency: currency,
          validFrom: DateTime(2026, 1, 1),
          createdBy: 'admin',
          createdAt: DateTime(2026, 1, 1),
        ),
      );
    }

    test('1. fromProduct constructs valid CartItem with default quantity 1', () {
      final product = createSampleProduct();
      final item = CartItem.fromProduct(product);

      expect(item.productId, equals('prod-001'));
      expect(item.name, equals('بن خولاني درجة أولى'));
      expect(item.price, equals('18500.00'));
      expect(item.currency, equals('YER'));
      expect(item.quantity, equals(1));
      expect(item.isAvailable, isTrue);
      expect(item.availability, equals('available'));
    });

    test('2. fromProduct with custom positive quantity works', () {
      final product = createSampleProduct();
      final item = CartItem.fromProduct(product, quantity: 4);

      expect(item.quantity, equals(4));
    });

    test('3. fromProduct throws ProductUnavailableException when product is unavailable', () {
      final unavailableProduct = createSampleProduct(availabilityStatus: 'unavailable');

      expect(
        () => CartItem.fromProduct(unavailableProduct),
        throwsA(isA<ProductUnavailableException>()),
      );
    });

    test('4. fromProduct throws InvalidCartQuantityException when quantity <= 0', () {
      final product = createSampleProduct();

      expect(
        () => CartItem.fromProduct(product, quantity: 0),
        throwsA(isA<InvalidCartQuantityException>()),
      );
      expect(
        () => CartItem.fromProduct(product, quantity: -2),
        throwsA(isA<InvalidCartQuantityException>()),
      );
    });

    test('5. fromSnapshot validates availability and positive quantity', () {
      const availableSnapshot = CartProductSnapshot(
        name: 'عسل سدر',
        price: '38000.00',
        currency: 'YER',
        availability: 'available',
      );
      const unavailableSnapshot = CartProductSnapshot(
        name: 'عسل سدر',
        price: '38000.00',
        currency: 'YER',
        availability: 'unavailable',
      );

      final validItem = CartItem.fromSnapshot(
        productId: 'prod-002',
        snapshot: availableSnapshot,
        quantity: 2,
      );
      expect(validItem.productId, equals('prod-002'));
      expect(validItem.quantity, equals(2));

      expect(
        () => CartItem.fromSnapshot(
          productId: 'prod-002',
          snapshot: unavailableSnapshot,
          quantity: 1,
        ),
        throwsA(isA<ProductUnavailableException>()),
      );

      expect(
        () => CartItem.fromSnapshot(
          productId: 'prod-002',
          snapshot: availableSnapshot,
          quantity: 0,
        ),
        throwsA(isA<InvalidCartQuantityException>()),
      );
    });

    test('6. flat factory validates availability and positive quantity', () {
      final item = CartItem.flat(
        productId: 'prod-003',
        name: 'بهارات يمنية مشكلة',
        price: '2500.00',
        currency: 'YER',
        quantity: 3,
      );

      expect(item.productId, equals('prod-003'));
      expect(item.name, equals('بهارات يمنية مشكلة'));
      expect(item.price, equals('2500.00'));
      expect(item.quantity, equals(3));
      expect(item.isAvailable, isTrue);

      expect(
        () => CartItem.flat(
          productId: 'prod-003',
          name: 'بهارات',
          price: '2500.00',
          currency: 'YER',
          quantity: 0,
        ),
        throwsA(isA<InvalidCartQuantityException>()),
      );

      expect(
        () => CartItem.flat(
          productId: 'prod-003',
          name: 'بهارات',
          price: '2500.00',
          currency: 'YER',
          availability: 'unavailable',
          quantity: 1,
        ),
        throwsA(isA<ProductUnavailableException>()),
      );
    });

    test('7. fromJson and toJson roundtrip with nested product structure', () {
      final json = {
        'productId': 'prod-001',
        'product': {
          'name': 'بن خولاني درجة أولى',
          'image': 'coffee.jpg',
          'price': '18500.00',
          'currency': 'YER',
          'availability': 'available',
        },
        'quantity': 3,
      };

      final item = CartItem.fromJson(json);

      expect(item.productId, equals('prod-001'));
      expect(item.name, equals('بن خولاني درجة أولى'));
      expect(item.image, equals('coffee.jpg'));
      expect(item.price, equals('18500.00'));
      expect(item.currency, equals('YER'));
      expect(item.quantity, equals(3));

      final serialized = item.toJson();
      expect(serialized['productId'], equals('prod-001'));
      expect(serialized['quantity'], equals(3));
      expect(serialized['product']['name'], equals('بن خولاني درجة أولى'));
      expect(serialized['product']['price'], equals('18500.00'));
    });

    test('8. fromJson handles flat json format seamlessly', () {
      final flatJson = {
        'productId': 'prod-002',
        'name': 'عسل سدر دوعني ملكي',
        'image': 'honey.jpg',
        'price': '38000.00',
        'currency': 'YER',
        'availability': 'available',
        'quantity': 2,
      };

      final item = CartItem.fromJson(flatJson);

      expect(item.productId, equals('prod-002'));
      expect(item.name, equals('عسل سدر دوعني ملكي'));
      expect(item.price, equals('38000.00'));
      expect(item.quantity, equals(2));
    });

    test('9. copyWith updates quantity and preserves snapshot', () {
      final item = CartItem.flat(
        productId: 'prod-001',
        name: 'بن خولاني',
        price: '18500.00',
        currency: 'YER',
        quantity: 2,
      );

      final updated = item.copyWith(quantity: 5);

      expect(updated.productId, equals('prod-001'));
      expect(updated.quantity, equals(5));
      expect(updated.name, equals('بن خولاني'));
      expect(updated.price, equals('18500.00'));
    });

    test('10. copyWith throws InvalidCartQuantityException if new quantity <= 0', () {
      final item = CartItem.flat(
        productId: 'prod-001',
        name: 'بن خولاني',
        price: '18500.00',
        currency: 'YER',
        quantity: 2,
      );

      expect(
        () => item.copyWith(quantity: 0),
        throwsA(isA<InvalidCartQuantityException>()),
      );
      expect(
        () => item.copyWith(quantity: -1),
        throwsA(isA<InvalidCartQuantityException>()),
      );
    });

    test('11. value equality and hashCode work correctly', () {
      final item1 = CartItem.flat(
        productId: 'prod-001',
        name: 'بن خولاني',
        price: '18500.00',
        currency: 'YER',
        quantity: 2,
      );
      final item2 = CartItem.flat(
        productId: 'prod-001',
        name: 'بن خولاني',
        price: '18500.00',
        currency: 'YER',
        quantity: 2,
      );
      final item3 = CartItem.flat(
        productId: 'prod-001',
        name: 'بن خولاني',
        price: '18500.00',
        currency: 'YER',
        quantity: 3,
      );

      expect(item1, equals(item2));
      expect(item1.hashCode, equals(item2.hashCode));
      expect(item1, isNot(equals(item3)));
    });
  });
}
