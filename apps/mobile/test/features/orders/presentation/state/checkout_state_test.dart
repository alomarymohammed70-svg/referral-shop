import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/orders/data/models/order_item_model.dart';
import 'package:mobile/features/orders/data/models/order_model.dart';
import 'package:mobile/features/orders/presentation/state/checkout_state.dart';

void main() {
  group('CheckoutState Unit Tests', () {
    final sampleOrder = OrderModel(
      id: 'ord-100',
      userId: 'usr-001',
      orderNumber: 'ORD-2026-000001',
      idempotencyKey: 'idem-key-1',
      status: OrderStatus.pending,
      subtotal: '18500.00',
      discountAmount: '0.00',
      shippingAmount: '0.00',
      totalAmount: '18500.00',
      currency: 'YER',
      createdAt: DateTime.parse('2026-11-25T19:40:00.000Z'),
      updatedAt: DateTime.parse('2026-11-25T19:40:00.000Z'),
      items: [
        OrderItemModel(
          id: 'item-1',
          orderId: 'ord-100',
          productId: 'prod-001',
          productNameSnapshot: 'بن خولاني درجة أولى',
          unitPriceSnapshot: '18500.00',
          quantity: 1,
          lineTotal: '18500.00',
          createdAt: DateTime.parse('2026-11-25T19:40:00.000Z'),
        ),
      ],
    );

    test('1. CheckoutInitial properties and getters', () {
      const state = CheckoutInitial();

      expect(state.isInitial, isTrue);
      expect(state.isLoading, isFalse);
      expect(state.isSuccess, isFalse);
      expect(state.isError, isFalse);
      expect(state.order, isNull);
      expect(state.errorMessage, isNull);
      expect(state.errorType, isNull);
      expect(state, equals(const CheckoutInitial()));
    });

    test('2. CheckoutLoading properties and getters', () {
      const state = CheckoutLoading();

      expect(state.isInitial, isFalse);
      expect(state.isLoading, isTrue);
      expect(state.isSuccess, isFalse);
      expect(state.isError, isFalse);
      expect(state.order, isNull);
      expect(state.errorMessage, isNull);
      expect(state, equals(const CheckoutLoading()));
    });

    test('3. CheckoutSuccess properties and getters contain OrderModel', () {
      final state = CheckoutSuccess(sampleOrder);

      expect(state.isInitial, isFalse);
      expect(state.isLoading, isFalse);
      expect(state.isSuccess, isTrue);
      expect(state.isError, isFalse);
      expect(state.order, equals(sampleOrder));
      expect(state.order.orderNumber, equals('ORD-2026-000001'));
      expect(state.order.totalAmount, equals('18500.00'));
      expect(state.errorMessage, isNull);
    });

    test('4. CheckoutError properties, getters, and categorization', () {
      const state = CheckoutError(
        'المنتج غير متوفر حالياً',
        errorType: CheckoutErrorType.validation,
        statusCode: 400,
      );

      expect(state.isInitial, isFalse);
      expect(state.isLoading, isFalse);
      expect(state.isSuccess, isFalse);
      expect(state.isError, isTrue);
      expect(state.order, isNull);
      expect(state.errorMessage, equals('المنتج غير متوفر حالياً'));
      expect(state.errorType, equals(CheckoutErrorType.validation));
      expect(state.statusCode, equals(400));
    });

    test('5. equality works for all state variations', () {
      expect(const CheckoutInitial(), equals(const CheckoutInitial()));
      expect(const CheckoutLoading(), equals(const CheckoutLoading()));
      expect(CheckoutSuccess(sampleOrder), equals(CheckoutSuccess(sampleOrder)));
      expect(
        const CheckoutError('خطأ 1', errorType: CheckoutErrorType.network),
        equals(const CheckoutError('خطأ 1', errorType: CheckoutErrorType.network)),
      );
      expect(
        const CheckoutError('خطأ 1', errorType: CheckoutErrorType.network),
        isNot(equals(const CheckoutError('خطأ 2', errorType: CheckoutErrorType.network))),
      );
    });
  });
}
