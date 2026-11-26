import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/orders/data/exceptions/order_exceptions.dart';
import 'package:mobile/features/orders/data/models/create_order_request.dart';
import 'package:mobile/features/orders/data/models/order_item_model.dart';
import 'package:mobile/features/orders/data/models/order_model.dart';
import 'package:mobile/features/orders/data/repositories/order_repository.dart';
import 'package:mobile/features/orders/presentation/controllers/order_details_controller.dart';
import 'package:mobile/features/orders/presentation/state/order_details_state.dart';

class FakeOrderRepository implements OrderRepositoryContract {
  OrderModel? orderToReturn;
  OrderException? errorToThrow;
  int getOrderByIdCallCount = 0;
  String? lastRequestedId;

  @override
  Future<OrderModel> getOrderById(String id) async {
    getOrderByIdCallCount++;
    lastRequestedId = id;
    if (errorToThrow != null) throw errorToThrow!;
    if (orderToReturn != null) return orderToReturn!;
    throw const OrderNotFoundException('Order not found');
  }

  @override
  Future<List<OrderModel>> getMyOrders() async {
    throw UnimplementedError();
  }

  @override
  Future<OrderModel> createOrder(
    CreateOrderRequest request, {
    String? idempotencyKey,
  }) async {
    throw UnimplementedError();
  }
}

void main() {
  group('OrderDetailsController Unit Tests', () {
    late FakeOrderRepository fakeRepository;
    late ProviderContainer container;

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

    setUp(() {
      fakeRepository = FakeOrderRepository();
      container = ProviderContainer(
        overrides: [
          orderRepositoryProvider.overrideWithValue(fakeRepository),
        ],
      );
    });

    tearDown(() {
      container.dispose();
    });

    test('1. starts with OrderDetailsInitial', () {
      final state = container.read(orderDetailsControllerProvider);
      expect(state, isA<OrderDetailsInitial>());
      expect(state.isInitial, isTrue);
      expect(state.order, isNull);
    });

    test('2. loadOrder fetches order successfully and emits OrderDetailsSuccess', () async {
      fakeRepository.orderToReturn = sampleOrder;
      final controller = container.read(orderDetailsControllerProvider.notifier);

      final future = controller.loadOrder('ord-101');
      expect(
        container.read(orderDetailsControllerProvider),
        equals(const OrderDetailsLoading(orderId: 'ord-101')),
      );

      await future;

      final state = container.read(orderDetailsControllerProvider);
      expect(state, isA<OrderDetailsSuccess>());
      expect(state.isSuccess, isTrue);
      expect(state.order, equals(sampleOrder));
      expect(state.order?.orderNumber, equals('ORD-2026-000043'));
      expect(fakeRepository.getOrderByIdCallCount, equals(1));
      expect(fakeRepository.lastRequestedId, equals('ord-101'));
      expect(controller.activeOrderId, equals('ord-101'));
    });

    test('3. 404 OrderNotFoundException emits OrderDetailsNotFound', () async {
      fakeRepository.errorToThrow = const OrderNotFoundException('الطلب غير موجود');
      final controller = container.read(orderDetailsControllerProvider.notifier);

      await controller.loadOrder('missing-id');

      final state = container.read(orderDetailsControllerProvider);
      expect(state, isA<OrderDetailsNotFound>());
      expect(state.isNotFound, isTrue);
      expect((state as OrderDetailsNotFound).orderId, equals('missing-id'));
      expect(state.errorMessage, contains('الطلب غير موجود'));
      expect(fakeRepository.getOrderByIdCallCount, equals(1));
    });

    test('4. 401 Unauthorized emits OrderDetailsError with unauthorized type', () async {
      fakeRepository.errorToThrow = const OrderUnauthorizedException('جلسة منتهية');
      final controller = container.read(orderDetailsControllerProvider.notifier);

      await controller.loadOrder('ord-101');

      final state = container.read(orderDetailsControllerProvider);
      expect(state, isA<OrderDetailsError>());
      expect(state.isError, isTrue);
      expect(state.errorType, equals(OrderDetailsErrorType.unauthorized));
      expect(state.errorMessage, contains('جلسة منتهية'));
    });

    test('5. network error emits OrderDetailsError with network type', () async {
      fakeRepository.errorToThrow = const OrderNetworkException('تعذر الاتصال بالخادم');
      final controller = container.read(orderDetailsControllerProvider.notifier);

      await controller.loadOrder('ord-101');

      final state = container.read(orderDetailsControllerProvider);
      expect(state, isA<OrderDetailsError>());
      expect(state.errorType, equals(OrderDetailsErrorType.network));
      expect(state.errorMessage, contains('تعذر الاتصال بالخادم'));
    });

    test('6. server error emits OrderDetailsError with server type', () async {
      fakeRepository.errorToThrow = const OrderServerException('خطأ داخلي في الخادم', 500);
      final controller = container.read(orderDetailsControllerProvider.notifier);

      await controller.loadOrder('ord-101');

      final state = container.read(orderDetailsControllerProvider);
      expect(state, isA<OrderDetailsError>());
      expect(state.errorType, equals(OrderDetailsErrorType.server));
      expect(state.errorMessage, contains('خطأ داخلي في الخادم'));
    });

    test('7. retry calls loadOrder again for the active order ID', () async {
      fakeRepository.errorToThrow = const OrderNetworkException('فشل الاتصال');
      final controller = container.read(orderDetailsControllerProvider.notifier);

      await controller.loadOrder('ord-101');
      expect(container.read(orderDetailsControllerProvider), isA<OrderDetailsError>());
      expect(fakeRepository.getOrderByIdCallCount, equals(1));

      // Resolve error and retry
      fakeRepository.errorToThrow = null;
      fakeRepository.orderToReturn = sampleOrder;

      await controller.retry();

      final state = container.read(orderDetailsControllerProvider);
      expect(state, isA<OrderDetailsSuccess>());
      expect(state.order?.orderNumber, equals('ORD-2026-000043'));
      expect(fakeRepository.getOrderByIdCallCount, equals(2));
    });

    test('8. duplicate load prevention skips concurrent requests for the same order ID', () async {
      fakeRepository.orderToReturn = sampleOrder;
      final controller = container.read(orderDetailsControllerProvider.notifier);

      // Fire multiple requests for the same ID concurrently
      final f1 = controller.loadOrder('ord-101');
      final f2 = controller.loadOrder('ord-101');
      final f3 = controller.loadOrder('ord-101');

      await Future.wait([f1, f2, f3]);

      // Only 1 repository call should have been made
      expect(fakeRepository.getOrderByIdCallCount, equals(1));
      expect(container.read(orderDetailsControllerProvider), isA<OrderDetailsSuccess>());
    });

    test('9. empty or whitespace order ID is ignored without calling repository', () async {
      final controller = container.read(orderDetailsControllerProvider.notifier);

      await controller.loadOrder('');
      await controller.loadOrder('   ');

      expect(fakeRepository.getOrderByIdCallCount, equals(0));
      expect(container.read(orderDetailsControllerProvider), isA<OrderDetailsInitial>());
    });

    test('10. orderDetailsFutureProvider fetches single order directly', () async {
      fakeRepository.orderToReturn = sampleOrder;

      final result = await container.read(orderDetailsFutureProvider('ord-101').future);

      expect(result.id, equals('ord-101'));
      expect(result.orderNumber, equals('ORD-2026-000043'));
      expect(fakeRepository.getOrderByIdCallCount, equals(1));
    });
  });
}
