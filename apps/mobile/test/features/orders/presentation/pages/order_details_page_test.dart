import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/responsive/responsive.dart';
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
  OrderModel? orderToReturn;
  List<OrderModel> ordersToReturn = [];
  OrderException? errorToThrow;
  Completer<OrderModel>? inFlightCompleter;
  int getOrderByIdCallCount = 0;
  String? lastRequestedId;

  @override
  Future<OrderModel> getOrderById(String id) async {
    getOrderByIdCallCount++;
    lastRequestedId = id;
    if (inFlightCompleter != null) {
      return inFlightCompleter!.future;
    }
    if (errorToThrow != null) throw errorToThrow!;
    if (orderToReturn != null) return orderToReturn!;
    throw const OrderNotFoundException('الطلب غير موجود.');
  }

  @override
  Future<List<OrderModel>> getMyOrders() async {
    if (errorToThrow != null) throw errorToThrow!;
    return ordersToReturn;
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
  group('OrderDetailsPage Widget Tests', () {
    late FakeOrderRepository fakeRepository;

    final sampleOrderItem1 = OrderItemModel(
      id: 'item-001',
      orderId: 'ord-001',
      productId: 'prod-001',
      productNameSnapshot: 'عسل سدر جبلي دوعني',
      unitPriceSnapshot: '18500.00',
      quantity: 2,
      lineTotal: '37000.00',
      createdAt: DateTime.parse('2026-11-25T18:00:00.000Z'),
    );

    final sampleOrderItem2 = OrderItemModel(
      id: 'item-002',
      orderId: 'ord-001',
      productId: 'prod-002',
      productNameSnapshot: 'بن يمني حرازي درجة أولى',
      unitPriceSnapshot: '12000.00',
      quantity: 1,
      lineTotal: '12000.00',
      createdAt: DateTime.parse('2026-11-25T18:05:00.000Z'),
    );

    final sampleFullOrder = OrderModel(
      id: 'ord-001',
      userId: 'usr-001',
      orderNumber: 'ORD-2026-000043',
      idempotencyKey: 'idem-key-001',
      status: OrderStatus.pending,
      subtotal: '49000.00',
      discountAmount: '4000.00',
      shippingAmount: '1500.00',
      totalAmount: '46500.00',
      currency: 'YER',
      customerNameSnapshot: 'أحمد علي حسن',
      customerPhoneSnapshot: '777123456',
      customerAddressSnapshot: 'صنعاء - شارع حدة',
      createdAt: DateTime.parse('2026-11-25T18:15:30.000Z'),
      updatedAt: DateTime.parse('2026-11-25T18:15:30.000Z'),
      items: [sampleOrderItem1, sampleOrderItem2],
    );

    setUp(() {
      fakeRepository = FakeOrderRepository();
    });

    Widget createTestWidget(
      WidgetTester tester, {
      String orderId = 'ord-001',
      Size screenSize = const Size(400, 1800),
    }) {
      tester.view.physicalSize = screenSize;
      tester.view.devicePixelRatio = 1.0;
      addTearDown(() {
        tester.view.resetPhysicalSize();
        tester.view.resetDevicePixelRatio();
      });

      return ProviderScope(
        overrides: [
          orderRepositoryProvider.overrideWithValue(fakeRepository),
        ],
        child: MaterialApp(
          locale: const Locale('ar'),
          home: Directionality(
            textDirection: TextDirection.rtl,
            child: MediaQuery(
              data: MediaQueryData(size: screenSize),
              child: OrderDetailsPage(orderId: orderId),
            ),
          ),
        ),
      );
    }

    testWidgets('1. Loading displays loading indicator and progress text', (tester) async {
      fakeRepository.inFlightCompleter = Completer<OrderModel>();

      await tester.pumpWidget(createTestWidget(tester));
      await tester.pump();

      expect(find.byType(CircularProgressIndicator), findsOneWidget);
      expect(find.text('جاري تحميل تفاصيل الطلب...'), findsOneWidget);

      fakeRepository.inFlightCompleter!.complete(sampleFullOrder);
      await tester.pumpAndSettle();
    });

    testWidgets('2. Success renders full order details with AppBar title', (tester) async {
      fakeRepository.orderToReturn = sampleFullOrder;

      await tester.pumpWidget(createTestWidget(tester));
      await tester.pumpAndSettle();

      expect(find.text('تفاصيل الطلب'), findsOneWidget);
      expect(find.byType(OrderDetailsPage), findsOneWidget);
    });

    testWidgets('3. orderNumber is displayed prominently', (tester) async {
      fakeRepository.orderToReturn = sampleFullOrder;

      await tester.pumpWidget(createTestWidget(tester));
      await tester.pumpAndSettle();

      expect(find.text('ORD-2026-000043'), findsOneWidget);
    });

    testWidgets('4. status is displayed via OrderStatusBadge with correct Arabic translation', (tester) async {
      fakeRepository.orderToReturn = sampleFullOrder;

      await tester.pumpWidget(createTestWidget(tester));
      await tester.pumpAndSettle();

      expect(find.byType(OrderStatusBadge), findsOneWidget);
      expect(find.text('قيد الانتظار'), findsOneWidget);
      expect(find.byIcon(Icons.hourglass_top_outlined), findsOneWidget);
    });

    testWidgets('5. createdAt is displayed formatted', (tester) async {
      fakeRepository.orderToReturn = sampleFullOrder;

      await tester.pumpWidget(createTestWidget(tester));
      await tester.pumpAndSettle();

      expect(find.textContaining('تاريخ الطلب:'), findsOneWidget);
      expect(find.textContaining('2026/11/25'), findsOneWidget);
    });

    testWidgets('6. productNameSnapshot is displayed for each item (historical snapshot)', (tester) async {
      fakeRepository.orderToReturn = sampleFullOrder;

      await tester.pumpWidget(createTestWidget(tester));
      await tester.pumpAndSettle();

      expect(find.text('عسل سدر جبلي دوعني'), findsOneWidget);
      expect(find.text('بن يمني حرازي درجة أولى'), findsOneWidget);
    });

    testWidgets('7. quantity is displayed for each item', (tester) async {
      fakeRepository.orderToReturn = sampleFullOrder;

      await tester.pumpWidget(createTestWidget(tester));
      await tester.pumpAndSettle();

      expect(find.text('الكمية: 2'), findsOneWidget);
      expect(find.text('الكمية: 1'), findsOneWidget);
    });

    testWidgets('8. unitPriceSnapshot is displayed for each item with currency', (tester) async {
      fakeRepository.orderToReturn = sampleFullOrder;

      await tester.pumpWidget(createTestWidget(tester));
      await tester.pumpAndSettle();

      expect(find.text('سعر الوحدة: 18500.00 YER'), findsOneWidget);
      expect(find.text('سعر الوحدة: 12000.00 YER'), findsOneWidget);
    });

    testWidgets('9. lineTotal is displayed for each item without recalculation', (tester) async {
      fakeRepository.orderToReturn = sampleFullOrder;

      await tester.pumpWidget(createTestWidget(tester));
      await tester.pumpAndSettle();

      expect(find.text('37000.00 YER'), findsOneWidget);
      expect(find.text('12000.00 YER'), findsOneWidget);
    });

    testWidgets('10. subtotal is displayed in financial summary', (tester) async {
      fakeRepository.orderToReturn = sampleFullOrder;

      await tester.pumpWidget(createTestWidget(tester));
      await tester.pumpAndSettle();

      expect(find.text('المجموع الفرعي:'), findsOneWidget);
      expect(find.text('49000.00 YER'), findsOneWidget);
    });

    testWidgets('11. discountAmount is displayed in financial summary', (tester) async {
      fakeRepository.orderToReturn = sampleFullOrder;

      await tester.pumpWidget(createTestWidget(tester));
      await tester.pumpAndSettle();

      expect(find.text('الخصم:'), findsOneWidget);
      expect(find.text('4000.00 YER'), findsOneWidget);
    });

    testWidgets('12. shippingAmount is displayed in financial summary', (tester) async {
      fakeRepository.orderToReturn = sampleFullOrder;

      await tester.pumpWidget(createTestWidget(tester));
      await tester.pumpAndSettle();

      expect(find.text('تكلفة الشحن:'), findsOneWidget);
      expect(find.text('1500.00 YER'), findsOneWidget);
    });

    testWidgets('13. totalAmount is displayed strictly as raw string in financial summary', (tester) async {
      fakeRepository.orderToReturn = sampleFullOrder;

      await tester.pumpWidget(createTestWidget(tester));
      await tester.pumpAndSettle();

      expect(find.text('الإجمالي النهائي:'), findsOneWidget);
      expect(find.text('46500.00 YER'), findsOneWidget);
    });

    testWidgets('14. currency YER is displayed across all financial elements', (tester) async {
      fakeRepository.orderToReturn = sampleFullOrder;

      await tester.pumpWidget(createTestWidget(tester));
      await tester.pumpAndSettle();

      // Ensure YER is attached to prices
      expect(find.textContaining('YER'), findsWidgets);
    });

    testWidgets('15. customer snapshots are displayed when present, omitted when null/empty', (tester) async {
      fakeRepository.orderToReturn = sampleFullOrder;

      await tester.pumpWidget(createTestWidget(tester, orderId: 'ord-001'));
      await tester.pumpAndSettle();

      expect(find.text('بيانات العميل وقت إنشاء الطلب'), findsOneWidget);
      expect(find.text('أحمد علي حسن'), findsOneWidget);
      expect(find.text('777123456'), findsOneWidget);
      expect(find.text('صنعاء - شارع حدة'), findsOneWidget);

      // Verify omitted when null
      final orderWithoutCustomer = OrderModel(
        id: 'ord-002',
        userId: 'usr-001',
        orderNumber: 'ORD-2026-000044',
        idempotencyKey: 'idem-key-002',
        status: OrderStatus.pending,
        subtotal: '49000.00',
        discountAmount: '4000.00',
        shippingAmount: '1500.00',
        totalAmount: '46500.00',
        currency: 'YER',
        customerNameSnapshot: null,
        customerPhoneSnapshot: null,
        customerAddressSnapshot: null,
        createdAt: DateTime.parse('2026-11-25T18:15:30.000Z'),
        updatedAt: DateTime.parse('2026-11-25T18:15:30.000Z'),
        items: [sampleOrderItem1],
      );
      fakeRepository.orderToReturn = orderWithoutCustomer;

      await tester.pumpWidget(createTestWidget(tester, orderId: 'ord-002'));
      await tester.pumpAndSettle();

      expect(find.text('بيانات العميل وقت إنشاء الطلب'), findsNothing);
    });

    testWidgets('16. rejectionReason is displayed when status is REJECTED', (tester) async {
      final rejectedOrder = sampleFullOrder.copyWith(
        status: OrderStatus.rejected,
        rejectionReason: 'نفاد الكمية المتاحة من العسل الدوعني في المستودع.',
      );
      fakeRepository.orderToReturn = rejectedOrder;

      await tester.pumpWidget(createTestWidget(tester));
      await tester.pumpAndSettle();

      expect(find.text('مرفوض'), findsOneWidget);
      expect(find.text('سبب الرفض:'), findsOneWidget);
      expect(
        find.text('نفاد الكمية المتاحة من العسل الدوعني في المستودع.'),
        findsOneWidget,
      );
    });

    testWidgets('17. cancellationReason is displayed when status is CANCELLED', (tester) async {
      final cancelledOrder = sampleFullOrder.copyWith(
        status: OrderStatus.cancelled,
        cancellationReason: 'تم إلغاء الطلب بناءً على رغبة العميل.',
      );
      fakeRepository.orderToReturn = cancelledOrder;

      await tester.pumpWidget(createTestWidget(tester));
      await tester.pumpAndSettle();

      expect(find.text('ملغي'), findsOneWidget);
      expect(find.text('سبب الإلغاء:'), findsOneWidget);
      expect(
        find.text('تم إلغاء الطلب بناءً على رغبة العميل.'),
        findsOneWidget,
      );
    });

    testWidgets('18. 404 NotFound displays not found view and back button', (tester) async {
      fakeRepository.errorToThrow = const OrderNotFoundException(
        'الطلب غير موجود أو تم حذفه.',
      );

      await tester.pumpWidget(createTestWidget(tester));
      await tester.pumpAndSettle();

      expect(find.text('الطلب غير موجود'), findsOneWidget);
      expect(find.text('الطلب غير موجود أو تم حذفه.'), findsOneWidget);
      expect(find.byType(OutlinedButton), findsOneWidget);
      expect(find.text('العودة'), findsOneWidget);
    });

    testWidgets('19. Unauthorized displays session expiry error view', (tester) async {
      fakeRepository.errorToThrow = const OrderUnauthorizedException(
        'انتهت الجلسة أو يلزم تسجيل الدخول لعرض تفاصيل الطلب.',
      );

      await tester.pumpWidget(createTestWidget(tester));
      await tester.pumpAndSettle();

      expect(
        find.text('انتهت الجلسة أو يلزم تسجيل الدخول لعرض تفاصيل الطلب.'),
        findsOneWidget,
      );
      expect(find.text('إعادة المحاولة'), findsOneWidget);
    });

    testWidgets('20. Network error displays connection error view with retry', (tester) async {
      fakeRepository.errorToThrow = const OrderNetworkException(
        'تعذر الاتصال بالخادم. يرجى التحقق من اتصالك بالإنترنت.',
      );

      await tester.pumpWidget(createTestWidget(tester));
      await tester.pumpAndSettle();

      expect(
        find.text('تعذر الاتصال بالخادم. يرجى التحقق من اتصالك بالإنترنت.'),
        findsOneWidget,
      );
      expect(find.byIcon(Icons.wifi_off_outlined), findsOneWidget);
      expect(find.text('إعادة المحاولة'), findsOneWidget);
    });

    testWidgets('21. Server error displays server error view with retry', (tester) async {
      fakeRepository.errorToThrow = const OrderServerException(
        'حدث خطأ في الخادم. يرجى المحاولة لاحقاً.',
      );

      await tester.pumpWidget(createTestWidget(tester));
      await tester.pumpAndSettle();

      expect(
        find.text('حدث خطأ في الخادم. يرجى المحاولة لاحقاً.'),
        findsOneWidget,
      );
      expect(find.byIcon(Icons.cloud_off_outlined), findsOneWidget);
      expect(find.text('إعادة المحاولة'), findsOneWidget);
    });

    testWidgets('22. Retry button re-attempts loading order', (tester) async {
      fakeRepository.errorToThrow = const OrderNetworkException('شبكة غير متوفرة');

      await tester.pumpWidget(createTestWidget(tester));
      await tester.pumpAndSettle();

      expect(fakeRepository.getOrderByIdCallCount, equals(1));

      // Resolve error
      fakeRepository.errorToThrow = null;
      fakeRepository.orderToReturn = sampleFullOrder;

      await tester.tap(find.text('إعادة المحاولة'));
      await tester.pumpAndSettle();

      expect(fakeRepository.getOrderByIdCallCount, equals(2));
      expect(find.text('ORD-2026-000043'), findsOneWidget);
    });

    testWidgets('23. RTL text directionality is enforced', (tester) async {
      fakeRepository.orderToReturn = sampleFullOrder;

      await tester.pumpWidget(createTestWidget(tester));
      await tester.pumpAndSettle();

      final directionality = Directionality.of(
        tester.element(find.byType(OrderDetailsPage)),
      );
      expect(directionality, equals(TextDirection.rtl));
    });

    testWidgets('24. Responsive mobile layout uses single column ListView', (tester) async {
      fakeRepository.orderToReturn = sampleFullOrder;

      await tester.pumpWidget(createTestWidget(tester, screenSize: const Size(400, 800)));
      await tester.pumpAndSettle();

      expect(Responsive.isPhone(tester.element(find.byType(OrderDetailsPage))), isTrue);
      expect(find.byType(ListView), findsOneWidget);
    });

    testWidgets('25. Responsive tablet/desktop layout uses multi-column Row layout', (tester) async {
      fakeRepository.orderToReturn = sampleFullOrder;

      await tester.pumpWidget(createTestWidget(tester, screenSize: const Size(1200, 1000)));
      await tester.pumpAndSettle();

      expect(Responsive.isPhone(tester.element(find.byType(OrderDetailsPage))), isFalse);
      expect(find.byType(ConstrainedBox), findsWidgets);
    });

    testWidgets('26. Navigation from OrderCard to OrderDetailsPage passes order.id only', (tester) async {
      tester.view.physicalSize = const Size(400, 1800);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(() {
        tester.view.resetPhysicalSize();
        tester.view.resetDevicePixelRatio();
      });

      fakeRepository.ordersToReturn = [sampleFullOrder];
      fakeRepository.orderToReturn = sampleFullOrder;

      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            orderRepositoryProvider.overrideWithValue(fakeRepository),
          ],
          child: const MaterialApp(
            locale: Locale('ar'),
            home: Directionality(
              textDirection: TextDirection.rtl,
              child: OrdersListPage(),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      // Tap card
      await tester.tap(find.byType(OrderCard));
      await tester.pumpAndSettle();

      // Successfully navigated to OrderDetailsPage
      expect(find.byType(OrderDetailsPage), findsOneWidget);
      // Verify order details was fetched by order ID
      expect(fakeRepository.lastRequestedId, equals('ord-001'));
      expect(find.text('ORD-2026-000043'), findsOneWidget);
    });
  });
}

extension OrderModelDetailsTestCopy on OrderModel {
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
    String? customerNameSnapshot,
    String? customerPhoneSnapshot,
    String? customerAddressSnapshot,
    DateTime? createdAt,
    DateTime? updatedAt,
    DateTime? approvedAt,
    DateTime? completedAt,
    DateTime? rejectedAt,
    DateTime? cancelledAt,
    String? rejectionReason,
    String? cancellationReason,
    String? createdBy,
    String? updatedBy,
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
      customerNameSnapshot: customerNameSnapshot ?? this.customerNameSnapshot,
      customerPhoneSnapshot: customerPhoneSnapshot ?? this.customerPhoneSnapshot,
      customerAddressSnapshot: customerAddressSnapshot ?? this.customerAddressSnapshot,
      createdAt: createdAt ?? this.createdAt,
      updatedAt: updatedAt ?? this.updatedAt,
      approvedAt: approvedAt ?? this.approvedAt,
      completedAt: completedAt ?? this.completedAt,
      rejectedAt: rejectedAt ?? this.rejectedAt,
      cancelledAt: cancelledAt ?? this.cancelledAt,
      rejectionReason: rejectionReason ?? this.rejectionReason,
      cancellationReason: cancellationReason ?? this.cancellationReason,
      createdBy: createdBy ?? this.createdBy,
      updatedBy: updatedBy ?? this.updatedBy,
      items: items ?? this.items,
    );
  }
}
