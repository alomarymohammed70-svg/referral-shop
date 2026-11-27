import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:mobile/core/network/api_client.dart';
import 'package:mobile/core/network/api_exceptions.dart';
import 'package:mobile/core/storage/session_vault.dart';
import 'package:mobile/features/withdrawals/data/datasources/withdrawal_remote_data_source.dart';
import 'package:mobile/features/withdrawals/data/models/create_withdrawal_request.dart';
import 'package:mobile/features/withdrawals/data/models/withdrawal_model.dart';
import 'package:mobile/features/withdrawals/data/repositories/withdrawal_repository.dart';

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

Map<String, dynamic> sampleWithdrawalJson({
  String id = 'wd-1',
  String status = 'PENDING',
  String idempotencyKey = 'idem-1',
}) {
  return {
    'id': id,
    'withdrawalNumber': 'WD-$id',
    'userId': 'user-1',
    'amount': '10000.00',
    'currency': 'YER',
    'fee': '0.00',
    'netAmount': '10000.00',
    'method': 'E_WALLET',
    'payoutDetailsSnapshot': {
      'walletProvider': 'Jawali',
      'accountNumber': '770000001',
      'recipientName': 'Ali',
    },
    'status': status,
    'idempotencyKey': idempotencyKey,
    'requestedAt': '2026-11-27T10:00:00.000Z',
    'approvedAt': null,
    'rejectedAt': null,
    'transferredAt': null,
    'failedAt': null,
    'approvedBy': null,
    'rejectedBy': null,
    'transferredBy': null,
    'transferReference': null,
    'failureReason': null,
    'rejectionReason': null,
  };
}

void main() {
  group('Withdrawal Data Layer Tests', () {
    const validRequest = CreateWithdrawalRequest(
      amount: '10000.00',
      method: WithdrawalMethod.eWallet,
      payoutDetails: {
        'walletProvider': 'Jawali',
        'accountNumber': '770000001',
        'recipientName': 'Ali',
      },
    );

    test('createWithdrawal sends POST /api/withdrawals with Idempotency-Key and parses model', () async {
      late http.BaseRequest captured;
      final apiClient = ApiClient(
        httpClient: MockHttpClient((request) async {
          captured = request;
          final key = request.headers['Idempotency-Key']!;
          return http.Response(
            jsonEncode(sampleWithdrawalJson(idempotencyKey: key)),
            201,
            headers: {'content-type': 'application/json'},
          );
        }),
        sessionVault: FakeSessionVault('sess-token'),
      );

      final repo = WithdrawalRepository(
        remoteDataSource: WithdrawalRemoteDataSource(apiClient: apiClient),
      );
      final result = await repo.createWithdrawal(validRequest);

      expect(captured.method, 'POST');
      expect(captured.url.path, '/api/withdrawals');
      expect(captured.headers['Cookie'], 'webdev_app_session=sess-token');
      expect(captured.headers['Idempotency-Key'], isNotEmpty);
      expect(result.idempotencyKey, captured.headers['Idempotency-Key']);
      expect(result.status, WithdrawalStatus.pending);
    });

    test('createWithdrawal preserves supplied Idempotency-Key on retry', () async {
      final sentKeys = <String>[];
      final apiClient = ApiClient(
        httpClient: MockHttpClient((request) async {
          sentKeys.add(request.headers['Idempotency-Key']!);
          return http.Response(
            jsonEncode(sampleWithdrawalJson(idempotencyKey: 'retry-key-123')),
            200,
            headers: {'content-type': 'application/json'},
          );
        }),
        sessionVault: FakeSessionVault('sess-token'),
      );

      final repo = WithdrawalRepository(
        remoteDataSource: WithdrawalRemoteDataSource(apiClient: apiClient),
      );

      await repo.createWithdrawal(validRequest, idempotencyKey: 'retry-key-123');
      await repo.createWithdrawal(validRequest, idempotencyKey: 'retry-key-123');

      expect(sentKeys, ['retry-key-123', 'retry-key-123']);
    });

    test('getWithdrawals returns parsed list from GET /api/withdrawals', () async {
      late http.BaseRequest captured;
      final apiClient = ApiClient(
        httpClient: MockHttpClient((request) async {
          captured = request;
          return http.Response(
            jsonEncode([
              sampleWithdrawalJson(id: 'wd-2', status: 'APPROVED'),
              sampleWithdrawalJson(id: 'wd-1', status: 'PENDING'),
            ]),
            200,
            headers: {'content-type': 'application/json'},
          );
        }),
        sessionVault: FakeSessionVault('sess-token'),
      );

      final repo = WithdrawalRepository(
        remoteDataSource: WithdrawalRemoteDataSource(apiClient: apiClient),
      );
      final list = await repo.getWithdrawals();

      expect(captured.method, 'GET');
      expect(captured.url.path, '/api/withdrawals');
      expect(list.length, 2);
      expect(list[0].id, 'wd-2');
      expect(list[0].status, WithdrawalStatus.approved);
      expect(list[1].id, 'wd-1');
    });

    test('getWithdrawalById returns parsed detail from GET /api/withdrawals/:id', () async {
      late http.BaseRequest captured;
      final apiClient = ApiClient(
        httpClient: MockHttpClient((request) async {
          captured = request;
          return http.Response(
            jsonEncode(sampleWithdrawalJson(id: 'wd-99', status: 'TRANSFERRED')),
            200,
            headers: {'content-type': 'application/json'},
          );
        }),
        sessionVault: FakeSessionVault('sess-token'),
      );

      final repo = WithdrawalRepository(
        remoteDataSource: WithdrawalRemoteDataSource(apiClient: apiClient),
      );
      final detail = await repo.getWithdrawalById('wd-99');

      expect(captured.method, 'GET');
      expect(captured.url.path, '/api/withdrawals/wd-99');
      expect(detail.id, 'wd-99');
      expect(detail.status, WithdrawalStatus.transferred);
    });

    test('propagates ApiClient exceptions (400, 401, 500, NetworkException)', () async {
      Future<WithdrawalRepository> repoWithStatus(int status) async {
        final apiClient = ApiClient(
          httpClient: MockHttpClient((_) async {
            return http.Response(
              jsonEncode({'message': 'Error $status'}),
              status,
              headers: {'content-type': 'application/json'},
            );
          }),
          sessionVault: FakeSessionVault('sess-token'),
        );
        return WithdrawalRepository(
          remoteDataSource: WithdrawalRemoteDataSource(apiClient: apiClient),
        );
      }

      await expectLater(
        (await repoWithStatus(400)).createWithdrawal(validRequest),
        throwsA(isA<ValidationException>()),
      );
      await expectLater(
        (await repoWithStatus(401)).getWithdrawals(),
        throwsA(isA<UnauthorizedException>()),
      );
      await expectLater(
        (await repoWithStatus(500)).getWithdrawalById('wd-1'),
        throwsA(isA<ServerException>()),
      );

      final networkRepo = WithdrawalRepository(
        remoteDataSource: WithdrawalRemoteDataSource(
          apiClient: ApiClient(
            httpClient: MockHttpClient((_) async {
              throw const SocketException('Offline');
            }),
            sessionVault: FakeSessionVault('sess-token'),
          ),
        ),
      );
      await expectLater(
        networkRepo.getWithdrawals(),
        throwsA(isA<NetworkException>()),
      );
    });
  });
}
