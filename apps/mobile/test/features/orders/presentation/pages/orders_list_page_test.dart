import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/orders/data/exceptions/order_exceptions.dart';
import 'package:mobile/features/orders/data/models/create_order_request.dart';
import 'package:mobile/features/orders/data/models/order_item_model.dart';
import 'package:mobile/features/orders/data/models/order_model.dart';
import 'package:mobile/features/orders/data/repositories/order_repository.dart';
import 'package:mobile/features/orders/presentation/pages/order_details_page.dart';
import 'package:mobile/features/orders/presentation/pages/orders_list_page.dart';
import 'package:mobile/features/orders/presentation/widgets/order_card.dart';
import 'package:mobile/features/orders/presentation/widgets/order_status_badge.dart';

class FakeOrderRepository implements OrderRepositoryContract {
  List<OrderModel> ordersToReturn = [];
  OrderModel? orderToReturnById;
  OrderException? errorToThrow;
  int getMyOrdersCallCount = 0;

  @override
  Future<List<OrderModel>> getMyOrders() async {
    getMyOrdersCallCount++;
    if (errorToThrow != null) throw errorToThrow!;
    return ordersToReturn;
  }

  @override
  Future<OrderModel> getOrderById(String id) async {
    if (errorToThrow != null) throw errorToThrow!;
    return orderToReturnById ?? (throw OrderNotFoundException());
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
  group('OrdersListPage Widget Tests', () {
    late FakeOrderRepository fakeRepository;

    final sampleOrder1 = OrderModel(
      id: 'ord-001',
      userId: 'user-001',
      orderNumber: 'ORD-2026-000043',
      idempotencyKey: 'idem-001',
      status: OrderStatus.pending,
      subtotal: '37000.00',
      discountAmount: '0.00',
      shippingAmount: '0.00',
      totalAmount: '37000.00',
      currency: 'YER',
      createdAt: DateTime.parse('2026-11-25T17:42:00.000Z'),
      updatedAt: DateTime.parse('2026-11-25T17:42:00.000Z'),
      items: [
        OrderItemModel(
          id: 'item-001',
          orderId: 'ord-001',
          productId: 'prod-001',
          productNameSnapshot: 'بن خولاني درجة أولى',
          unitPriceSnapshot: '18500.00',
          quantity: 2,
          lineTotal: '37000.00',
          createdAt: DateTime.parse('2026-11-25T17:42:00.000Z'),
        ),
      ],
    );

    final sampleOrder2 = OrderModel(
      id: 'ord-002',
      userId: 'user-001',
      orderNumber: 'ORD-2026-000044',
      idempotencyKey: 'idem-002',
      status: OrderStatus.completed,
      subtotal: '25000.00',
      discountAmount: '0.00',
      shippingAmount: '0.00',
      totalAmount: '25000.00',
      currency: 'YER',
      createdAt: DateTime.parse('2026-11-25T18:00:00.000Z'),
      updatedAt: DateTime.parse('2026-11-25T18:00:00.000Z'),
      items: [
        OrderItemModel(
          id: 'item-002',
          orderId: 'ord-002',
          productId: 'prod-002',
          productNameSnapshot: 'عسل سدر دوعني',
          unitPriceSnapshot: '25000.00',
          quantity: 1,
          lineTotal: '25000.00',
          createdAt: DateTime.parse('2026-11-25T18:00:00.000Z'),
        ),
      ],
    );

    setUp(() {
      fakeRepository = FakeOrderRepository();
    });

    Widget createTestWidget({
      void Function(OrderModel)? onOrderTap,
      Size screenSize = const Size(400, 800),
    }) {
      return ProviderScope(
        overrides: [
          orderRepositoryProvider.overrideWithValue(fakeRepository),
        ],
        child: MaterialApp(
          home: MediaQuery(
            data: MediaQueryData(size: screenSize),
            child: OrdersListPage(onOrderTap: onOrderTap),
          ),
        ),
      );
    }

    testWidgets('1. renders AppBar with title طلباتي and refresh icon', (tester) async {
      fakeRepository.ordersToReturn = [sampleOrder1];

      await tester.pumpWidget(createTestWidget());
      await tester.pump();

      expect(find.text('طلباتي'), findsOneWidget);
      expect(find.byIcon(Icons.refresh), findsOneWidget);

      await tester.pumpAndSettle();
    });

    testWidgets('2. displays loading indicator while orders are in-flight', (tester) async {
      // Intentionally not resolving yet
      await tester.pumpWidget(createTestWidget());
      expect(find.byType(CircularProgressIndicator), findsOneWidget);

      await tester.pumpAndSettle();
    });

    testWidgets('3. renders loaded orders list with orderNumber, status, amount, and items count', (tester) async {
      fakeRepository.ordersToReturn = [sampleOrder1, sampleOrder2];

      await tester.pumpWidget(createTestWidget());
      await tester.pumpAndSettle();

      expect(find.byType(OrderCard), findsNWidgets(2));
      expect(find.text('ORD-2026-000043'), findsOneWidget);
      expect(find.text('ORD-2026-000044'), findsOneWidget);
      expect(find.text('37000.00 YER'), findsOneWidget);
      expect(find.text('25000.00 YER'), findsOneWidget);
      expect(find.text('1 منتج'), findsNWidgets(2));
    });

    testWidgets('4. translates all OrderStatus correctly with distinct badges and icons', (tester) async {
      tester.view.physicalSize = const Size(400, 1800);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(() {
        tester.view.resetPhysicalSize();
        tester.view.resetDevicePixelRatio();
      });

      final orders = [
        sampleOrder1, // PENDING
        sampleOrder2, // COMPLETED
        sampleOrder1.copyWith(status: OrderStatus.approved, orderNumber: 'ORD-APP'),
        sampleOrder1.copyWith(status: OrderStatus.rejected, orderNumber: 'ORD-REJ'),
        sampleOrder1.copyWith(status: OrderStatus.cancelled, orderNumber: 'ORD-CAN'),
      ];
      fakeRepository.ordersToReturn = orders;

      await tester.pumpWidget(createTestWidget());
      await tester.pumpAndSettle();

      expect(find.byType(OrderStatusBadge), findsNWidgets(5));
      expect(find.text('قيد الانتظار'), findsOneWidget);
      expect(find.text('مكتمل'), findsOneWidget);
      expect(find.text('تمت الموافقة'), findsOneWidget);
      expect(find.text('مرفوض'), findsOneWidget);
      expect(find.text('ملغي'), findsOneWidget);

      // Verify accessible icons
      expect(find.byIcon(Icons.hourglass_top_outlined), findsOneWidget);
      expect(find.byIcon(Icons.verified_outlined), findsOneWidget);
      expect(find.byIcon(Icons.check_circle_outline), findsOneWidget);
      expect(find.byIcon(Icons.cancel_outlined), findsOneWidget);
      expect(find.byIcon(Icons.block_outlined), findsOneWidget);
    });

    testWidgets('5. displays empty state when user has no orders with navigation button', (tester) async {
      fakeRepository.ordersToReturn = [];

      await tester.pumpWidget(createTestWidget());
      await tester.pumpAndSettle();

      expect(find.text('لا توجد طلبات سابقة'), findsOneWidget);
      expect(find.textContaining('لم تقم بإنشاء أي طلبات حتى الآن'), findsOneWidget);
      expect(find.widgetWithText(FilledButton, 'تصفح المنتجات'), findsOneWidget);
      expect(find.byIcon(Icons.receipt_long_outlined), findsOneWidget);
    });

    testWidgets('6. displays unauthorized error view with appropriate message', (tester) async {
      fakeRepository.errorToThrow = const OrderUnauthorizedException('انتهت الجلسة');

      await tester.pumpWidget(createTestWidget());
      await tester.pumpAndSettle();

      expect(find.textContaining('انتهت الجلسة'), findsOneWidget);
      expect(find.byIcon(Icons.lock_outline), findsOneWidget);
      expect(find.widgetWithText(FilledButton, 'إعادة المحاولة'), findsOneWidget);
    });

    testWidgets('7. displays network error view with appropriate message', (tester) async {
      fakeRepository.errorToThrow = const OrderNetworkException('فشل في الاتصال بالإنترنت');

      await tester.pumpWidget(createTestWidget());
      await tester.pumpAndSettle();

      expect(find.textContaining('فشل في الاتصال بالإنترنت'), findsOneWidget);
      expect(find.byIcon(Icons.wifi_off_outlined), findsOneWidget);
      expect(find.widgetWithText(FilledButton, 'إعادة المحاولة'), findsOneWidget);
    });

    testWidgets('8. displays server error view with appropriate message', (tester) async {
      fakeRepository.errorToThrow = const OrderServerException('خطأ في السيرفر', 500);

      await tester.pumpWidget(createTestWidget());
      await tester.pumpAndSettle();

      expect(find.textContaining('خطأ في السيرفر'), findsOneWidget);
      expect(find.byIcon(Icons.cloud_off_outlined), findsOneWidget);
      expect(find.widgetWithText(FilledButton, 'إعادة المحاولة'), findsOneWidget);
    });

    testWidgets('9. tapping retry button re-attempts loading orders', (tester) async {
      fakeRepository.errorToThrow = const OrderNetworkException('فشل الاتصال');

      await tester.pumpWidget(createTestWidget());
      await tester.pumpAndSettle();

      expect(fakeRepository.getMyOrdersCallCount, equals(1));
      expect(find.textContaining('فشل الاتصال'), findsOneWidget);

      // Fix error and tap retry
      fakeRepository.errorToThrow = null;
      fakeRepository.ordersToReturn = [sampleOrder1];

      await tester.tap(find.widgetWithText(FilledButton, 'إعادة المحاولة'));
      await tester.pumpAndSettle();

      expect(fakeRepository.getMyOrdersCallCount, equals(2));
      expect(find.text('ORD-2026-000043'), findsOneWidget);
    });

    testWidgets('10. AppBar refresh button triggers reload', (tester) async {
      fakeRepository.ordersToReturn = [sampleOrder1];

      await tester.pumpWidget(createTestWidget());
      await tester.pumpAndSettle();

      expect(fakeRepository.getMyOrdersCallCount, equals(1));

      // Tap refresh in AppBar
      await tester.tap(find.byIcon(Icons.refresh));
      await tester.pumpAndSettle();

      expect(fakeRepository.getMyOrdersCallCount, equals(2));
    });

    testWidgets('11. enforces RTL text directionality', (tester) async {
      fakeRepository.ordersToReturn = [sampleOrder1];

      await tester.pumpWidget(createTestWidget());
      await tester.pumpAndSettle();

      final directionality = tester.widget<Directionality>(
        find.descendant(
          of: find.byType(Scaffold),
          matching: find.byType(Directionality),
        ).first,
      );

      expect(directionality.textDirection, equals(TextDirection.rtl));
    });

    testWidgets('12. responsive mobile layout uses ListView', (tester) async {
      fakeRepository.ordersToReturn = [sampleOrder1, sampleOrder2];

      await tester.pumpWidget(createTestWidget(screenSize: const Size(360, 640)));
      await tester.pumpAndSettle();

      expect(find.byType(ListView), findsOneWidget);
      expect(find.byType(GridView), findsNothing);
    });

    testWidgets('13. responsive tablet/desktop layout uses GridView with 2+ columns', (tester) async {
      fakeRepository.ordersToReturn = [sampleOrder1, sampleOrder2];

      await tester.pumpWidget(createTestWidget(screenSize: const Size(1024, 768)));
      await tester.pumpAndSettle();

      expect(find.byType(GridView), findsOneWidget);
      final gridView = tester.widget<GridView>(find.byType(GridView));
      final delegate = gridView.gridDelegate as SliverGridDelegateWithFixedCrossAxisCount;
      expect(delegate.crossAxisCount, greaterThanOrEqualTo(2));
    });

    testWidgets('14. tapping OrderCard triggers onOrderTap callback with exact order', (tester) async {
      fakeRepository.ordersToReturn = [sampleOrder1];
      OrderModel? tappedOrder;

      await tester.pumpWidget(createTestWidget(
        onOrderTap: (order) {
          tappedOrder = order;
        },
      ));
      await tester.pumpAndSettle();

      await tester.tap(find.byType(OrderCard));
      await tester.pump();

      expect(tappedOrder, isNotNull);
      expect(tappedOrder?.id, equals('ord-001'));
      expect(tappedOrder?.orderNumber, equals('ORD-2026-000043'));
    });

    testWidgets('15. tapping OrderCard without callback navigates to OrderDetailsPage', (tester) async {
      fakeRepository.ordersToReturn = [sampleOrder1];
      fakeRepository.orderToReturnById = sampleOrder1;

      await tester.pumpWidget(createTestWidget());
      await tester.pumpAndSettle();

      await tester.tap(find.byType(OrderCard));
      await tester.pumpAndSettle();

      expect(find.byType(OrderDetailsPage), findsOneWidget);
    });

    testWidgets('16. totalAmount is displayed strictly as raw string from OrderModel without calculation or double conversion', (tester) async {
      // Custom exact string total amount
      final oddOrder = sampleOrder1.copyWith(
        totalAmount: '1234567.89',
        currency: 'YER',
      );
      fakeRepository.ordersToReturn = [oddOrder];

      await tester.pumpWidget(createTestWidget());
      await tester.pumpAndSettle();

      // UI must show exactly 1234567.89 YER as a string
      expect(find.text('1234567.89 YER'), findsOneWidget);
    });
  });
}

extension OrderModelCopy on OrderModel {
  OrderModel copyWith({
    String? id,
    String? userId,
    String? orderNumber,
    String? idempotencyKey,
    OrderStatus? status,
    String? subtotal,
    String? discountAmount,
    String? shippingAmount,
    String? totalAmount,
    String? currency,
    DateTime? createdAt,
    DateTime? updatedAt,
    List<OrderItemModel>? items,
  }) {
    return OrderModel(
      id: id ?? this.id,
      userId: userId ?? this.userId,
      orderNumber: orderNumber ?? this.orderNumber,
      idempotencyKey: idempotencyKey ?? this.idempotencyKey,
      status: status ?? this.status,
      subtotal: subtotal ?? this.subtotal,
      discountAmount: discountAmount ?? this.discountAmount,
      shippingAmount: shippingAmount ?? this.shippingAmount,
      totalAmount: totalAmount ?? this.totalAmount,
      currency: currency ?? this.currency,
      createdAt: createdAt ?? this.createdAt,
      updatedAt: updatedAt ?? this.updatedAt,
      items: items ?? this.items,
    );
  }
}
