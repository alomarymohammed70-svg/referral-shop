import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:mobile/core/network/api_client.dart';
import 'package:mobile/core/storage/session_vault.dart';
import 'package:mobile/features/orders/data/datasources/order_remote_data_source.dart';
import 'package:mobile/features/orders/data/exceptions/order_exceptions.dart';
import 'package:mobile/features/orders/data/models/create_order_request.dart';
import 'package:mobile/features/orders/data/models/order_model.dart';

class FakeSessionVault implements SessionVaultContract {
  String? _token;

  FakeSessionVault([this._token]);

  @override
  Future<void> saveToken(String token) async => _token = token;

  @override
  Future<String?> getToken() async => _token;

  @override
  Future<void> deleteToken() async => _token = null;

  @override
  Future<bool> hasToken() async => _token != null;
}

class MockHttpClient extends http.BaseClient {
  final Future<http.Response> Function(http.BaseRequest request) _handler;

  MockHttpClient(this._handler);

  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) async {
    final response = await _handler(request);
    return http.StreamedResponse(
      Stream.value(response.bodyBytes),
      response.statusCode,
      headers: response.headers,
      request: request,
    );
  }
}

void main() {
  group('OrderRemoteDataSource Unit Tests', () {
    final sampleOrderBackendResponse = {
      'id': 'c1f7a6b2-6c1e-4f7b-9c6a-4a2a1f0a1b2c',
      'userId': '00000000-0000-0000-0000-000000000001',
      'orderNumber': 'ORD-2026-000001',
      'idempotencyKey': 'test-idem-key-abc-123',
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
      'createdBy': '00000000-0000-0000-0000-000000000001',
      'updatedBy': '00000000-0000-0000-0000-000000000001',
      'items': [
        {
          'id': 'e2a1b3c4-d5e6-4f7a-8b9c-0d1e2f3a4b5c',
          'orderId': 'c1f7a6b2-6c1e-4f7b-9c6a-4a2a1f0a1b2c',
          'productId': '44444444-4444-4444-4444-444444444444',
          'productNameSnapshot': 'بن خولاني درجة أولى',
          'unitPriceSnapshot': '18500.00',
          'quantity': 2,
          'lineTotal': '37000.00',
          'createdAt': '2026-11-25T19:40:00.000Z',
        },
      ],
    };

    const validRequest = CreateOrderRequest(
      items: [
        CreateOrderItemRequest(
          productId: '44444444-4444-4444-4444-444444444444',
          quantity: 2,
        ),
      ],
    );

    test('1. successful createOrder sends POST /api/orders with Idempotency-Key header and session cookie', () async {
      final mockClient = MockHttpClient((request) async {
        expect(request.url.path, equals('/api/orders'));
        expect(request.method, equals('POST'));

        // Header validations
        expect(request.headers['idempotency-key'], equals('test-idem-key-abc-123'));
        expect(request.headers['cookie'], equals('webdev_app_session=valid-session-token'));
        expect(request.headers['content-type'], contains('application/json'));

        // Body validation: request contains strictly items with productId and quantity
        final bodyString = (request as http.Request).body;
        final decoded = jsonDecode(bodyString) as Map<String, dynamic>;
        expect(decoded.keys, equals(['items']));
        final items = decoded['items'] as List;
        expect(items.length, equals(1));
        expect(items.first['productId'], equals('44444444-4444-4444-4444-444444444444'));
        expect(items.first['quantity'], equals(2));

        // Strict verification: absolutely NO financial amounts sent by client
        expect(decoded.containsKey('subtotal'), isFalse);
        expect(decoded.containsKey('totalAmount'), isFalse);
        expect(decoded.containsKey('currency'), isFalse);

        return http.Response(
          jsonEncode(sampleOrderBackendResponse),
          201,
          headers: {'content-type': 'application/json; charset=utf-8'},
        );
      });

      final sessionVault = FakeSessionVault('valid-session-token');
      final apiClient = ApiClient(httpClient: mockClient, sessionVault: sessionVault);
      final dataSource = OrderRemoteDataSource(apiClient: apiClient);

      final order = await dataSource.createOrder(
        validRequest,
        idempotencyKey: 'test-idem-key-abc-123',
      );

      expect(order.id, equals('c1f7a6b2-6c1e-4f7b-9c6a-4a2a1f0a1b2c'));
      expect(order.orderNumber, equals('ORD-2026-000001'));
      expect(order.status, equals(OrderStatus.pending));
      expect(order.subtotal, equals('37000.00'));
      expect(order.totalAmount, equals('37000.00'));
      expect(order.currency, equals('YER'));
      expect(order.items.length, equals(1));
      expect(order.items.first.lineTotal, equals('37000.00'));
    });

    test('2. 400 Bad Request throws OrderValidationException with backend error message', () async {
      final mockClient = MockHttpClient((request) async {
        return http.Response(
          jsonEncode({'statusCode': 400, 'message': 'Product is not available'}),
          400,
          headers: {'content-type': 'application/json; charset=utf-8'},
        );
      });

      final apiClient = ApiClient(httpClient: mockClient, sessionVault: FakeSessionVault('session-token'));
      final dataSource = OrderRemoteDataSource(apiClient: apiClient);

      expect(
        () => dataSource.createOrder(validRequest, idempotencyKey: 'test-key'),
        throwsA(isA<OrderValidationException>().having(
          (e) => e.message,
          'message',
          contains('Product is not available'),
        )),
      );
    });

    test('3. 401 Unauthorized throws OrderUnauthorizedException', () async {
      final mockClient = MockHttpClient((request) async {
        return http.Response(
          jsonEncode({'statusCode': 401, 'message': 'Unauthorized'}),
          401,
          headers: {'content-type': 'application/json; charset=utf-8'},
        );
      });

      final apiClient = ApiClient(httpClient: mockClient, sessionVault: FakeSessionVault());
      final dataSource = OrderRemoteDataSource(apiClient: apiClient);

      expect(
        () => dataSource.createOrder(validRequest, idempotencyKey: 'test-key'),
        throwsA(isA<OrderUnauthorizedException>()),
      );
    });

    test('4. 404 Not Found throws OrderNotFoundException', () async {
      final mockClient = MockHttpClient((request) async {
        return http.Response(
          jsonEncode({'statusCode': 404, 'message': 'Order not found'}),
          404,
          headers: {'content-type': 'application/json; charset=utf-8'},
        );
      });

      final apiClient = ApiClient(httpClient: mockClient, sessionVault: FakeSessionVault('token'));
      final dataSource = OrderRemoteDataSource(apiClient: apiClient);

      expect(
        () => dataSource.getOrderById('non-existent-id'),
        throwsA(isA<OrderNotFoundException>().having(
          (e) => e.message,
          'message',
          contains('Order not found'),
        )),
      );
    });

    test('5. 409 Conflict throws OrderConflictException for idempotency key collisions', () async {
      final mockClient = MockHttpClient((request) async {
        return http.Response(
          jsonEncode({
            'statusCode': 409,
            'message': 'Idempotency key was already used with a different request',
          }),
          409,
          headers: {'content-type': 'application/json; charset=utf-8'},
        );
      });

      final apiClient = ApiClient(httpClient: mockClient, sessionVault: FakeSessionVault('token'));
      final dataSource = OrderRemoteDataSource(apiClient: apiClient);

      expect(
        () => dataSource.createOrder(validRequest, idempotencyKey: 'reused-conflicting-key'),
        throwsA(isA<OrderConflictException>().having(
          (e) => e.message,
          'message',
          contains('Idempotency key was already used with a different request'),
        )),
      );
    });

    test('6. repeated request with same idempotency key returning 200 OK parses existing order', () async {
      var callCount = 0;
      final mockClient = MockHttpClient((request) async {
        callCount++;
        expect(request.headers['idempotency-key'], equals('fixed-idempotency-key'));

        return http.Response(
          jsonEncode(sampleOrderBackendResponse),
          200, // Backend returns 200 on idempotency hit
          headers: {'content-type': 'application/json; charset=utf-8'},
        );
      });

      final apiClient = ApiClient(httpClient: mockClient, sessionVault: FakeSessionVault('token'));
      final dataSource = OrderRemoteDataSource(apiClient: apiClient);

      // First call
      final order1 = await dataSource.createOrder(
        validRequest,
        idempotencyKey: 'fixed-idempotency-key',
      );
      // Retry call with exact same idempotency key
      final order2 = await dataSource.createOrder(
        validRequest,
        idempotencyKey: 'fixed-idempotency-key',
      );

      expect(callCount, equals(2));
      expect(order1.id, equals(order2.id));
      expect(order1.orderNumber, equals(order2.orderNumber));
      expect(order1.idempotencyKey, equals('test-idem-key-abc-123'));
    });

    test('7. empty or whitespace idempotency key throws OrderValidationException before network call', () async {
      var networkCalled = false;
      final mockClient = MockHttpClient((request) async {
        networkCalled = true;
        return http.Response('{}', 200);
      });

      final apiClient = ApiClient(httpClient: mockClient);
      final dataSource = OrderRemoteDataSource(apiClient: apiClient);

      expect(
        () => dataSource.createOrder(validRequest, idempotencyKey: '   '),
        throwsA(isA<OrderValidationException>()),
      );
      expect(networkCalled, isFalse);
    });

    test('8. network exception maps to OrderNetworkException', () async {
      final mockClient = MockHttpClient((request) async {
        throw const SocketException('Connection refused');
      });

      final apiClient = ApiClient(httpClient: mockClient);
      final dataSource = OrderRemoteDataSource(apiClient: apiClient);

      expect(
        () => dataSource.createOrder(validRequest, idempotencyKey: 'test-key'),
        throwsA(isA<OrderNetworkException>()),
      );
    });

    test('9. getMyOrders fetches user orders successfully', () async {
      final mockClient = MockHttpClient((request) async {
        expect(request.url.path, equals('/api/orders'));
        expect(request.method, equals('GET'));

        return http.Response(
          jsonEncode([sampleOrderBackendResponse]),
          200,
          headers: {'content-type': 'application/json; charset=utf-8'},
        );
      });

      final apiClient = ApiClient(httpClient: mockClient, sessionVault: FakeSessionVault('token'));
      final dataSource = OrderRemoteDataSource(apiClient: apiClient);

      final orders = await dataSource.getMyOrders();

      expect(orders.length, equals(1));
      expect(orders.first.orderNumber, equals('ORD-2026-000001'));
      expect(orders.first.totalAmount, equals('37000.00'));
    });

    test('10. getOrderById fetches single order details successfully', () async {
      final mockClient = MockHttpClient((request) async {
        expect(request.url.path, equals('/api/orders/c1f7a6b2-6c1e-4f7b-9c6a-4a2a1f0a1b2c'));
        expect(request.method, equals('GET'));

        return http.Response(
          jsonEncode(sampleOrderBackendResponse),
          200,
          headers: {'content-type': 'application/json; charset=utf-8'},
        );
      });

      final apiClient = ApiClient(httpClient: mockClient, sessionVault: FakeSessionVault('token'));
      final dataSource = OrderRemoteDataSource(apiClient: apiClient);

      final order = await dataSource.getOrderById('c1f7a6b2-6c1e-4f7b-9c6a-4a2a1f0a1b2c');

      expect(order.id, equals('c1f7a6b2-6c1e-4f7b-9c6a-4a2a1f0a1b2c'));
      expect(order.status, equals(OrderStatus.pending));
    });
  });
}
