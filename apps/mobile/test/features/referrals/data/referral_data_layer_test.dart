import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:mobile/core/network/api_client.dart';
import 'package:mobile/core/network/api_exceptions.dart';
import 'package:mobile/core/storage/session_vault.dart';
import 'package:mobile/features/referrals/data/datasources/referral_remote_data_source.dart';
import 'package:mobile/features/referrals/data/models/downline_model.dart';
import 'package:mobile/features/referrals/data/repositories/referral_repository.dart';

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

Map<String, dynamic> sampleDownlinePayload({
  List<Map<String, dynamic>>? items,
  int limit = 20,
  int offset = 0,
  bool hasMore = false,
}) {
  return {
    'summary': {
      'totalCount': 3,
      'level1Count': 1,
      'level2Count': 1,
      'level3Count': 1,
    },
    'items': items ??
        [
          {
            'level': 1,
            'maskedPhone': '+96777****11',
            'referralCode': 'REF111',
            'status': 'active',
            'joinedAt': '2026-11-27T14:20:00.000Z',
          },
        ],
    'limit': limit,
    'offset': offset,
    'hasMore': hasMore,
  };
}

void main() {
  group('Referrals Data Layer Tests', () {
    test('DownlineItemModel, Summary, and Response parse server payload strictly',
        () {
      final response = DownlineResponseModel.fromJson(sampleDownlinePayload());
      expect(response.summary.totalCount, 3);
      expect(response.summary.level1Count, 1);
      expect(response.summary.level2Count, 1);
      expect(response.summary.level3Count, 1);
      expect(response.items.length, 1);
      expect(response.items.first.level, 1);
      expect(response.items.first.maskedPhone, '+96777****11');
      expect(response.items.first.referralCode, 'REF111');
      expect(response.items.first.status, 'active');
      expect(
        response.items.first.joinedAt,
        DateTime.parse('2026-11-27T14:20:00.000Z'),
      );
      expect(response.limit, 20);
      expect(response.offset, 0);
      expect(response.hasMore, false);
    });

    test('getDownline sends level=1, 2, 3 without userId and handles pagination',
        () async {
      final capturedQueries = <Map<String, String>>[];
      final client = MockHttpClient((request) async {
        expect(request.url.path, '/api/referrals/downline');
        expect(request.url.queryParameters.containsKey('userId'), isFalse);
        capturedQueries.add(request.url.queryParameters);
        return http.Response(
          jsonEncode(sampleDownlinePayload(limit: 10, offset: 20, hasMore: true)),
          200,
        );
      });

      final repo = ReferralRepository(
        remoteDataSource: ReferralRemoteDataSource(
          apiClient: ApiClient(
            httpClient: client,
            sessionVault: FakeSessionVault('sess-token-1'),
          ),
        ),
      );

      for (final lvl in [1, 2, 3]) {
        final res = await repo.getDownline(level: lvl, limit: 10, offset: 20);
        expect(res.hasMore, true);
        expect(res.limit, 10);
        expect(res.offset, 20);
      }

      expect(capturedQueries, [
        {'limit': '10', 'offset': '20', 'level': '1'},
        {'limit': '10', 'offset': '20', 'level': '2'},
        {'limit': '10', 'offset': '20', 'level': '3'},
      ]);

      await repo.getDownline();
      expect(capturedQueries.last, {'limit': '20', 'offset': '0'});
    });

    test('maps 401, 400, 5xx, network errors, and invalid response shape',
        () async {
      Future<void> expectErrorForStatus(int code, Matcher matcher) async {
        final client = MockHttpClient(
          (_) async => http.Response(jsonEncode({'message': 'error'}), code),
        );
        final repo = ReferralRepository(
          remoteDataSource: ReferralRemoteDataSource(
            apiClient: ApiClient(
              httpClient: client,
              sessionVault: FakeSessionVault('sess'),
            ),
          ),
        );
        await expectLater(repo.getDownline(), throwsA(matcher));
      }

      await expectErrorForStatus(401, isA<UnauthorizedException>());
      await expectErrorForStatus(400, isA<ValidationException>());
      await expectErrorForStatus(429, isA<ValidationException>());
      await expectErrorForStatus(500, isA<ServerException>());

      final netClient = MockHttpClient(
        (_) async => throw const SocketException('offline'),
      );
      final netRepo = ReferralRepository(
        remoteDataSource: ReferralRemoteDataSource(
          apiClient: ApiClient(
            httpClient: netClient,
            sessionVault: FakeSessionVault('sess'),
          ),
        ),
      );
      await expectLater(
        netRepo.getDownline(),
        throwsA(isA<NetworkException>()),
      );

      final invalidClient = MockHttpClient(
        (_) async => http.Response(jsonEncode({'items': []}), 200),
      );
      final invalidRepo = ReferralRepository(
        remoteDataSource: ReferralRemoteDataSource(
          apiClient: ApiClient(
            httpClient: invalidClient,
            sessionVault: FakeSessionVault('sess'),
          ),
        ),
      );
      await expectLater(
        invalidRepo.getDownline(),
        throwsA(isA<ValidationException>()),
      );
    });
  });
}
