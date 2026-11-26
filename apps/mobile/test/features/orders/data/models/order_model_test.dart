import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/orders/data/models/create_order_request.dart';
import 'package:mobile/features/orders/data/models/order_item_model.dart';
import 'package:mobile/features/orders/data/models/order_model.dart';

void main() {
  group('Order Models Unit Tests', () {
    final sampleOrderItemMap = {
      'id': 'item-101',
      'orderId': 'order-501',
      'productId': 'prod-001',
      'productNameSnapshot': 'بن خولاني درجة أولى',
      'unitPriceSnapshot': '18500.00',
      'quantity': 2,
      'lineTotal': '37000.00',
      'createdAt': '2026-11-25T19:40:00.000Z',
    };

    final sampleOrderMap = {
      'id': 'order-501',
      'userId': 'user-001',
      'orderNumber': 'ORD-2026-000001',
      'idempotencyKey': 'idem-test-key-12345',
      'status': 'PENDING',
      'subtotal': '37000.00',
      'discountAmount': '0.00',
      'shippingAmount': '0.00',
      'totalAmount': '37000.00',
      'currency': 'YER',
      'customerNameSnapshot': null,
      'customerPhoneSnapshot': '+967700000001',
      'customerAddressSnapshot': null,
      'createdAt': '2026-11-25T19:40:00.000Z',
      'updatedAt': '2026-11-25T19:40:00.000Z',
      'approvedAt': null,
      'completedAt': null,
      'rejectedAt': null,
      'cancelledAt': null,
      'rejectionReason': null,
      'cancellationReason': null,
      'createdBy': 'user-001',
      'updatedBy': 'user-001',
      'items': [sampleOrderItemMap],
    };

    group('OrderItemModel Tests', () {
      test('1. parses JSON accurately with strict string financial precision', () {
        final item = OrderItemModel.fromJson(sampleOrderItemMap);

        expect(item.id, equals('item-101'));
        expect(item.orderId, equals('order-501'));
        expect(item.productId, equals('prod-001'));
        expect(item.productNameSnapshot, equals('بن خولاني درجة أولى'));
        expect(item.unitPriceSnapshot, equals('18500.00'));
        expect(item.quantity, equals(2));
        expect(item.lineTotal, equals('37000.00'));
        expect(item.createdAt, equals(DateTime.parse('2026-11-25T19:40:00.000Z')));
      });

      test('2. financial fields are never converted to double', () {
        final jsonWithOddDecimals = {
          ...sampleOrderItemMap,
          'unitPriceSnapshot': '9999.99',
          'lineTotal': '19999.98',
        };
        final item = OrderItemModel.fromJson(jsonWithOddDecimals);

        expect(item.unitPriceSnapshot, isA<String>());
        expect(item.lineTotal, isA<String>());
        expect(item.unitPriceSnapshot, equals('9999.99'));
        expect(item.lineTotal, equals('19999.98'));
      });

      test('3. handles numeric and string quantity gracefully', () {
        final item1 = OrderItemModel.fromJson({...sampleOrderItemMap, 'quantity': 5});
        final item2 = OrderItemModel.fromJson({...sampleOrderItemMap, 'quantity': '7'});

        expect(item1.quantity, equals(5));
        expect(item2.quantity, equals(7));
      });

      test('4. toJson produces expected map structure', () {
        final item = OrderItemModel.fromJson(sampleOrderItemMap);
        final json = item.toJson();

        expect(json['id'], equals('item-101'));
        expect(json['unitPriceSnapshot'], equals('18500.00'));
        expect(json['lineTotal'], equals('37000.00'));
        expect(json['quantity'], equals(2));
      });
    });

    group('OrderModel Tests', () {
      test('5. parses full Order JSON accurately with all monetary strings intact', () {
        final order = OrderModel.fromJson(sampleOrderMap);

        expect(order.id, equals('order-501'));
        expect(order.userId, equals('user-001'));
        expect(order.orderNumber, equals('ORD-2026-000001'));
        expect(order.idempotencyKey, equals('idem-test-key-12345'));
        expect(order.status, equals(OrderStatus.pending));
        expect(order.subtotal, equals('37000.00'));
        expect(order.discountAmount, equals('0.00'));
        expect(order.shippingAmount, equals('0.00'));
        expect(order.totalAmount, equals('37000.00'));
        expect(order.currency, equals('YER'));
        expect(order.customerPhoneSnapshot, equals('+967700000001'));
        expect(order.customerNameSnapshot, isNull);
        expect(order.customerAddressSnapshot, isNull);
        expect(order.items.length, equals(1));
        expect(order.items.first.id, equals('item-101'));
      });

      test('6. monetary fields remain pure Strings, never double', () {
        final order = OrderModel.fromJson(sampleOrderMap);

        expect(order.subtotal, isA<String>());
        expect(order.discountAmount, isA<String>());
        expect(order.shippingAmount, isA<String>());
        expect(order.totalAmount, isA<String>());
      });

      test('7. OrderStatus deserializes all valid lifecycle statuses', () {
        expect(OrderStatus.fromString('PENDING'), equals(OrderStatus.pending));
        expect(OrderStatus.fromString('APPROVED'), equals(OrderStatus.approved));
        expect(OrderStatus.fromString('REJECTED'), equals(OrderStatus.rejected));
        expect(OrderStatus.fromString('COMPLETED'), equals(OrderStatus.completed));
        expect(OrderStatus.fromString('CANCELLED'), equals(OrderStatus.cancelled));
        expect(OrderStatus.fromString('UNKNOWN_STATUS'), equals(OrderStatus.pending));
        expect(OrderStatus.fromString(null), equals(OrderStatus.pending));
      });

      test('8. OrderStatus toBackendString outputs uppercase string', () {
        expect(OrderStatus.pending.toBackendString(), equals('PENDING'));
        expect(OrderStatus.approved.toBackendString(), equals('APPROVED'));
        expect(OrderStatus.rejected.toBackendString(), equals('REJECTED'));
        expect(OrderStatus.completed.toBackendString(), equals('COMPLETED'));
        expect(OrderStatus.cancelled.toBackendString(), equals('CANCELLED'));
      });

      test('9. toJson preserves backend uppercase status and string amounts', () {
        final order = OrderModel.fromJson(sampleOrderMap);
        final json = order.toJson();

        expect(json['status'], equals('PENDING'));
        expect(json['subtotal'], equals('37000.00'));
        expect(json['totalAmount'], equals('37000.00'));
        expect(json['currency'], equals('YER'));
        expect((json['items'] as List).length, equals(1));
      });
    });

    group('CreateOrderRequest Tests', () {
      test('10. request body contains strictly items array with productId and quantity', () {
        const request = CreateOrderRequest(
          items: [
            CreateOrderItemRequest(productId: 'prod-001', quantity: 2),
            CreateOrderItemRequest(productId: 'prod-002', quantity: 1),
          ],
        );

        final json = request.toJson();

        expect(json.keys, equals(['items']));
        final items = json['items'] as List;
        expect(items.length, equals(2));

        // Strict verification: each item contains ONLY productId and quantity
        expect((items[0] as Map).keys, unorderedEquals(['productId', 'quantity']));
        expect(items[0]['productId'], equals('prod-001'));
        expect(items[0]['quantity'], equals(2));

        expect((items[1] as Map).keys, unorderedEquals(['productId', 'quantity']));
        expect(items[1]['productId'], equals('prod-002'));
        expect(items[1]['quantity'], equals(1));
      });

      test('11. strictly NO client-side prices, totals, or currency in request body', () {
        const request = CreateOrderRequest(
          items: [
            CreateOrderItemRequest(productId: 'prod-001', quantity: 1),
          ],
        );

        final json = request.toJson();
        final itemMap = (json['items'] as List).first as Map;

        expect(json.containsKey('unitPrice'), isFalse);
        expect(json.containsKey('subtotal'), isFalse);
        expect(json.containsKey('discount'), isFalse);
        expect(json.containsKey('shipping'), isFalse);
        expect(json.containsKey('total'), isFalse);
        expect(json.containsKey('currency'), isFalse);

        expect(itemMap.containsKey('unitPrice'), isFalse);
        expect(itemMap.containsKey('lineTotal'), isFalse);
        expect(itemMap.containsKey('price'), isFalse);
        expect(itemMap.containsKey('currency'), isFalse);
      });
    });
  });
}
