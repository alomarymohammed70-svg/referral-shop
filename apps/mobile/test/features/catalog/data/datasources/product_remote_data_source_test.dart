import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:mobile/core/network/api_client.dart';
import 'package:mobile/core/network/api_exceptions.dart';
import 'package:mobile/core/storage/session_vault.dart';
import 'package:mobile/features/catalog/data/datasources/product_remote_data_source.dart';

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
  group('ProductRemoteDataSource Unit Tests', () {
    final sampleProductMap = {
      'id': 'p-100',
      'name': 'بن خولاني درجة أولى',
      'description': 'بن يمني أصيل فاخر',
      'availabilityStatus': 'available',
      'status': 'active',
      'createdBy': 'admin-1',
      'updatedBy': 'admin-1',
      'createdAt': '2026-11-20T10:00:00.000Z',
      'updatedAt': '2026-11-20T10:00:00.000Z',
      'images': [
        {
          'id': 'img-1',
          'productId': 'p-100',
          'storageKey': 'products/coffee.jpg',
          'isPrimary': true,
          'sortOrder': 0,
          'createdAt': '2026-11-20T10:00:00.000Z',
        },
      ],
      'currentPrice': {
        'id': 'price-1',
        'productId': 'p-100',
        'amount': '18000.00',
        'currency': 'YER',
        'validFrom': '2026-11-20T10:00:00.000Z',
        'createdBy': 'admin-1',
        'createdAt': '2026-11-20T10:00:00.000Z',
      },
    };

    test('1. getProducts sends GET /api/products and parses list of products', () async {
      final mockClient = MockHttpClient((request) async {
        expect(request.url.path, equals('/api/products'));
        expect(request.method, equals('GET'));

        return http.Response(
          jsonEncode([sampleProductMap]),
          200,
          headers: {'content-type': 'application/json; charset=utf-8'},
        );
      });

      final apiClient = ApiClient(httpClient: mockClient, sessionVault: FakeSessionVault());
      final dataSource = ProductRemoteDataSource(apiClient: apiClient);

      final products = await dataSource.getProducts();

      expect(products.length, equals(1));
      expect(products.first.id, equals('p-100'));
      expect(products.first.name, equals('بن خولاني درجة أولى'));
      expect(products.first.currentPrice?.amount, equals('18000.00'));
    });

    test('2. getProducts returns empty list when backend returns empty array', () async {
      final mockClient = MockHttpClient((request) async {
        return http.Response(
          jsonEncode([]),
          200,
          headers: {'content-type': 'application/json; charset=utf-8'},
        );
      });

      final apiClient = ApiClient(httpClient: mockClient, sessionVault: FakeSessionVault());
      final dataSource = ProductRemoteDataSource(apiClient: apiClient);

      final products = await dataSource.getProducts();

      expect(products, isEmpty);
    });

    test('3. getProducts throws ValidationException when response body is not a List', () async {
      final mockClient = MockHttpClient((request) async {
        return http.Response(
          jsonEncode({'error': 'unexpected map format'}),
          200,
          headers: {'content-type': 'application/json; charset=utf-8'},
        );
      });

      final apiClient = ApiClient(httpClient: mockClient, sessionVault: FakeSessionVault());
      final dataSource = ProductRemoteDataSource(apiClient: apiClient);

      expect(
        () => dataSource.getProducts(),
        throwsA(isA<ValidationException>()),
      );
    });

    test('4. getProducts throws ServerException on HTTP 500 error', () async {
      final mockClient = MockHttpClient((request) async {
        return http.Response(
          jsonEncode({'message': 'Internal Server Error'}),
          500,
          headers: {'content-type': 'application/json; charset=utf-8'},
        );
      });

      final apiClient = ApiClient(httpClient: mockClient, sessionVault: FakeSessionVault());
      final dataSource = ProductRemoteDataSource(apiClient: apiClient);

      expect(
        () => dataSource.getProducts(),
        throwsA(isA<ServerException>()),
      );
    });

    test('5. getProducts throws NetworkException on connection failure', () async {
      final mockClient = MockHttpClient((request) async {
        throw const SocketException('Network is unreachable');
      });

      final apiClient = ApiClient(httpClient: mockClient, sessionVault: FakeSessionVault());
      final dataSource = ProductRemoteDataSource(apiClient: apiClient);

      expect(
        () => dataSource.getProducts(),
        throwsA(isA<NetworkException>()),
      );
    });

    test('6. getProductById sends GET /api/products/:id and parses single product', () async {
      final mockClient = MockHttpClient((request) async {
        expect(request.url.path, equals('/api/products/p-100'));
        expect(request.method, equals('GET'));

        return http.Response(
          jsonEncode(sampleProductMap),
          200,
          headers: {'content-type': 'application/json; charset=utf-8'},
        );
      });

      final apiClient = ApiClient(httpClient: mockClient, sessionVault: FakeSessionVault());
      final dataSource = ProductRemoteDataSource(apiClient: apiClient);

      final product = await dataSource.getProductById('p-100');

      expect(product.id, equals('p-100'));
      expect(product.name, equals('بن خولاني درجة أولى'));
    });

    test('7. getProductById throws ValidationException when response is not a Map', () async {
      final mockClient = MockHttpClient((request) async {
        return http.Response(
          jsonEncode(['invalid', 'list']),
          200,
          headers: {'content-type': 'application/json; charset=utf-8'},
        );
      });

      final apiClient = ApiClient(httpClient: mockClient, sessionVault: FakeSessionVault());
      final dataSource = ProductRemoteDataSource(apiClient: apiClient);

      expect(
        () => dataSource.getProductById('p-100'),
        throwsA(isA<ValidationException>()),
      );
    });

    test('8. getProductById throws ApiException when backend returns 404', () async {
      final mockClient = MockHttpClient((request) async {
        return http.Response(
          jsonEncode({'message': 'Product not found'}),
          404,
          headers: {'content-type': 'application/json; charset=utf-8'},
        );
      });

      final apiClient = ApiClient(httpClient: mockClient, sessionVault: FakeSessionVault());
      final dataSource = ProductRemoteDataSource(apiClient: apiClient);

      expect(
        () => dataSource.getProductById('non-existent'),
        throwsA(isA<ApiException>()),
      );
    });
  });
}
