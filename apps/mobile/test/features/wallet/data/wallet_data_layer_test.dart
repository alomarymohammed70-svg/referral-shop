import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:mobile/core/network/api_client.dart';
import 'package:mobile/core/network/api_exceptions.dart';
import 'package:mobile/core/storage/session_vault.dart';
import 'package:mobile/features/wallet/data/datasources/wallet_remote_data_source.dart';
import 'package:mobile/features/wallet/data/models/ledger_entry_model.dart';
import 'package:mobile/features/wallet/data/repositories/wallet_repository.dart';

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
  group('Wallet Data Layer Tests', () {
    test('getWallet returns parsed WalletBalanceModel and attaches session cookie', () async {
      late http.BaseRequest captured;
      final apiClient = ApiClient(
        httpClient: MockHttpClient((request) async {
          captured = request;
          return http.Response(
            jsonEncode({
              'userId': 'user-1',
              'currency': 'YER',
              'availableBalance': '0.00',
              'ledgerDerivedBalance': '0',
              'reconciled': true,
            }),
            200,
            headers: {'content-type': 'application/json'},
          );
        }),
        sessionVault: FakeSessionVault('sess-token'),
      );

      final repo = WalletRepository(
        remoteDataSource: WalletRemoteDataSource(apiClient: apiClient),
      );
      final wallet = await repo.getWallet();

      expect(captured.url.path, '/api/wallet');
      expect(captured.headers['Cookie'], 'webdev_app_session=sess-token');
      expect(wallet.availableBalance, '0.00');
      expect(wallet.ledgerDerivedBalance, '0');
      expect(wallet.reconciled, isTrue);
    });

    test('getWallet propagates UnauthorizedException on 401', () async {
      final apiClient = ApiClient(
        httpClient: MockHttpClient((_) async {
          return http.Response(
            jsonEncode({'message': 'Unauthorized'}),
            401,
            headers: {'content-type': 'application/json'},
          );
        }),
        sessionVault: FakeSessionVault(),
      );

      final repo = WalletRepository(
        remoteDataSource: WalletRemoteDataSource(apiClient: apiClient),
      );

      await expectLater(
        repo.getWallet(),
        throwsA(isA<UnauthorizedException>()),
      );
    });

    test('getWallet throws ValidationException on malformed response body', () async {
      final apiClient = ApiClient(
        httpClient: MockHttpClient((_) async {
          return http.Response(
            jsonEncode(['not-an-object']),
            200,
            headers: {'content-type': 'application/json'},
          );
        }),
        sessionVault: FakeSessionVault('sess-token'),
      );

      final repo = WalletRepository(
        remoteDataSource: WalletRemoteDataSource(apiClient: apiClient),
      );

      await expectLater(
        repo.getWallet(),
        throwsA(isA<ValidationException>()),
      );
    });

    test('getTransactions preserves API ordering for multiple CREDIT and DEBIT entries', () async {
      final apiClient = ApiClient(
        httpClient: MockHttpClient((_) async {
          return http.Response(
            jsonEncode([
              {
                'id': 'led-2',
                'userId': 'user-1',
                'entryType': 'WITHDRAWAL',
                'direction': 'DEBIT',
                'amount': '10000.00',
                'currency': 'YER',
                'referenceType': 'WITHDRAWAL',
                'referenceId': 'wd-1',
                'commissionId': null,
                'withdrawalId': 'wd-1',
                'adjustmentId': null,
                'description': 'Withdrawal reservation',
                'createdAt': '2026-11-27T10:00:00.000Z',
              },
              {
                'id': 'led-1',
                'userId': 'user-1',
                'entryType': 'COMMISSION',
                'direction': 'CREDIT',
                'amount': '12000.00',
                'currency': 'YER',
                'referenceType': 'COMMISSION',
                'referenceId': 'comm-1',
                'commissionId': 'comm-1',
                'withdrawalId': null,
                'adjustmentId': null,
                'description': 'Commission credit',
                'createdAt': '2026-11-26T10:00:00.000Z',
              },
            ]),
            200,
            headers: {'content-type': 'application/json'},
          );
        }),
        sessionVault: FakeSessionVault('sess-token'),
      );

      final repo = WalletRepository(
        remoteDataSource: WalletRemoteDataSource(apiClient: apiClient),
      );
      final transactions = await repo.getTransactions();

      expect(transactions.length, 2);
      expect(transactions[0].id, 'led-2');
      expect(transactions[0].direction, LedgerDirection.debit);
      expect(transactions[1].id, 'led-1');
      expect(transactions[1].direction, LedgerDirection.credit);
    });

    test('getTransactions propagates NetworkException on SocketException', () async {
      final apiClient = ApiClient(
        httpClient: MockHttpClient((_) async {
          throw const SocketException('No route to host');
        }),
        sessionVault: FakeSessionVault('sess-token'),
      );

      final repo = WalletRepository(
        remoteDataSource: WalletRemoteDataSource(apiClient: apiClient),
      );

      await expectLater(
        repo.getTransactions(),
        throwsA(isA<NetworkException>()),
      );
    });
  });
}
