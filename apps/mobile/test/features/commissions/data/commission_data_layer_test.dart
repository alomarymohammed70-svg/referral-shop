import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:mobile/core/network/api_client.dart';
import 'package:mobile/core/network/api_exceptions.dart';
import 'package:mobile/core/storage/session_vault.dart';
import 'package:mobile/features/commissions/data/datasources/commission_remote_data_source.dart';
import 'package:mobile/features/commissions/data/models/commission_model.dart';
import 'package:mobile/features/commissions/data/repositories/commission_repository.dart';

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
  group('Commission Data Layer Tests', () {
    test('getCommissions fetches /api/commissions and parses list preserving order', () async {
      late http.BaseRequest captured;
      final apiClient = ApiClient(
        httpClient: MockHttpClient((request) async {
          captured = request;
          return http.Response(
            jsonEncode([
              {
                'id': 'comm-2',
                'orderId': 'ord-2',
                'orderNumber': 'ORD-2026-000044',
                'level': 1,
                'rate': '0.2000',
                'amount': '2000.00',
                'eligibleBaseAmount': '10000.00',
                'currency': 'YER',
                'status': 'HELD',
                'createdAt': '2026-11-26T18:14:00.000Z',
                'completedAt': '2026-11-26T18:14:00.000Z',
                'eligibleAt': '2026-12-03T18:14:00.000Z',
                'ledgerCreatedAt': null,
              },
              {
                'id': 'comm-1',
                'orderId': 'ord-1',
                'orderNumber': 'ORD-2026-000043',
                'level': 2,
                'rate': '0.1000',
                'amount': '1000.00',
                'eligibleBaseAmount': '10000.00',
                'currency': 'YER',
                'status': 'ELIGIBLE',
                'createdAt': '2026-11-10T18:14:00.000Z',
                'completedAt': '2026-11-10T18:14:00.000Z',
                'eligibleAt': '2026-11-17T18:14:00.000Z',
                'ledgerCreatedAt': '2026-11-17T18:15:00.000Z',
              },
            ]),
            200,
            headers: {'content-type': 'application/json'},
          );
        }),
        sessionVault: FakeSessionVault('sess-token'),
      );

      final repo = CommissionRepository(
        remoteDataSource: CommissionRemoteDataSource(apiClient: apiClient),
      );
      final commissions = await repo.getCommissions();

      expect(captured.url.path, '/api/commissions');
      expect(captured.headers['Cookie'], 'webdev_app_session=sess-token');
      expect(commissions.length, 2);
      expect(commissions[0].status, CommissionStatus.held);
      expect(commissions[1].status, CommissionStatus.eligible);
      expect(commissions[1].ledgerCreatedAt, isNotNull);
    });

    test('getCommissions propagates ServerException on 500', () async {
      final apiClient = ApiClient(
        httpClient: MockHttpClient((_) async {
          return http.Response(
            jsonEncode({'message': 'Internal Server Error'}),
            500,
            headers: {'content-type': 'application/json'},
          );
        }),
        sessionVault: FakeSessionVault('sess-token'),
      );

      final repo = CommissionRepository(
        remoteDataSource: CommissionRemoteDataSource(apiClient: apiClient),
      );

      await expectLater(
        repo.getCommissions(),
        throwsA(isA<ServerException>()),
      );
    });
  });
}
