import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/orders/data/datasources/order_remote_data_source.dart';
import 'package:mobile/features/orders/data/exceptions/order_exceptions.dart';
import 'package:mobile/features/orders/data/models/create_order_request.dart';
import 'package:mobile/features/orders/data/models/order_item_model.dart';
import 'package:mobile/features/orders/data/models/order_model.dart';
import 'package:mobile/features/orders/data/repositories/order_repository.dart';

class FakeOrderRemoteDataSource implements OrderRemoteDataSourceContract {
  CreateOrderRequest? lastRequest;
  String? lastIdempotencyKey;
  int createOrderCallCount = 0;
  OrderException? errorToThrow;

  final OrderModel defaultOrder = OrderModel(
    id: 'ord-123',
    userId: 'user-001',
    orderNumber: 'ORD-2026-000001',
    idempotencyKey: 'test-key',
    status: OrderStatus.pending,
    subtotal: '25000.00',
    discountAmount: '0.00',
    shippingAmount: '0.00',
    totalAmount: '25000.00',
    currency: 'YER',
    createdAt: DateTime.parse('2026-11-25T19:40:00.000Z'),
    updatedAt: DateTime.parse('2026-11-25T19:40:00.000Z'),
    items: [
      OrderItemModel(
        id: 'item-1',
        orderId: 'ord-123',
        productId: 'prod-001',
        productNameSnapshot: 'عسل سدر دوعني',
        unitPriceSnapshot: '25000.00',
        quantity: 1,
        lineTotal: '25000.00',
        createdAt: DateTime.parse('2026-11-25T19:40:00.000Z'),
      ),
    ],
  );

  @override
  Future<OrderModel> createOrder(
    CreateOrderRequest request, {
    required String idempotencyKey,
  }) async {
    createOrderCallCount++;
    lastRequest = request;
    lastIdempotencyKey = idempotencyKey;

    if (errorToThrow != null) {
      throw errorToThrow!;
    }

    return defaultOrder;
  }

  @override
  Future<List<OrderModel>> getMyOrders() async {
    if (errorToThrow != null) throw errorToThrow!;
    return [defaultOrder];
  }

  @override
  Future<OrderModel> getOrderById(String id) async {
    if (errorToThrow != null) throw errorToThrow!;
    return defaultOrder;
  }
}

void main() {
  group('OrderRepository Unit Tests', () {
    const validRequest = CreateOrderRequest(
      items: [
        CreateOrderItemRequest(productId: 'prod-001', quantity: 1),
      ],
    );

    test('1. successful createOrder auto-generates a valid idempotency key if none provided', () async {
      final fakeDataSource = FakeOrderRemoteDataSource();
      final repository = OrderRepository(remoteDataSource: fakeDataSource);

      final order = await repository.createOrder(validRequest);

      expect(fakeDataSource.createOrderCallCount, equals(1));
      expect(fakeDataSource.lastRequest, equals(validRequest));
      expect(fakeDataSource.lastIdempotencyKey, isNotNull);
      expect(fakeDataSource.lastIdempotencyKey!.length, equals(36));
      expect(order.orderNumber, equals('ORD-2026-000001'));
    });

    test('2. repeated request with same idempotency key preserves and reuses the exact key without regenerating', () async {
      final fakeDataSource = FakeOrderRemoteDataSource();
      final repository = OrderRepository(remoteDataSource: fakeDataSource);

      const retryKey = 'fixed-user-session-checkout-key-999';

      // First attempt
      final order1 = await repository.createOrder(
        validRequest,
        idempotencyKey: retryKey,
      );
      expect(fakeDataSource.lastIdempotencyKey, equals(retryKey));

      // Retry attempt (e.g. user retried or client retried after timeout)
      final order2 = await repository.createOrder(
        validRequest,
        idempotencyKey: retryKey,
      );

      // Verifies the exact same idempotency key was forwarded both times
      expect(fakeDataSource.createOrderCallCount, equals(2));
      expect(fakeDataSource.lastIdempotencyKey, equals(retryKey));
      expect(order1.orderNumber, equals(order2.orderNumber));
    });

    test('3. empty items array throws OrderValidationException before contacting data source', () async {
      final fakeDataSource = FakeOrderRemoteDataSource();
      final repository = OrderRepository(remoteDataSource: fakeDataSource);

      expect(
        () => repository.createOrder(const CreateOrderRequest(items: [])),
        throwsA(isA<OrderValidationException>()),
      );
      expect(fakeDataSource.createOrderCallCount, equals(0));
    });

    test('4. propagates 400 OrderValidationException', () async {
      final fakeDataSource = FakeOrderRemoteDataSource()
        ..errorToThrow = const OrderValidationException('Product is not available', statusCode: 400);
      final repository = OrderRepository(remoteDataSource: fakeDataSource);

      expect(
        () => repository.createOrder(validRequest),
        throwsA(isA<OrderValidationException>().having(
          (e) => e.statusCode,
          'statusCode',
          equals(400),
        )),
      );
    });

    test('5. propagates 401 OrderUnauthorizedException', () async {
      final fakeDataSource = FakeOrderRemoteDataSource()
        ..errorToThrow = const OrderUnauthorizedException();
      final repository = OrderRepository(remoteDataSource: fakeDataSource);

      expect(
        () => repository.createOrder(validRequest),
        throwsA(isA<OrderUnauthorizedException>().having(
          (e) => e.statusCode,
          'statusCode',
          equals(401),
        )),
      );
    });

    test('6. propagates 404 OrderNotFoundException', () async {
      final fakeDataSource = FakeOrderRemoteDataSource()
        ..errorToThrow = const OrderNotFoundException('Order not found');
      final repository = OrderRepository(remoteDataSource: fakeDataSource);

      expect(
        () => repository.getOrderById('missing-order-id'),
        throwsA(isA<OrderNotFoundException>().having(
          (e) => e.statusCode,
          'statusCode',
          equals(404),
        )),
      );
    });

    test('7. propagates 409 OrderConflictException', () async {
      final fakeDataSource = FakeOrderRemoteDataSource()
        ..errorToThrow = const OrderConflictException('Idempotency conflict');
      final repository = OrderRepository(remoteDataSource: fakeDataSource);

      expect(
        () => repository.createOrder(validRequest, idempotencyKey: 'reused-key'),
        throwsA(isA<OrderConflictException>().having(
          (e) => e.statusCode,
          'statusCode',
          equals(409),
        )),
      );
    });

    test('8. getMyOrders delegates to remote data source and returns list', () async {
      final fakeDataSource = FakeOrderRemoteDataSource();
      final repository = OrderRepository(remoteDataSource: fakeDataSource);

      final orders = await repository.getMyOrders();

      expect(orders.length, equals(1));
      expect(orders.first.orderNumber, equals('ORD-2026-000001'));
    });

    test('9. getOrderById delegates to remote data source and returns order', () async {
      final fakeDataSource = FakeOrderRemoteDataSource();
      final repository = OrderRepository(remoteDataSource: fakeDataSource);

      final order = await repository.getOrderById('ord-123');

      expect(order.id, equals('ord-123'));
    });
  });
}
