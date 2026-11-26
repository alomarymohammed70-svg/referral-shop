import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/cart/domain/models/cart_item.dart';
import 'package:mobile/features/orders/data/exceptions/order_exceptions.dart';
import 'package:mobile/features/orders/data/models/create_order_request.dart';
import 'package:mobile/features/orders/data/models/order_item_model.dart';
import 'package:mobile/features/orders/data/models/order_model.dart';
import 'package:mobile/features/orders/data/repositories/order_repository.dart';
import 'package:mobile/features/orders/presentation/controllers/checkout_controller.dart';

class FakeOrderRepository implements OrderRepositoryContract {
  CreateOrderRequest? lastRequest;
  String? lastIdempotencyKey;
  int createOrderCallCount = 0;
  OrderException? errorToThrow;
  Duration? simulatedDelay;

  final OrderModel defaultOrder = OrderModel(
    id: 'ord-999',
    userId: 'usr-123',
    orderNumber: 'ORD-2026-000099',
    idempotencyKey: 'idem-key-test',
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
        id: 'item-1',
        orderId: 'ord-999',
        productId: 'prod-001',
        productNameSnapshot: 'بن خولاني درجة أولى',
        unitPriceSnapshot: '18500.00',
        quantity: 2,
        lineTotal: '37000.00',
        createdAt: DateTime.parse('2026-11-25T19:40:00.000Z'),
      ),
    ],
  );

  @override
  Future<OrderModel> createOrder(
    CreateOrderRequest request, {
    String? idempotencyKey,
  }) async {
    createOrderCallCount++;
    lastRequest = request;
    lastIdempotencyKey = idempotencyKey;

    if (simulatedDelay != null) {
      await Future<void>.delayed(simulatedDelay!);
    }

    if (errorToThrow != null) {
      throw errorToThrow!;
    }

    return defaultOrder;
  }

  @override
  Future<List<OrderModel>> getMyOrders() async => [defaultOrder];

  @override
  Future<OrderModel> getOrderById(String id) async => defaultOrder;
}

void main() {
  group('CheckoutController Unit Tests', () {
    late FakeOrderRepository fakeRepo;
    late ProviderContainer container;

    const sampleCartProductSnapshot = CartProductSnapshot(
      name: 'بن خولاني درجة أولى',
      image: 'https://example.com/coffee.jpg',
      price: '18500.00',
      currency: 'YER',
      availability: 'available',
    );

    const sampleCartItem = CartItem(
      productId: 'prod-001',
      product: sampleCartProductSnapshot,
      quantity: 2,
    );

    setUp(() {
      fakeRepo = FakeOrderRepository();
      container = ProviderContainer(
        overrides: [
          orderRepositoryProvider.overrideWithValue(fakeRepo),
        ],
      );
    });

    tearDown(() {
      container.dispose();
    });

    test('1. initial state is CheckoutInitial', () {
      final state = container.read(checkoutControllerProvider);
      final controller = container.read(checkoutControllerProvider.notifier);

      expect(state, isA<CheckoutInitial>());
      expect(state.isInitial, isTrue);
      expect(controller.currentIdempotencyKey, isNull);
    });

    test('2. successful submit transitions from loading to CheckoutSuccess with OrderModel', () async {
      final states = <CheckoutState>[];
      container.listen(
        checkoutControllerProvider,
        (previous, next) => states.add(next),
      );

      final controller = container.read(checkoutControllerProvider.notifier);
      final success = await controller.submitOrder(
        cartItems: [sampleCartItem],
      );

      expect(success, isTrue);
      expect(fakeRepo.createOrderCallCount, equals(1));

      // Verify sequence of states: CheckoutLoading -> CheckoutSuccess
      expect(states.length, equals(2));
      expect(states[0], isA<CheckoutLoading>());
      expect(states[1], isA<CheckoutSuccess>());

      final finalState = container.read(checkoutControllerProvider) as CheckoutSuccess;
      expect(finalState.order.id, equals('ord-999'));
      expect(finalState.order.orderNumber, equals('ORD-2026-000099'));
      expect(finalState.order.totalAmount, equals('37000.00'));
      expect(finalState.order.items.length, equals(1));
    });

    test('3. extracts strictly productId and quantity from CartItem, sending no client prices or totals', () async {
      final controller = container.read(checkoutControllerProvider.notifier);
      await controller.submitOrder(
        cartItems: [sampleCartItem],
      );

      expect(fakeRepo.lastRequest, isNotNull);
      final request = fakeRepo.lastRequest!;
      expect(request.items.length, equals(1));
      expect(request.items.first.productId, equals('prod-001'));
      expect(request.items.first.quantity, equals(2));

      // Strict check: request JSON contains ONLY items with productId and quantity
      final json = request.toJson();
      final itemJson = (json['items'] as List).first as Map<String, dynamic>;
      expect(itemJson.keys, unorderedEquals(['productId', 'quantity']));
    });

    test('4. duplicate submit prevention ignores second call while first is in Loading state', () async {
      fakeRepo.simulatedDelay = const Duration(milliseconds: 50);
      final controller = container.read(checkoutControllerProvider.notifier);

      // Launch first submit
      final future1 = controller.submitOrder(cartItems: [sampleCartItem]);

      // Controller state is now CheckoutLoading
      expect(container.read(checkoutControllerProvider).isLoading, isTrue);

      // Attempt second submit while first is still running
      final future2 = controller.submitOrder(cartItems: [sampleCartItem]);

      final result2 = await future2;
      final result1 = await future1;

      expect(result1, isTrue);
      expect(result2, isFalse); // Ignored and prevented!
      expect(fakeRepo.createOrderCallCount, equals(1)); // Only called once!
    });

    test('5. 400 validation error transitions to CheckoutError with validation type and status 400', () async {
      fakeRepo.errorToThrow = const OrderValidationException(
        'المنتج غير متوفر حالياً بالمخزون',
        statusCode: 400,
      );
      final controller = container.read(checkoutControllerProvider.notifier);

      final success = await controller.submitOrder(cartItems: [sampleCartItem]);

      expect(success, isFalse);
      final state = container.read(checkoutControllerProvider);
      expect(state.isError, isTrue);

      final errorState = state as CheckoutError;
      expect(errorState.errorType, equals(CheckoutErrorType.validation));
      expect(errorState.statusCode, equals(400));
      expect(errorState.message, contains('المنتج غير متوفر حالياً'));
    });

    test('6. 401 unauthorized error transitions to CheckoutError with unauthorized type and status 401', () async {
      fakeRepo.errorToThrow = const OrderUnauthorizedException();
      final controller = container.read(checkoutControllerProvider.notifier);

      final success = await controller.submitOrder(cartItems: [sampleCartItem]);

      expect(success, isFalse);
      final state = container.read(checkoutControllerProvider);
      expect(state.isError, isTrue);

      final errorState = state as CheckoutError;
      expect(errorState.errorType, equals(CheckoutErrorType.unauthorized));
      expect(errorState.statusCode, equals(401));
      expect(errorState.message, contains('يلزم تسجيل الدخول'));
    });

    test('7. 404 not found error transitions to CheckoutError with notFound type and status 404', () async {
      fakeRepo.errorToThrow = const OrderNotFoundException('المنتج المحدد غير موجود');
      final controller = container.read(checkoutControllerProvider.notifier);

      final success = await controller.submitOrder(cartItems: [sampleCartItem]);

      expect(success, isFalse);
      final state = container.read(checkoutControllerProvider);
      expect(state.isError, isTrue);

      final errorState = state as CheckoutError;
      expect(errorState.errorType, equals(CheckoutErrorType.notFound));
      expect(errorState.statusCode, equals(404));
      expect(errorState.message, contains('غير موجود'));
    });

    test('8. 409 conflict error transitions to CheckoutError with conflict type and status 409', () async {
      fakeRepo.errorToThrow = const OrderConflictException('تعارض في مفتاح الطلب');
      final controller = container.read(checkoutControllerProvider.notifier);

      final success = await controller.submitOrder(cartItems: [sampleCartItem]);

      expect(success, isFalse);
      final state = container.read(checkoutControllerProvider);
      expect(state.isError, isTrue);

      final errorState = state as CheckoutError;
      expect(errorState.errorType, equals(CheckoutErrorType.conflict));
      expect(errorState.statusCode, equals(409));
      expect(errorState.message, contains('تعارض في مفتاح الطلب'));
    });

    test('9. network and server errors transition to respective CheckoutError types', () async {
      // Test Network error
      fakeRepo.errorToThrow = const OrderNetworkException('تعذر الاتصال بالخادم');
      final controller = container.read(checkoutControllerProvider.notifier);

      final netSuccess = await controller.submitOrder(cartItems: [sampleCartItem]);
      expect(netSuccess, isFalse);
      final netState = container.read(checkoutControllerProvider) as CheckoutError;
      expect(netState.errorType, equals(CheckoutErrorType.network));

      // Test Server error
      fakeRepo.errorToThrow = const OrderServerException('خطأ خادم', 500);
      final srvSuccess = await controller.submitOrder(cartItems: [sampleCartItem]);
      expect(srvSuccess, isFalse);
      final srvState = container.read(checkoutControllerProvider) as CheckoutError;
      expect(srvState.errorType, equals(CheckoutErrorType.server));
    });

    test('10. idempotency key is preserved across retries of a failed submit without generating a new key', () async {
      fakeRepo.errorToThrow = const OrderNetworkException('Network drop');
      final controller = container.read(checkoutControllerProvider.notifier);

      // First submit attempt: fails due to network drop
      await controller.submitOrder(cartItems: [sampleCartItem]);
      final firstKey = fakeRepo.lastIdempotencyKey;
      expect(firstKey, isNotNull);
      expect(controller.currentIdempotencyKey, equals(firstKey));

      // Server recovers; retry submission
      fakeRepo.errorToThrow = null;
      final retrySuccess = await controller.submitOrder(cartItems: [sampleCartItem]);

      expect(retrySuccess, isTrue);
      final secondKey = fakeRepo.lastIdempotencyKey;

      // STRICT IDEMPOTENCY CHECK: Same key reused on retry!
      expect(secondKey, equals(firstKey));
      expect(fakeRepo.createOrderCallCount, equals(2));
    });

    test('11. empty cart submission immediately sets validation error without calling repository', () async {
      final controller = container.read(checkoutControllerProvider.notifier);

      final success = await controller.submitOrder(cartItems: []);

      expect(success, isFalse);
      expect(fakeRepo.createOrderCallCount, equals(0));
      final state = container.read(checkoutControllerProvider);
      expect(state.isError, isTrue);
      expect((state as CheckoutError).errorType, equals(CheckoutErrorType.validation));
      expect(state.message, contains('السلة فارغة'));
    });

    test('12. error sanitization redacts cookies, tokens, and sensitive auth data', () async {
      fakeRepo.errorToThrow = const OrderValidationException(
        'فشل مع webdev_app_session=secret_token_12345 و Bearer eyJhbGciOi...',
        statusCode: 400,
      );
      final controller = container.read(checkoutControllerProvider.notifier);

      await controller.submitOrder(cartItems: [sampleCartItem]);

      final errorState = container.read(checkoutControllerProvider) as CheckoutError;
      expect(errorState.message.contains('secret_token_12345'), isFalse);
      expect(errorState.message.contains('eyJhbGciOi'), isFalse);
      expect(errorState.message, contains('[REDACTED]'));
    });

    test('13. reset restores state to CheckoutInitial and clears active idempotency key', () async {
      final controller = container.read(checkoutControllerProvider.notifier);

      await controller.submitOrder(cartItems: [sampleCartItem]);
      expect(container.read(checkoutControllerProvider).isSuccess, isTrue);

      controller.reset();

      expect(container.read(checkoutControllerProvider).isInitial, isTrue);
      expect(controller.currentIdempotencyKey, isNull);
    });

    test('14. direct submission of CreateOrderItemRequest items list', () async {
      final controller = container.read(checkoutControllerProvider.notifier);

      final success = await controller.submitOrder(
        items: const [
          CreateOrderItemRequest(productId: 'prod-002', quantity: 3),
        ],
      );

      expect(success, isTrue);
      expect(fakeRepo.lastRequest?.items.first.productId, equals('prod-002'));
      expect(fakeRepo.lastRequest?.items.first.quantity, equals(3));
    });
  });
}
