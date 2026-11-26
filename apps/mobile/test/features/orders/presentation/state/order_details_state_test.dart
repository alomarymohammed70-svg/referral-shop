import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/orders/data/models/order_item_model.dart';
import 'package:mobile/features/orders/data/models/order_model.dart';
import 'package:mobile/features/orders/presentation/state/order_details_state.dart';

void main() {
  group('OrderDetailsState Unit Tests', () {
    final sampleOrder = OrderModel(
      id: 'ord-101',
      userId: 'user-001',
      orderNumber: 'ORD-2026-000043',
      idempotencyKey: 'idem-101',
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
          id: 'item-101',
          orderId: 'ord-101',
          productId: 'prod-101',
          productNameSnapshot: 'بن خولاني درجة أولى',
          unitPriceSnapshot: '18500.00',
          quantity: 2,
          lineTotal: '37000.00',
          createdAt: DateTime.parse('2026-11-25T19:40:00.000Z'),
        ),
      ],
    );

    test('1. OrderDetailsInitial properties and equality', () {
      const state1 = OrderDetailsInitial();
      const state2 = OrderDetailsInitial();

      expect(state1.isInitial, isTrue);
      expect(state1.isLoading, isFalse);
      expect(state1.isSuccess, isFalse);
      expect(state1.isNotFound, isFalse);
      expect(state1.isError, isFalse);
      expect(state1.order, isNull);
      expect(state1.errorMessage, isNull);
      expect(state1.errorType, isNull);
      expect(state1, equals(state2));
      expect(state1.hashCode, equals(state2.hashCode));
      expect(state1.toString(), contains('OrderDetailsInitial'));
    });

    test('2. OrderDetailsLoading properties and equality', () {
      const loading1 = OrderDetailsLoading(orderId: 'ord-101');
      const loading2 = OrderDetailsLoading(orderId: 'ord-101');
      const diffLoading = OrderDetailsLoading(orderId: 'ord-999');

      expect(loading1.isLoading, isTrue);
      expect(loading1.orderId, equals('ord-101'));
      expect(loading1.order, isNull);
      expect(loading1, equals(loading2));
      expect(loading1.hashCode, equals(loading2.hashCode));
      expect(loading1, isNot(equals(diffLoading)));
      expect(loading1.toString(), contains('OrderDetailsLoading(orderId: ord-101)'));
    });

    test('3. OrderDetailsSuccess properties and equality', () {
      final success1 = OrderDetailsSuccess(sampleOrder);
      final success2 = OrderDetailsSuccess(sampleOrder);

      expect(success1.isSuccess, isTrue);
      expect(success1.isLoading, isFalse);
      expect(success1.order, equals(sampleOrder));
      expect(success1.order.orderNumber, equals('ORD-2026-000043'));
      expect(success1, equals(success2));
      expect(success1.hashCode, equals(success2.hashCode));
      expect(success1.toString(), contains('ORD-2026-000043'));
    });

    test('4. OrderDetailsNotFound properties and equality', () {
      const notFound1 = OrderDetailsNotFound(
        orderId: 'ord-missing',
        message: 'الطلب غير موجود',
      );
      const notFound2 = OrderDetailsNotFound(
        orderId: 'ord-missing',
        message: 'الطلب غير موجود',
      );
      const diffNotFound = OrderDetailsNotFound(
        orderId: 'ord-diff',
        message: 'الطلب غير موجود',
      );

      expect(notFound1.isNotFound, isTrue);
      expect(notFound1.isLoading, isFalse);
      expect(notFound1.orderId, equals('ord-missing'));
      expect(notFound1.errorMessage, equals('الطلب غير موجود'));
      expect(notFound1, equals(notFound2));
      expect(notFound1.hashCode, equals(notFound2.hashCode));
      expect(notFound1, isNot(equals(diffNotFound)));
      expect(notFound1.toString(), contains('OrderDetailsNotFound'));
    });

    test('5. OrderDetailsError properties, error types, and equality', () {
      const error1 = OrderDetailsError(
        'حدث خطأ في الخادم',
        errorType: OrderDetailsErrorType.server,
        orderId: 'ord-101',
      );
      const error2 = OrderDetailsError(
        'حدث خطأ في الخادم',
        errorType: OrderDetailsErrorType.server,
        orderId: 'ord-101',
      );
      const diffError = OrderDetailsError(
        'خطأ في الشبكة',
        errorType: OrderDetailsErrorType.network,
        orderId: 'ord-101',
      );

      expect(error1.isError, isTrue);
      expect(error1.isLoading, isFalse);
      expect(error1.errorMessage, equals('حدث خطأ في الخادم'));
      expect(error1.errorType, equals(OrderDetailsErrorType.server));
      expect(error1.orderId, equals('ord-101'));
      expect(error1, equals(error2));
      expect(error1.hashCode, equals(error2.hashCode));
      expect(error1, isNot(equals(diffError)));
      expect(error1.toString(), contains('OrderDetailsError'));
    });
  });
}
