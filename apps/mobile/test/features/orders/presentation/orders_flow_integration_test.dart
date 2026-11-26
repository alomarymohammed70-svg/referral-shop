import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_theme.dart';
import 'package:mobile/features/cart/data/cart_repository.dart';
import 'package:mobile/features/cart/presentation/pages/cart_page.dart';
import 'package:mobile/features/catalog/data/models/product_model.dart';
import 'package:mobile/features/catalog/data/repositories/product_repository.dart';
import 'package:mobile/features/orders/data/exceptions/order_exceptions.dart';
import 'package:mobile/features/orders/data/models/create_order_request.dart';
import 'package:mobile/features/orders/data/models/order_item_model.dart';
import 'package:mobile/features/orders/data/models/order_model.dart';
import 'package:mobile/features/orders/data/repositories/order_repository.dart';
import 'package:mobile/features/orders/presentation/pages/checkout_page.dart';
import 'package:mobile/features/orders/presentation/pages/order_details_page.dart';
import 'package:mobile/features/orders/presentation/pages/orders_list_page.dart';
import 'package:mobile/features/orders/presentation/widgets/order_card.dart';

class FakeCartRepository implements CartRepositoryContract {
  List<CartItem> items = [];
  int clearCartCallCount = 0;

  FakeCartRepository({List<CartItem>? initialItems}) {
    if (initialItems != null) items = List.from(initialItems);
  }

  @override
  Future<List<CartItem>> getCart() async => List.unmodifiable(items);

  @override
  Future<void> addItem(CartItem item) async => items.add(item);

  @override
  Future<void> addProduct(ProductModel product, {int quantity = 1}) async {}

  @override
  Future<void> updateQuantity(String productId, int quantity) async {
    final idx = items.indexWhere((i) => i.productId == productId);
    if (idx >= 0) items[idx] = items[idx].copyWith(quantity: quantity);
  }

  @override
  Future<void> removeItem(String productId) async {
    items.removeWhere((i) => i.productId == productId);
  }

  @override
  Future<void> clearCart() async {
    clearCartCallCount++;
    items.clear();
  }

  @override
  Future<CartItem?> getItem(String productId) async {
    final idx = items.indexWhere((i) => i.productId == productId);
    return idx >= 0 ? items[idx] : null;
  }

  @override
  Future<bool> hasProduct(String productId) async =>
      items.any((i) => i.productId == productId);

  @override
  Future<int> getTotalQuantity() async =>
      items.fold<int>(0, (sum, i) => sum + i.quantity);

  @override
  Future<int> getItemCount() async => items.length;

  @override
  Future<bool> isEmpty() async => items.isEmpty;
}

class FakeOrderRepository implements OrderRepositoryContract {
  CreateOrderRequest? lastCreatedRequest;
  String? lastIdempotencyKey;
  OrderModel? orderToReturnOnCreate;
  List<OrderModel> ordersListToReturn = [];
  OrderModel? orderDetailsToReturn;
  String? lastRequestedOrderDetailsId;

  @override
  Future<OrderModel> createOrder(
    CreateOrderRequest request, {
    String? idempotencyKey,
  }) async {
    lastCreatedRequest = request;
    lastIdempotencyKey = idempotencyKey;
    if (orderToReturnOnCreate != null) {
      return orderToReturnOnCreate!;
    }
    throw const OrderServerException('Failed to create order');
  }

  @override
  Future<List<OrderModel>> getMyOrders() async {
    return ordersListToReturn;
  }

  @override
  Future<OrderModel> getOrderById(String id) async {
    lastRequestedOrderDetailsId = id;
    if (orderDetailsToReturn != null) {
      return orderDetailsToReturn!;
    }
    throw const OrderNotFoundException('الطلب غير موجود.');
  }
}

class FakeCatalogRepository implements ProductRepositoryContract {
  @override
  Future<List<ProductModel>> getProducts() async => [];

  @override
  Future<ProductModel> getProductById(String id) async => throw UnimplementedError();
}

void main() {
  group('Orders Flow End-to-End Integration Tests', () {
    late FakeCartRepository fakeCartRepository;
    late FakeOrderRepository fakeOrderRepository;
    late FakeCatalogRepository fakeCatalogRepository;

    const sampleProductSnapshot = CartProductSnapshot(
      name: 'عسل سدر جبلي فاخر',
      image: null,
      price: '18500.00',
      currency: 'YER',
      availability: 'AVAILABLE',
    );

    final sampleCartItem = CartItem(
      productId: 'prod-001',
      product: sampleProductSnapshot,
      quantity: 2,
    );

    final serverOrderItem = OrderItemModel(
      id: 'item-001',
      orderId: 'ord-001',
      productId: 'prod-001',
      productNameSnapshot: 'عسل سدر جبلي فاخر',
      unitPriceSnapshot: '18500.00',
      quantity: 2,
      lineTotal: '37000.00',
      createdAt: DateTime.parse('2026-11-25T18:00:00.000Z'),
    );

    final serverOrder = OrderModel(
      id: 'ord-001',
      userId: 'usr-001',
      orderNumber: 'ORD-2026-000043',
      idempotencyKey: 'idem-test-key-001',
      status: OrderStatus.pending,
      subtotal: '37000.00',
      discountAmount: '0.00',
      shippingAmount: '0.00',
      totalAmount: '37000.00',
      currency: 'YER',
      customerNameSnapshot: 'أحمد علي',
      customerPhoneSnapshot: '777123456',
      customerAddressSnapshot: 'صنعاء - شارع حدة',
      createdAt: DateTime.parse('2026-11-25T18:00:00.000Z'),
      updatedAt: DateTime.parse('2026-11-25T18:00:00.000Z'),
      items: [serverOrderItem],
    );

    setUp(() {
      fakeCartRepository = FakeCartRepository(initialItems: [sampleCartItem]);
      fakeOrderRepository = FakeOrderRepository();
      fakeCatalogRepository = FakeCatalogRepository();
      fakeOrderRepository.orderToReturnOnCreate = serverOrder;
      fakeOrderRepository.ordersListToReturn = [serverOrder];
      fakeOrderRepository.orderDetailsToReturn = serverOrder;
    });

    Widget createFlowWidget(WidgetTester tester, {required Widget home}) {
      tester.view.physicalSize = const Size(800, 1600);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(() {
        tester.view.resetPhysicalSize();
        tester.view.resetDevicePixelRatio();
      });

      return ProviderScope(
        overrides: [
          cartRepositoryProvider.overrideWithValue(fakeCartRepository),
          orderRepositoryProvider.overrideWithValue(fakeOrderRepository),
          productRepositoryProvider.overrideWithValue(fakeCatalogRepository),
        ],
        child: MaterialApp(
          theme: AppTheme.light,
          locale: const Locale('ar'),
          home: Directionality(
            textDirection: TextDirection.rtl,
            child: home,
          ),
        ),
      );
    }

    testWidgets(
      'Full End-to-End Flow: Cart → Checkout → Server Submit → Cart Cleared → My Orders → Order Details',
      (tester) async {
        // Step 1: Start at CartPage with 1 product (qty 2)
        await tester.pumpWidget(createFlowWidget(tester, home: const CartPage()));
        await tester.pumpAndSettle();

        expect(find.text('عسل سدر جبلي فاخر'), findsOneWidget);
        expect(find.text('متابعة الطلب'), findsOneWidget);

        // Step 2: Navigate from CartPage to CheckoutPage
        await tester.tap(find.text('متابعة الطلب'));
        await tester.pumpAndSettle();

        expect(find.byType(CheckoutPage), findsOneWidget);
        expect(find.widgetWithText(FilledButton, 'تأكيد الطلب'), findsOneWidget);

        // Step 3: Confirm order creation on CheckoutPage
        await tester.tap(find.widgetWithText(FilledButton, 'تأكيد الطلب'));
        await tester.pumpAndSettle();

        // Verify request payload sent to repository
        expect(fakeOrderRepository.lastCreatedRequest, isNotNull);
        final request = fakeOrderRepository.lastCreatedRequest!;
        expect(request.items.length, equals(1));
        expect(request.items.first.productId, equals('prod-001'));
        expect(request.items.first.quantity, equals(2));

        // Verify Idempotency-Key was injected
        expect(fakeOrderRepository.lastIdempotencyKey, isNotNull);
        expect(fakeOrderRepository.lastIdempotencyKey!.trim().isNotEmpty, isTrue);

        // Verify CheckoutSuccess view displays server confirmation
        expect(find.text('تم إنشاء الطلب بنجاح!'), findsOneWidget);
        expect(find.text('ORD-2026-000043'), findsOneWidget);
        expect(find.text('37000.00 YER'), findsOneWidget);

        // Verify Cart is cleared automatically after order creation
        expect(fakeCartRepository.items.isEmpty, isTrue);
        expect(fakeCartRepository.clearCartCallCount, equals(1));

        // Step 4: Navigate to OrdersListPage ("طلباتي")
        Navigator.of(tester.element(find.byType(CheckoutPage))).push(
          MaterialPageRoute(builder: (_) => const OrdersListPage()),
        );
        await tester.pumpAndSettle();

        expect(find.byType(OrdersListPage), findsOneWidget);
        expect(find.text('طلباتي'), findsOneWidget);
        expect(find.text('ORD-2026-000043'), findsOneWidget);
        expect(find.text('قيد الانتظار'), findsOneWidget);
        expect(find.text('37000.00 YER'), findsOneWidget);

        // Step 5: Tap OrderCard to open OrderDetailsPage
        await tester.tap(find.byType(OrderCard));
        await tester.pumpAndSettle();

        // Step 6: Verify OrderDetailsPage loaded strictly by order.id from backend
        expect(find.byType(OrderDetailsPage), findsOneWidget);
        expect(fakeOrderRepository.lastRequestedOrderDetailsId, equals('ord-001'));

        // Verify Order Details elements from server model
        expect(find.text('تفاصيل الطلب'), findsOneWidget);
        expect(find.text('ORD-2026-000043'), findsOneWidget);
        expect(find.text('عسل سدر جبلي فاخر'), findsOneWidget);
        expect(find.text('الكمية: 2'), findsOneWidget);
        expect(find.text('سعر الوحدة: 18500.00 YER'), findsOneWidget);
        expect(find.text('37000.00 YER'), findsWidgets);
        expect(find.text('أحمد علي'), findsOneWidget);
        expect(find.text('777123456'), findsOneWidget);
        expect(find.text('صنعاء - شارع حدة'), findsOneWidget);
      },
    );
  });
}
