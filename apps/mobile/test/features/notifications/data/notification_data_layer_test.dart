import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:mobile/core/network/api_client.dart';
import 'package:mobile/core/network/api_exceptions.dart';
import 'package:mobile/core/storage/session_vault.dart';
import 'package:mobile/features/notifications/data/datasources/notification_remote_data_source.dart';
import 'package:mobile/features/notifications/data/models/notification_model.dart';
import 'package:mobile/features/notifications/data/repositories/notification_repository.dart';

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

Map<String, dynamic> sampleNotificationJson({
  String id = 'notif-1',
  bool isRead = false,
  String? relatedEntityType = 'withdrawal',
  String? relatedEntityId = 'wd-1',
  String? readAt,
}) {
  return {
    'id': id,
    'type': 'WITHDRAWAL_REQUESTED',
    'title': 'تم استلام طلب السحب',
    'body': 'طلب السحب قيد المراجعة.',
    'isRead': isRead,
    'relatedEntityType': relatedEntityType,
    'relatedEntityId': relatedEntityId,
    'createdAt': '2026-11-27T14:27:58.028Z',
    'readAt': readAt,
  };
}

void main() {
  group('Notifications Data Layer Tests', () {
    test('NotificationModel parses complete and nullable fields cleanly', () {
      final unread = NotificationModel.fromJson(
        sampleNotificationJson(
          relatedEntityType: null,
          relatedEntityId: null,
          readAt: null,
        ),
      );
      expect(unread.id, 'notif-1');
      expect(unread.isRead, false);
      expect(unread.relatedEntityType, isNull);
      expect(unread.relatedEntityId, isNull);
      expect(unread.readAt, isNull);

      final read = NotificationModel.fromJson(
        sampleNotificationJson(
          isRead: true,
          readAt: '2026-11-27T15:00:00.000Z',
        ),
      );
      expect(read.isRead, true);
      expect(read.readAt, DateTime.parse('2026-11-27T15:00:00.000Z'));
    });

    test('getNotifications sends query params and parses list response', () async {
      Uri? capturedUri;
      String? capturedCookie;
      final client = MockHttpClient((request) async {
        capturedUri = request.url;
        capturedCookie = request.headers['Cookie'];
        return http.Response(
          jsonEncode({
            'items': [sampleNotificationJson()],
            'limit': 20,
            'offset': 0,
            'hasMore': false,
          }),
          200,
          headers: const {'content-type': 'application/json; charset=utf-8'},
        );
      });

      final repo = NotificationRepository(
        remoteDataSource: NotificationRemoteDataSource(
          apiClient: ApiClient(
            httpClient: client,
            sessionVault: FakeSessionVault('sess-token-1'),
          ),
        ),
      );

      final res = await repo.getNotifications(limit: 20, offset: 0);
      expect(capturedUri?.path, '/api/notifications');
      expect(capturedUri?.queryParameters, {'limit': '20', 'offset': '0'});
      expect(capturedCookie, 'webdev_app_session=sess-token-1');
      expect(res.items.length, 1);
      expect(res.limit, 20);
      expect(res.offset, 0);
      expect(res.hasMore, false);
    });

    test('getUnreadCount parses unreadCount integer', () async {
      final client = MockHttpClient(
        (_) async => http.Response(jsonEncode({'unreadCount': 5}), 200),
      );
      final repo = NotificationRepository(
        remoteDataSource: NotificationRemoteDataSource(
          apiClient: ApiClient(
            httpClient: client,
            sessionVault: FakeSessionVault('sess-token-1'),
          ),
        ),
      );

      expect(await repo.getUnreadCount(), 5);
    });

    test('markNotificationRead posts to /api/notifications/:id/read', () async {
      Uri? capturedUri;
      String? capturedMethod;
      final client = MockHttpClient((request) async {
        capturedUri = request.url;
        capturedMethod = request.method;
        return http.Response(
          jsonEncode({
            'id': 'notif-1',
            'isRead': true,
            'readAt': '2026-11-27T15:00:00.000Z',
          }),
          200,
        );
      });
      final repo = NotificationRepository(
        remoteDataSource: NotificationRemoteDataSource(
          apiClient: ApiClient(
            httpClient: client,
            sessionVault: FakeSessionVault('sess-token-1'),
          ),
        ),
      );

      final res = await repo.markNotificationRead('notif-1');
      expect(capturedMethod, 'POST');
      expect(capturedUri?.path, '/api/notifications/notif-1/read');
      expect(res.id, 'notif-1');
      expect(res.isRead, true);
      expect(res.readAt, isNotNull);
    });

    test('markAllNotificationsRead posts to /api/notifications/read-all',
        () async {
      Uri? capturedUri;
      final client = MockHttpClient((request) async {
        capturedUri = request.url;
        return http.Response(jsonEncode({'updatedCount': 3}), 200);
      });
      final repo = NotificationRepository(
        remoteDataSource: NotificationRemoteDataSource(
          apiClient: ApiClient(
            httpClient: client,
            sessionVault: FakeSessionVault('sess-token-1'),
          ),
        ),
      );

      final updated = await repo.markAllNotificationsRead();
      expect(capturedUri?.path, '/api/notifications/read-all');
      expect(updated, 3);
    });

    test('maps 401, 400/404, 5xx, network errors, and invalid JSON', () async {
      Future<void> expectErrorForStatus(int code, Matcher matcher) async {
        final client = MockHttpClient(
          (_) async => http.Response(jsonEncode({'message': 'error'}), code),
        );
        final repo = NotificationRepository(
          remoteDataSource: NotificationRemoteDataSource(
            apiClient: ApiClient(
              httpClient: client,
              sessionVault: FakeSessionVault('sess'),
            ),
          ),
        );
        await expectLater(repo.getNotifications(), throwsA(matcher));
      }

      await expectErrorForStatus(401, isA<UnauthorizedException>());
      await expectErrorForStatus(400, isA<ValidationException>());
      await expectErrorForStatus(404, isA<ValidationException>());
      await expectErrorForStatus(429, isA<ValidationException>());
      await expectErrorForStatus(500, isA<ServerException>());

      final netClient = MockHttpClient(
        (_) async => throw const SocketException('offline'),
      );
      final netRepo = NotificationRepository(
        remoteDataSource: NotificationRemoteDataSource(
          apiClient: ApiClient(
            httpClient: netClient,
            sessionVault: FakeSessionVault('sess'),
          ),
        ),
      );
      await expectLater(
        netRepo.getNotifications(),
        throwsA(isA<NetworkException>()),
      );

      final badJsonClient = MockHttpClient(
        (_) async => http.Response(jsonEncode(['not-a-map']), 200),
      );
      final badRepo = NotificationRepository(
        remoteDataSource: NotificationRemoteDataSource(
          apiClient: ApiClient(
            httpClient: badJsonClient,
            sessionVault: FakeSessionVault('sess'),
          ),
        ),
      );
      await expectLater(
        badRepo.getNotifications(),
        throwsA(isA<ValidationException>()),
      );
    });
  });
}
