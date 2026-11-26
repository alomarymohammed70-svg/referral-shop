import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/cart/domain/models/cart_item.dart';
import 'package:mobile/features/cart/presentation/state/cart_state.dart';

void main() {
  group('CartState Unit Tests', () {
    final sampleItem1 = CartItem.flat(
      productId: 'prod-001',
      name: 'بن خولاني',
      price: '18500.00',
      currency: 'YER',
      quantity: 2,
    );
    final sampleItem2 = CartItem.flat(
      productId: 'prod-002',
      name: 'عسل سدر',
      price: '38000.00',
      currency: 'YER',
      quantity: 3,
    );

    test('1. CartInitial has correct default getter values', () {
      const state = CartInitial();

      expect(state.isInitial, isTrue);
      expect(state.isLoading, isFalse);
      expect(state.isLoaded, isFalse);
      expect(state.isError, isFalse);
      expect(state.items, isEmpty);
      expect(state.totalQuantity, equals(0));
      expect(state.itemCount, equals(0));
      expect(state.isEmpty, isTrue);
      expect(state.hasItems, isFalse);
    });

    test('2. CartLoading has correct getter values', () {
      const state = CartLoading();

      expect(state.isInitial, isFalse);
      expect(state.isLoading, isTrue);
      expect(state.isLoaded, isFalse);
      expect(state.isError, isFalse);
      expect(state.items, isEmpty);
      expect(state.totalQuantity, equals(0));
      expect(state.itemCount, equals(0));
      expect(state.isEmpty, isTrue);
      expect(state.hasItems, isFalse);
    });

    test('3. CartLoaded computes totalQuantity, itemCount, and emptiness accurately', () {
      final state = CartLoaded([sampleItem1, sampleItem2]);

      expect(state.isInitial, isFalse);
      expect(state.isLoading, isFalse);
      expect(state.isLoaded, isTrue);
      expect(state.isError, isFalse);
      expect(state.items.length, equals(2));
      expect(state.itemCount, equals(2));
      expect(state.totalQuantity, equals(5)); // 2 + 3
      expect(state.isEmpty, isFalse);
      expect(state.hasItems, isTrue);
    });

    test('4. CartLoaded with empty list has correct getters', () {
      final state = CartLoaded(const []);

      expect(state.items, isEmpty);
      expect(state.itemCount, equals(0));
      expect(state.totalQuantity, equals(0));
      expect(state.isEmpty, isTrue);
      expect(state.hasItems, isFalse);
    });

    test('5. CartLoaded enforces unmodifiable list preventing external mutation', () {
      final state = CartLoaded([sampleItem1]);

      expect(
        () => state.items.add(sampleItem2),
        throwsA(isA<UnsupportedError>()),
      );
      expect(
        () => state.items.removeAt(0),
        throwsA(isA<UnsupportedError>()),
      );
      expect(
        () => state.items.clear(),
        throwsA(isA<UnsupportedError>()),
      );
    });

    test('6. CartError has message and correct getter values', () {
      const state = CartError('فشل الاتصال');

      expect(state.isInitial, isFalse);
      expect(state.isLoading, isFalse);
      expect(state.isLoaded, isFalse);
      expect(state.isError, isTrue);
      expect(state.message, equals('فشل الاتصال'));
      expect(state.items, isEmpty);
      expect(state.totalQuantity, equals(0));
      expect(state.itemCount, equals(0));
      expect(state.isEmpty, isTrue);
      expect(state.hasItems, isFalse);
    });

    test('7. Value equality and hashCode work across all CartState types', () {
      const init1 = CartInitial();
      const init2 = CartInitial();
      expect(init1, equals(init2));
      expect(init1.hashCode, equals(init2.hashCode));

      const loading1 = CartLoading();
      const loading2 = CartLoading();
      expect(loading1, equals(loading2));
      expect(loading1.hashCode, equals(loading2.hashCode));

      final loaded1 = CartLoaded([sampleItem1]);
      final loaded2 = CartLoaded([sampleItem1]);
      final loaded3 = CartLoaded([sampleItem2]);
      expect(loaded1, equals(loaded2));
      expect(loaded1.hashCode, equals(loaded2.hashCode));
      expect(loaded1, isNot(equals(loaded3)));

      const error1 = CartError('خطأ');
      const error2 = CartError('خطأ');
      const error3 = CartError('خطأ مختلف');
      expect(error1, equals(error2));
      expect(error1.hashCode, equals(error2.hashCode));
      expect(error1, isNot(equals(error3)));
    });
  });
}
