import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/orders/data/exceptions/order_exceptions.dart';
import 'package:mobile/features/orders/data/models/create_order_request.dart';
import 'package:mobile/features/orders/data/models/order_item_model.dart';
import 'package:mobile/features/orders/data/models/order_model.dart';
import 'package:mobile/features/orders/data/repositories/order_repository.dart';
import 'package:mobile/features/orders/presentation/controllers/orders_list_controller.dart';
import 'package:mobile/features/orders/presentation/state/orders_list_state.dart';

class FakeOrderRepository implements OrderRepositoryContract {
  List<OrderModel> ordersToReturn = [];
  OrderException? errorToThrow;
  int getMyOrdersCallCount = 0;
  int getOrderByIdCallCount = 0;

  @override
  Future<List<OrderModel>> getMyOrders() async {
    getMyOrdersCallCount++;
    if (errorToThrow != null) throw errorToThrow!;
    return ordersToReturn;
  }

  @override
  Future<OrderModel> getOrderById(String id) async {
    getOrderByIdCallCount++;
    if (errorToThrow != null) throw errorToThrow!;
    if (ordersToReturn.isNotEmpty) return ordersToReturn.first;
    throw const OrderNotFoundException('Order not found');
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
  group('OrdersListController Unit Tests', () {
    late FakeOrderRepository fakeRepository;
    late ProviderContainer container;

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

    test('1. starts with OrdersListInitial', () {
      final state = container.read(ordersListControllerProvider);
      expect(state, isA<OrdersListInitial>());
      expect(state.isInitial, isTrue);
      expect(state.orders, isEmpty);
    });

    test('2. loadOrders fetches orders successfully and emits OrdersListLoaded', () async {
      fakeRepository.ordersToReturn = [sampleOrder];
      final controller = container.read(ordersListControllerProvider.notifier);

      final future = controller.loadOrders();
      expect(container.read(ordersListControllerProvider), isA<OrdersListLoading>());

      await future;

      final state = container.read(ordersListControllerProvider);
      expect(state, isA<OrdersListLoaded>());
      expect(state.isLoaded, isTrue);
      expect(state.orders.length, equals(1));
      expect(state.orders.first.orderNumber, equals('ORD-2026-000001'));
      expect(fakeRepository.getMyOrdersCallCount, equals(1));
    });

    test('3. loadOrders with empty list emits OrdersListEmpty', () async {
      fakeRepository.ordersToReturn = [];
      final controller = container.read(ordersListControllerProvider.notifier);

      await controller.loadOrders();

      final state = container.read(ordersListControllerProvider);
      expect(state, isA<OrdersListEmpty>());
      expect(state.isEmpty, isTrue);
      expect(state.orders, isEmpty);
      expect(fakeRepository.getMyOrdersCallCount, equals(1));
    });

    test('4. 401 Unauthorized emits OrdersListError with unauthorized errorType', () async {
      fakeRepository.errorToThrow = const OrderUnauthorizedException('جلسة منتهية');
      final controller = container.read(ordersListControllerProvider.notifier);

      await controller.loadOrders();

      final state = container.read(ordersListControllerProvider);
      expect(state, isA<OrdersListError>());
      expect(state.isError, isTrue);
      expect(state.errorType, equals(OrdersListErrorType.unauthorized));
      expect(state.errorMessage, contains('جلسة منتهية'));
    });

    test('5. network error emits OrdersListError with network errorType', () async {
      fakeRepository.errorToThrow = const OrderNetworkException('فشل الاتصال بالخادم');
      final controller = container.read(ordersListControllerProvider.notifier);

      await controller.loadOrders();

      final state = container.read(ordersListControllerProvider);
      expect(state, isA<OrdersListError>());
      expect(state.errorType, equals(OrdersListErrorType.network));
      expect(state.errorMessage, contains('فشل الاتصال بالخادم'));
    });

    test('6. server error emits OrdersListError with server errorType', () async {
      fakeRepository.errorToThrow = const OrderServerException('خطأ داخلي في الخادم', 500);
      final controller = container.read(ordersListControllerProvider.notifier);

      await controller.loadOrders();

      final state = container.read(ordersListControllerProvider);
      expect(state, isA<OrdersListError>());
      expect(state.errorType, equals(OrdersListErrorType.server));
      expect(state.errorMessage, contains('خطأ داخلي في الخادم'));
    });

    test('7. retry calls loadOrders again and re-attempts fetch', () async {
      fakeRepository.errorToThrow = const OrderNetworkException('فشل الاتصال');
      final controller = container.read(ordersListControllerProvider.notifier);

      await controller.loadOrders();
      expect(container.read(ordersListControllerProvider), isA<OrdersListError>());
      expect(fakeRepository.getMyOrdersCallCount, equals(1));

      // Resolve error and retry
      fakeRepository.errorToThrow = null;
      fakeRepository.ordersToReturn = [sampleOrder];

      await controller.retry();

      final state = container.read(ordersListControllerProvider);
      expect(state, isA<OrdersListLoaded>());
      expect(state.orders.length, equals(1));
      expect(fakeRepository.getMyOrdersCallCount, equals(2));
    });

    test('8. refresh preserves previous orders in OrdersListLoading during reload', () async {
      fakeRepository.ordersToReturn = [sampleOrder];
      final controller = container.read(ordersListControllerProvider.notifier);

      // Initial load
      await controller.loadOrders();
      expect(container.read(ordersListControllerProvider), isA<OrdersListLoaded>());

      // Trigger refresh
      final refreshFuture = controller.refresh();

      // State while loading should carry previousOrders
      final loadingState = container.read(ordersListControllerProvider);
      expect(loadingState, isA<OrdersListLoading>());
      expect((loadingState as OrdersListLoading).isRefreshing, isTrue);
      expect(loadingState.orders.length, equals(1));

      await refreshFuture;

      final finalState = container.read(ordersListControllerProvider);
      expect(finalState, isA<OrdersListLoaded>());
      expect(fakeRepository.getMyOrdersCallCount, equals(2));
    });

    test('9. prevents concurrent duplicate in-flight loadOrders calls', () async {
      fakeRepository.ordersToReturn = [sampleOrder];
      final controller = container.read(ordersListControllerProvider.notifier);

      // Fire multiple requests concurrently
      final f1 = controller.loadOrders();
      final f2 = controller.loadOrders();
      final f3 = controller.refresh();

      await Future.wait([f1, f2, f3]);

      // Only 1 network request should have been dispatched
      expect(fakeRepository.getMyOrdersCallCount, equals(1));
      expect(container.read(ordersListControllerProvider), isA<OrdersListLoaded>());
    });
  });
}
