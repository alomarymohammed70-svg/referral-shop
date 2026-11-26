import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/orders/data/models/order_item_model.dart';
import 'package:mobile/features/orders/data/models/order_model.dart';
import 'package:mobile/features/orders/presentation/state/orders_list_state.dart';

void main() {
  group('OrdersListState Unit Tests', () {
    final sampleOrder = OrderModel(
      id: 'ord-001',
      userId: 'user-001',
      orderNumber: 'ORD-2026-000001',
      idempotencyKey: 'idem-001',
      status: OrderStatus.pending,
      subtotal: '37000.00',
      discountAmount: '0.00',
      shippingAmount: '0.00',
      totalAmount: '37000.00',
      currency: 'YER',
      createdAt: DateTime.parse('2026-11-25T19:40:00.000Z'),
      updatedAt: DateTime.parse('2026-11-25T19:40:00.000Z'),
      items: [
        OrderItemModel(
          id: 'item-001',
          orderId: 'ord-001',
          productId: 'prod-001',
          productNameSnapshot: 'بن خولاني درجة أولى',
          unitPriceSnapshot: '18500.00',
          quantity: 2,
          lineTotal: '37000.00',
          createdAt: DateTime.parse('2026-11-25T19:40:00.000Z'),
        ),
      ],
    );

    test('1. OrdersListInitial properties and equality', () {
      const state1 = OrdersListInitial();
      const state2 = OrdersListInitial();

      expect(state1.isInitial, isTrue);
      expect(state1.isLoading, isFalse);
      expect(state1.isLoaded, isFalse);
      expect(state1.isEmpty, isFalse);
      expect(state1.isError, isFalse);
      expect(state1.orders, isEmpty);
      expect(state1.errorMessage, isNull);
      expect(state1.errorType, isNull);
      expect(state1, equals(state2));
      expect(state1.hashCode, equals(state2.hashCode));
      expect(state1.toString(), contains('OrdersListInitial'));
    });

    test('2. OrdersListLoading properties, refresh indicator, and equality', () {
      const initialLoading = OrdersListLoading();
      final refreshLoading = OrdersListLoading(previousOrders: [sampleOrder]);

      expect(initialLoading.isLoading, isTrue);
      expect(initialLoading.isRefreshing, isFalse);
      expect(initialLoading.orders, isEmpty);

      expect(refreshLoading.isLoading, isTrue);
      expect(refreshLoading.isRefreshing, isTrue);
      expect(refreshLoading.orders.length, equals(1));
      expect(refreshLoading.orders.first.orderNumber, equals('ORD-2026-000001'));

      final duplicateLoading = OrdersListLoading(previousOrders: [sampleOrder]);
      expect(refreshLoading, equals(duplicateLoading));
      expect(refreshLoading.hashCode, equals(duplicateLoading.hashCode));
      expect(initialLoading, isNot(equals(refreshLoading)));
    });

    test('3. OrdersListLoaded properties, count, and equality', () {
      final loaded1 = OrdersListLoaded([sampleOrder]);
      final loaded2 = OrdersListLoaded([sampleOrder]);

      expect(loaded1.isLoaded, isTrue);
      expect(loaded1.isLoading, isFalse);
      expect(loaded1.isEmpty, isFalse);
      expect(loaded1.count, equals(1));
      expect(loaded1.orders.first.id, equals('ord-001'));
      expect(loaded1, equals(loaded2));
      expect(loaded1.hashCode, equals(loaded2.hashCode));
      expect(loaded1.toString(), contains('count: 1'));
    });

    test('4. OrdersListEmpty properties and equality', () {
      const empty1 = OrdersListEmpty();
      const empty2 = OrdersListEmpty();

      expect(empty1.isEmpty, isTrue);
      expect(empty1.isLoaded, isFalse);
      expect(empty1.isLoading, isFalse);
      expect(empty1.orders, isEmpty);
      expect(empty1, equals(empty2));
      expect(empty1.hashCode, equals(empty2.hashCode));
      expect(empty1.toString(), contains('OrdersListEmpty'));
    });

    test('5. OrdersListError properties, error types, and equality', () {
      const error1 = OrdersListError(
        'حدث خطأ في الخادم',
        errorType: OrdersListErrorType.server,
      );
      const error2 = OrdersListError(
        'حدث خطأ في الخادم',
        errorType: OrdersListErrorType.server,
      );
      const diffError = OrdersListError(
        'فشل في الاتصال',
        errorType: OrdersListErrorType.network,
      );

      expect(error1.isError, isTrue);
      expect(error1.isLoading, isFalse);
      expect(error1.errorMessage, equals('حدث خطأ في الخادم'));
      expect(error1.errorType, equals(OrdersListErrorType.server));
      expect(error1, equals(error2));
      expect(error1.hashCode, equals(error2.hashCode));
      expect(error1, isNot(equals(diffError)));
      expect(error1.toString(), contains('OrdersListError'));
    });
  });
}
