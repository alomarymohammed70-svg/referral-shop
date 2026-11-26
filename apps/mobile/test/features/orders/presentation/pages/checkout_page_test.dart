import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_theme.dart';
import 'package:mobile/features/cart/data/cart_repository.dart';
import 'package:mobile/features/cart/presentation/pages/cart_page.dart';
import 'package:mobile/features/catalog/data/models/product_model.dart';
import 'package:mobile/features/orders/data/exceptions/order_exceptions.dart';
import 'package:mobile/features/orders/data/models/create_order_request.dart';
import 'package:mobile/features/orders/data/models/order_item_model.dart';
import 'package:mobile/features/orders/data/models/order_model.dart';
import 'package:mobile/features/orders/data/repositories/order_repository.dart';
import 'package:mobile/features/orders/presentation/pages/checkout_page.dart';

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
  CreateOrderRequest? lastRequest;
  String? lastIdempotencyKey;
  int createOrderCallCount = 0;
  OrderException? errorToThrow;
  Completer<OrderModel>? createOrderCompleter;

  final OrderModel defaultOrder = OrderModel(
    id: 'ord-confirm-123',
    userId: 'usr-999',
    orderNumber: 'ORD-2026-000001',
    idempotencyKey: 'idem-test-key-456',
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
        orderId: 'ord-confirm-123',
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

    if (createOrderCompleter != null) {
      return createOrderCompleter!.future;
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
  group('CheckoutPage Widget Tests', () {
    late FakeCartRepository fakeCartRepo;
    late FakeOrderRepository fakeOrderRepo;

    const sampleProductSnapshot = CartProductSnapshot(
      name: 'بن خولاني درجة أولى',
      image: 'products/coffee.jpg',
      price: '18500.00',
      currency: 'YER',
      availability: 'available',
    );

    const sampleCartItem = CartItem(
      productId: 'prod-001',
      product: sampleProductSnapshot,
      quantity: 2,
    );

    setUp(() {
      fakeCartRepo = FakeCartRepository(initialItems: [sampleCartItem]);
      fakeOrderRepo = FakeOrderRepository();
    });

    Widget createTestWidget({
      Widget? child,
      Size screenSize = const Size(390, 844),
    }) {
      return ProviderScope(
        overrides: [
          cartRepositoryProvider.overrideWithValue(fakeCartRepo),
          orderRepositoryProvider.overrideWithValue(fakeOrderRepo),
        ],
        child: MaterialApp(
          theme: AppTheme.light,
          home: MediaQuery(
            data: MediaQueryData(size: screenSize),
            child: child ?? const CheckoutPage(),
          ),
        ),
      );
    }

    testWidgets('1. renders empty cart view when cart has no items', (tester) async {
      fakeCartRepo = FakeCartRepository(initialItems: []);

      await tester.pumpWidget(createTestWidget());
      await tester.pumpAndSettle();

      expect(find.text('السلة فارغة'), findsOneWidget);
      expect(find.text('لا يمكن إتمام الطلب لأن سلة التسوق فارغة.'), findsOneWidget);
      expect(find.text('تصفح المنتجات'), findsOneWidget);
      expect(find.widgetWithText(FilledButton, 'تأكيد الطلب'), findsNothing);
    });

    testWidgets('2. renders loaded cart items and order summary in single column on phone', (tester) async {
      await tester.pumpWidget(createTestWidget());
      await tester.pumpAndSettle();

      expect(find.text('تأكيد الطلب'), findsWidgets); // AppBar + Button
      expect(find.text('المنتجات في الطلب (1)'), findsOneWidget);
      expect(find.text('بن خولاني درجة أولى'), findsOneWidget);
      expect(find.text('الكمية: 2'), findsOneWidget);
      expect(find.text('18500.00 YER'), findsOneWidget);
      expect(find.text('ملخص الطلب'), findsOneWidget);
      expect(find.text('2 وحدة'), findsOneWidget);
    });

    testWidgets('3. confirmation button triggers order submission with productId and quantity only', (tester) async {
      await tester.pumpWidget(createTestWidget());
      await tester.pumpAndSettle();

      final confirmBtn = find.widgetWithText(FilledButton, 'تأكيد الطلب');
      expect(confirmBtn, findsOneWidget);

      await tester.tap(confirmBtn);
      await tester.pumpAndSettle();

      expect(fakeOrderRepo.createOrderCallCount, equals(1));
      expect(fakeOrderRepo.lastRequest?.items.length, equals(1));
      expect(fakeOrderRepo.lastRequest?.items.first.productId, equals('prod-001'));
      expect(fakeOrderRepo.lastRequest?.items.first.quantity, equals(2));
    });

    testWidgets('4. loading state displays progress indicator and prevents duplicate clicks', (tester) async {
      fakeOrderRepo.createOrderCompleter = Completer<OrderModel>();

      await tester.pumpWidget(createTestWidget());
      await tester.pumpAndSettle();

      final confirmBtn = find.widgetWithText(FilledButton, 'تأكيد الطلب');
      await tester.tap(confirmBtn);
      await tester.pump(); // Start async call

      // Loading is in progress
      expect(find.byType(CircularProgressIndicator), findsOneWidget);
      expect(find.text('جاري إرسال الطلب...'), findsOneWidget);

      // Attempt second tap while in loading state
      final loadingBtn = find.widgetWithText(FilledButton, 'جاري إرسال الطلب...');
      await tester.tap(loadingBtn);
      await tester.pump();

      // Verify repository was called ONLY once
      expect(fakeOrderRepo.createOrderCallCount, equals(1));

      // Resolve completer
      fakeOrderRepo.createOrderCompleter!.complete(fakeOrderRepo.defaultOrder);
      await tester.pumpAndSettle();
    });

    testWidgets('5. displays success view with server orderNumber, status PENDING, and server totalAmount', (tester) async {
      await tester.pumpWidget(createTestWidget());
      await tester.pumpAndSettle();

      final confirmBtn = find.widgetWithText(FilledButton, 'تأكيد الطلب');
      await tester.tap(confirmBtn);
      await tester.pumpAndSettle();

      // Verifies success UI
      expect(find.text('تم إنشاء الطلب بنجاح!'), findsOneWidget);
      expect(find.text('ORD-2026-000001'), findsOneWidget);
      expect(find.text('قيد الانتظار (PENDING)'), findsOneWidget);
      expect(find.text('37000.00 YER'), findsOneWidget); // Server total!
      expect(find.text('العودة لتصفح المنتجات'), findsOneWidget);
    });

    testWidgets('6. cart is cleared ONLY after successful order placement', (tester) async {
      expect(fakeCartRepo.clearCartCallCount, equals(0));

      await tester.pumpWidget(createTestWidget());
      await tester.pumpAndSettle();

      final confirmBtn = find.widgetWithText(FilledButton, 'تأكيد الطلب');
      await tester.tap(confirmBtn);
      await tester.pumpAndSettle();

      // Clear cart should have been called exactly once
      expect(fakeCartRepo.clearCartCallCount, equals(1));
    });

    testWidgets('7. cart is NOT cleared on error or failure', (tester) async {
      fakeOrderRepo.errorToThrow = const OrderValidationException(
        'المنتج غير متوفر حالياً بالمخزون',
        statusCode: 400,
      );

      await tester.pumpWidget(createTestWidget());
      await tester.pumpAndSettle();

      final confirmBtn = find.widgetWithText(FilledButton, 'تأكيد الطلب');
      await tester.tap(confirmBtn);
      await tester.pumpAndSettle();

      // Error banner is visible
      expect(find.text('المنتج غير متوفر حالياً بالمخزون'), findsOneWidget);
      // Cart MUST NOT be cleared
      expect(fakeCartRepo.clearCartCallCount, equals(0));
    });

    testWidgets('8. 401 unauthorized error displays session expired message', (tester) async {
      fakeOrderRepo.errorToThrow = const OrderUnauthorizedException();

      await tester.pumpWidget(createTestWidget());
      await tester.pumpAndSettle();

      await tester.tap(find.widgetWithText(FilledButton, 'تأكيد الطلب'));
      await tester.pumpAndSettle();

      expect(find.text('انتهت الجلسة أو يلزم تسجيل الدخول لإتمام الطلب.'), findsOneWidget);
    });

    testWidgets('9. 404 not found error displays product or order not found message', (tester) async {
      fakeOrderRepo.errorToThrow = const OrderNotFoundException();

      await tester.pumpWidget(createTestWidget());
      await tester.pumpAndSettle();

      await tester.tap(find.widgetWithText(FilledButton, 'تأكيد الطلب'));
      await tester.pumpAndSettle();

      expect(find.text('الطلب أو أحد المنتجات المحددة غير موجود.'), findsOneWidget);
    });

    testWidgets('10. 409 conflict error displays idempotency conflict message', (tester) async {
      fakeOrderRepo.errorToThrow = const OrderConflictException();

      await tester.pumpWidget(createTestWidget());
      await tester.pumpAndSettle();

      await tester.tap(find.widgetWithText(FilledButton, 'تأكيد الطلب'));
      await tester.pumpAndSettle();

      expect(find.text('تعارض في مفتاح الطلب: تم استخدام المفتاح مسبقاً لطلب مختلف.'), findsOneWidget);
    });

    testWidgets('11. network error displays connection error with Retry button', (tester) async {
      fakeOrderRepo.errorToThrow = const OrderNetworkException();

      await tester.pumpWidget(createTestWidget());
      await tester.pumpAndSettle();

      await tester.tap(find.widgetWithText(FilledButton, 'تأكيد الطلب'));
      await tester.pumpAndSettle();

      expect(find.textContaining('تعذر الاتصال بالخادم'), findsOneWidget);
      expect(find.widgetWithText(TextButton, 'إعادة المحاولة'), findsOneWidget);
    });

    testWidgets('12. retry button re-submits order with exact same idempotency key', (tester) async {
      fakeOrderRepo.errorToThrow = const OrderNetworkException();

      await tester.pumpWidget(createTestWidget());
      await tester.pumpAndSettle();

      // First submit: fails
      await tester.tap(find.widgetWithText(FilledButton, 'تأكيد الطلب'));
      await tester.pumpAndSettle();

      final firstKey = fakeOrderRepo.lastIdempotencyKey;
      expect(firstKey, isNotNull);
      expect(fakeOrderRepo.createOrderCallCount, equals(1));

      // Server recovers; user taps Retry
      fakeOrderRepo.errorToThrow = null;
      await tester.tap(find.widgetWithText(TextButton, 'إعادة المحاولة'));
      await tester.pumpAndSettle();

      expect(fakeOrderRepo.createOrderCallCount, equals(2));
      // Strict verification: Same idempotency key forwarded on retry!
      expect(fakeOrderRepo.lastIdempotencyKey, equals(firstKey));
      expect(find.text('تم إنشاء الطلب بنجاح!'), findsOneWidget);
    });

    testWidgets('13. enforces RTL text directionality', (tester) async {
      await tester.pumpWidget(createTestWidget());
      await tester.pumpAndSettle();

      final directionality = tester.widget<Directionality>(
        find.descendant(
          of: find.byType(CheckoutPage),
          matching: find.byType(Directionality),
        ).first,
      );

      expect(directionality.textDirection, equals(TextDirection.rtl));
    });

    testWidgets('14. adapts layout for tablet/wide screens using two columns', (tester) async {
      await tester.pumpWidget(createTestWidget(
        screenSize: const Size(1024, 768), // Tablet / Desktop
      ));
      await tester.pumpAndSettle();

      // Verifies 2-column layout (Row with Expanded widgets)
      expect(find.byType(Row), findsWidgets);
      expect(find.text('بن خولاني درجة أولى'), findsOneWidget);
      expect(find.text('ملخص الطلب'), findsOneWidget);
      expect(find.widgetWithText(FilledButton, 'تأكيد الطلب'), findsOneWidget);
    });

    testWidgets('15. CartPage navigates to CheckoutPage when clicking متابعة الطلب', (tester) async {
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            cartRepositoryProvider.overrideWithValue(fakeCartRepo),
            orderRepositoryProvider.overrideWithValue(fakeOrderRepo),
          ],
          child: MaterialApp(
            theme: AppTheme.light,
            home: const CartPage(),
          ),
        ),
      );
      await tester.pumpAndSettle();

      final checkoutBtn = find.widgetWithText(FilledButton, 'متابعة الطلب');
      expect(checkoutBtn, findsOneWidget);

      await tester.tap(checkoutBtn);
      await tester.pumpAndSettle();

      // Successfully navigated to CheckoutPage
      expect(find.byType(CheckoutPage), findsOneWidget);
      expect(find.text('المنتجات في الطلب (1)'), findsOneWidget);
    });
  });
}
