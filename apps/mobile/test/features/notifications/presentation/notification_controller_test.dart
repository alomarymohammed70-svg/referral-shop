import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/network/api_exceptions.dart';
import 'package:mobile/features/notifications/data/models/notification_model.dart';
import 'package:mobile/features/notifications/data/repositories/notification_repository.dart';
import 'package:mobile/features/notifications/presentation/controllers/notification_controller.dart';
import 'package:mobile/features/notifications/presentation/state/notification_state.dart';

class FakeNotificationRepository implements NotificationRepositoryContract {
  Future<NotificationListResponse> Function({int limit, int offset})?
      onGetNotifications;
  Future<int> Function()? onGetUnreadCount;
  Future<MarkNotificationReadResult> Function(String id)?
      onMarkNotificationRead;
  Future<int> Function()? onMarkAllNotificationsRead;

  int getNotificationsCalls = 0;
  int getUnreadCountCalls = 0;
  int markReadCalls = 0;
  int markAllReadCalls = 0;

  @override
  Future<NotificationListResponse> getNotifications({
    int limit = 20,
    int offset = 0,
  }) {
    getNotificationsCalls++;
    if (onGetNotifications != null) {
      return onGetNotifications!(limit: limit, offset: offset);
    }
    return Future.value(
      const NotificationListResponse(
        items: [],
        limit: 20,
        offset: 0,
        hasMore: false,
      ),
    );
  }

  @override
  Future<int> getUnreadCount() {
    getUnreadCountCalls++;
    if (onGetUnreadCount != null) {
      return onGetUnreadCount!();
    }
    return Future.value(0);
  }

  @override
  Future<MarkNotificationReadResult> markNotificationRead(String id) {
    markReadCalls++;
    if (onMarkNotificationRead != null) {
      return onMarkNotificationRead!(id);
    }
    return Future.value(
      MarkNotificationReadResult(
        id: id,
        isRead: true,
        readAt: DateTime.parse('2026-11-27T16:00:00.000Z'),
      ),
    );
  }

  @override
  Future<int> markAllNotificationsRead() {
    markAllReadCalls++;
    if (onMarkAllNotificationsRead != null) {
      return onMarkAllNotificationsRead!();
    }
    return Future.value(0);
  }
}

NotificationModel _sampleNotification({
  String id = 'notif-1',
  bool isRead = false,
  DateTime? readAt,
}) {
  return NotificationModel(
    id: id,
    type: 'WITHDRAWAL_REQUESTED',
    title: 'تم استلام طلب السحب',
    body: 'طلب السحب قيد المراجعة.',
    isRead: isRead,
    relatedEntityType: 'withdrawal',
    relatedEntityId: 'wd-1',
    createdAt: DateTime.parse('2026-11-27T14:27:58.028Z'),
    readAt: readAt,
  );
}

ProviderContainer _makeContainer(FakeNotificationRepository repo) {
  final container = ProviderContainer(
    overrides: [
      notificationRepositoryProvider.overrideWithValue(repo),
    ],
  );
  addTearDown(container.dispose);
  return container;
}

void main() {
  group('NotificationController Tests', () {
    test('starts in NotificationInitial state', () {
      final repo = FakeNotificationRepository();
      final container = _makeContainer(repo);

      final state = container.read(notificationControllerProvider);
      expect(state, isA<NotificationInitial>());
      expect(state.items, isEmpty);
      expect(state.unreadCount, 0);
    });

    test('transitions initial -> loading -> loaded with unreadCount', () async {
      final repo = FakeNotificationRepository();
      final listCompleter = Completer<NotificationListResponse>();
      repo.onGetNotifications = ({int limit = 20, int offset = 0}) =>
          listCompleter.future;
      repo.onGetUnreadCount = () async => 2;

      final container = _makeContainer(repo);
      final controller =
          container.read(notificationControllerProvider.notifier);

      final future = controller.loadNotifications();
      expect(
        container.read(notificationControllerProvider),
        isA<NotificationLoading>(),
      );

      listCompleter.complete(
        NotificationListResponse(
          items: [_sampleNotification(id: 'n-1'), _sampleNotification(id: 'n-2')],
          limit: 20,
          offset: 0,
          hasMore: true,
        ),
      );
      await future;

      final state = container.read(notificationControllerProvider);
      expect(state, isA<NotificationLoaded>());
      final loaded = state as NotificationLoaded;
      expect(loaded.items.length, 2);
      expect(loaded.limit, 20);
      expect(loaded.offset, 0);
      expect(loaded.hasMore, true);
      expect(loaded.unreadCount, 2);
    });

    test('transitions to NotificationEmpty when items list is empty', () async {
      final repo = FakeNotificationRepository();
      repo.onGetNotifications = ({int limit = 20, int offset = 0}) async =>
          const NotificationListResponse(
            items: [],
            limit: 20,
            offset: 0,
            hasMore: false,
          );
      repo.onGetUnreadCount = () async => 0;

      final container = _makeContainer(repo);
      await container
          .read(notificationControllerProvider.notifier)
          .loadNotifications();

      final state = container.read(notificationControllerProvider);
      expect(state, isA<NotificationEmpty>());
      expect(state.unreadCount, 0);
    });

    test('maps 401, 400, 404, 429, 5xx, network, FormatException, and unknown errors',
        () async {
      final cases = <(Object error, NotificationErrorType expectedType)>[
        (const UnauthorizedException('انتهت الجلسة'), NotificationErrorType.unauthorized),
        (const ValidationException('طلب غير صالح', statusCode: 400), NotificationErrorType.validation),
        (const ValidationException('غير موجود', statusCode: 404), NotificationErrorType.notFound),
        (const ValidationException('طلبات كثيرة', statusCode: 429), NotificationErrorType.rateLimit),
        (const ServerException('خطأ خادم', 500), NotificationErrorType.server),
        (const NetworkException('لا يوجد اتصال'), NotificationErrorType.network),
        (const FormatException('bad json'), NotificationErrorType.validation),
        (Exception('boom'), NotificationErrorType.unknown),
      ];

      for (final (error, expectedType) in cases) {
        final repo = FakeNotificationRepository();
        repo.onGetNotifications =
            ({int limit = 20, int offset = 0}) async => throw error;
        final container = _makeContainer(repo);
        await container
            .read(notificationControllerProvider.notifier)
            .loadNotifications();

        final state = container.read(notificationControllerProvider);
        expect(state, isA<NotificationError>());
        expect((state as NotificationError).errorType, expectedType);
      }
    });

    test('retry recovers from error to loaded', () async {
      var attempt = 0;
      final repo = FakeNotificationRepository();
      repo.onGetNotifications = ({int limit = 20, int offset = 0}) async {
        attempt++;
        if (attempt == 1) {
          throw const NetworkException('offline');
        }
        return NotificationListResponse(
          items: [_sampleNotification()],
          limit: limit,
          offset: offset,
          hasMore: false,
        );
      };
      repo.onGetUnreadCount = () async => 1;

      final container = _makeContainer(repo);
      final controller =
          container.read(notificationControllerProvider.notifier);

      await controller.loadNotifications();
      expect(
        container.read(notificationControllerProvider),
        isA<NotificationError>(),
      );

      await controller.retry();
      expect(
        container.read(notificationControllerProvider),
        isA<NotificationLoaded>(),
      );
    });

    test('refreshNotifications preserves previous items during loading and updates state',
        () async {
      var unread = 1;
      final repo = FakeNotificationRepository();
      repo.onGetNotifications = ({int limit = 20, int offset = 0}) async =>
          NotificationListResponse(
            items: [_sampleNotification(id: 'n-$unread')],
            limit: limit,
            offset: offset,
            hasMore: false,
          );
      repo.onGetUnreadCount = () async => unread;

      final container = _makeContainer(repo);
      final controller =
          container.read(notificationControllerProvider.notifier);

      await controller.loadNotifications();
      unread = 3;

      final refreshCompleter = Completer<NotificationListResponse>();
      repo.onGetNotifications =
          ({int limit = 20, int offset = 0}) => refreshCompleter.future;

      final refreshFuture = controller.refreshNotifications();
      final loadingState = container.read(notificationControllerProvider);
      expect(loadingState, isA<NotificationLoading>());
      expect((loadingState as NotificationLoading).isRefreshing, true);
      expect(loadingState.items.first.id, 'n-1');

      refreshCompleter.complete(
        NotificationListResponse(
          items: [_sampleNotification(id: 'n-3')],
          limit: 20,
          offset: 0,
          hasMore: false,
        ),
      );
      await refreshFuture;

      final loaded =
          container.read(notificationControllerProvider) as NotificationLoaded;
      expect(loaded.items.first.id, 'n-3');
      expect(loaded.unreadCount, 3);
    });

    test('loadUnreadCount and refreshUnreadCount update unreadCount on loaded state',
        () async {
      var count = 2;
      final repo = FakeNotificationRepository();
      repo.onGetNotifications = ({int limit = 20, int offset = 0}) async =>
          NotificationListResponse(
            items: [_sampleNotification()],
            limit: limit,
            offset: offset,
            hasMore: false,
          );
      repo.onGetUnreadCount = () async => count;

      final container = _makeContainer(repo);
      final controller =
          container.read(notificationControllerProvider.notifier);
      await controller.loadNotifications();

      count = 5;
      await controller.loadUnreadCount();
      expect(container.read(notificationControllerProvider).unreadCount, 5);

      count = 7;
      await controller.refreshUnreadCount();
      expect(container.read(notificationControllerProvider).unreadCount, 7);
    });

    test('markNotificationRead updates item and server unreadCount only after response',
        () async {
      final readAt = DateTime.parse('2026-11-27T17:00:00.000Z');
      final markCompleter = Completer<MarkNotificationReadResult>();
      var serverUnread = 2;

      final repo = FakeNotificationRepository();
      repo.onGetNotifications = ({int limit = 20, int offset = 0}) async =>
          NotificationListResponse(
            items: [
              _sampleNotification(id: 'n-1', isRead: false),
              _sampleNotification(id: 'n-2', isRead: false),
            ],
            limit: limit,
            offset: offset,
            hasMore: false,
          );
      repo.onGetUnreadCount = () async => serverUnread;
      repo.onMarkNotificationRead = (id) => markCompleter.future;

      final container = _makeContainer(repo);
      final controller =
          container.read(notificationControllerProvider.notifier);
      await controller.loadNotifications();

      final markFuture = controller.markNotificationRead('n-1');
      var loaded =
          container.read(notificationControllerProvider) as NotificationLoaded;
      expect(loaded.items.first.isRead, false);
      expect(loaded.unreadCount, 2);

      serverUnread = 1;
      markCompleter.complete(
        MarkNotificationReadResult(id: 'n-1', isRead: true, readAt: readAt),
      );
      await markFuture;

      loaded =
          container.read(notificationControllerProvider) as NotificationLoaded;
      expect(loaded.items.first.isRead, true);
      expect(loaded.items.first.readAt, readAt);
      expect(loaded.items[1].isRead, false);
      expect(loaded.unreadCount, 1);
    });

    test('markAllNotificationsRead uses updatedCount and server unreadCount after response',
        () async {
      final markAllCompleter = Completer<int>();
      var serverUnread = 2;

      final repo = FakeNotificationRepository();
      repo.onGetNotifications = ({int limit = 20, int offset = 0}) async =>
          NotificationListResponse(
            items: [
              _sampleNotification(id: 'n-1', isRead: false),
              _sampleNotification(id: 'n-2', isRead: false),
            ],
            limit: limit,
            offset: offset,
            hasMore: false,
          );
      repo.onGetUnreadCount = () async => serverUnread;
      repo.onMarkAllNotificationsRead = () => markAllCompleter.future;

      final container = _makeContainer(repo);
      final controller =
          container.read(notificationControllerProvider.notifier);
      await controller.loadNotifications();

      final future = controller.markAllNotificationsRead();
      var loaded =
          container.read(notificationControllerProvider) as NotificationLoaded;
      expect(loaded.items.every((e) => !e.isRead), true);

      serverUnread = 0;
      markAllCompleter.complete(2);
      await future;

      loaded =
          container.read(notificationControllerProvider) as NotificationLoaded;
      expect(loaded.items.every((e) => e.isRead), true);
      expect(loaded.unreadCount, 0);
    });

    test('prevents overlapping concurrent loadNotifications and concurrent mutations',
        () async {
      final listCompleter = Completer<NotificationListResponse>();
      final markCompleter = Completer<MarkNotificationReadResult>();

      final repo = FakeNotificationRepository();
      repo.onGetNotifications =
          ({int limit = 20, int offset = 0}) => listCompleter.future;
      repo.onGetUnreadCount = () async => 1;
      repo.onMarkNotificationRead = (_) => markCompleter.future;

      final container = _makeContainer(repo);
      final controller =
          container.read(notificationControllerProvider.notifier);

      final f1 = controller.loadNotifications();
      final f2 = controller.loadNotifications();
      expect(repo.getNotificationsCalls, 1);

      listCompleter.complete(
        NotificationListResponse(
          items: [_sampleNotification(id: 'n-1')],
          limit: 20,
          offset: 0,
          hasMore: false,
        ),
      );
      await Future.wait([f1, f2]);

      final m1 = controller.markNotificationRead('n-1');
      final m2 = controller.markNotificationRead('n-1');
      expect(repo.markReadCalls, 1);

      markCompleter.complete(
        MarkNotificationReadResult(id: 'n-1', isRead: true, readAt: null),
      );
      await Future.wait([m1, m2]);
    });

    test('stale response protection discards older out-of-order response',
        () async {
      final firstCompleter = Completer<NotificationListResponse>();
      final secondCompleter = Completer<NotificationListResponse>();
      var call = 0;

      final repo = FakeNotificationRepository();
      repo.onGetNotifications = ({int limit = 20, int offset = 0}) {
        call++;
        return call == 1 ? firstCompleter.future : secondCompleter.future;
      };
      repo.onGetUnreadCount = () async => call == 1 ? 99 : 1;

      final container = _makeContainer(repo);
      final controller =
          container.read(notificationControllerProvider.notifier);

      final reqA = controller.loadNotifications();
      final reqB = controller.refreshNotifications();

      secondCompleter.complete(
        NotificationListResponse(
          items: [_sampleNotification(id: 'fresh-B')],
          limit: 20,
          offset: 0,
          hasMore: false,
        ),
      );
      await reqB;

      firstCompleter.complete(
        NotificationListResponse(
          items: [_sampleNotification(id: 'stale-A')],
          limit: 20,
          offset: 0,
          hasMore: false,
        ),
      );
      await reqA;

      final loaded =
          container.read(notificationControllerProvider) as NotificationLoaded;
      expect(loaded.items.single.id, 'fresh-B');
      expect(loaded.unreadCount, 1);
    });

    test('mutation failure preserves loaded state without corrupting items or unreadCount',
        () async {
      final repo = FakeNotificationRepository();
      repo.onGetNotifications = ({int limit = 20, int offset = 0}) async =>
          NotificationListResponse(
            items: [_sampleNotification(id: 'n-1', isRead: false)],
            limit: limit,
            offset: offset,
            hasMore: false,
          );
      repo.onGetUnreadCount = () async => 1;
      repo.onMarkNotificationRead =
          (_) async => throw const ServerException('failed', 500);
      repo.onMarkAllNotificationsRead =
          () async => throw const NetworkException('offline');

      final container = _makeContainer(repo);
      final controller =
          container.read(notificationControllerProvider.notifier);
      await controller.loadNotifications();

      await controller.markNotificationRead('n-1');
      final firstState = container.read(notificationControllerProvider);
      expect(firstState, isA<NotificationLoaded>());
      final afterFirst = firstState as NotificationLoaded;
      expect(afterFirst.items.single.isRead, false);
      expect(afterFirst.unreadCount, 1);
      expect(afterFirst.errorType, NotificationErrorType.server);

      await controller.markAllNotificationsRead();
      final secondState = container.read(notificationControllerProvider);
      expect(secondState, isA<NotificationLoaded>());
      final afterSecond = secondState as NotificationLoaded;
      expect(afterSecond.items.single.isRead, false);
      expect(afterSecond.unreadCount, 1);
      expect(afterSecond.errorType, NotificationErrorType.network);
    });

    test('401 on load or mutation transitions to unauthorized NotificationError',
        () async {
      final repo = FakeNotificationRepository();
      repo.onGetNotifications = ({int limit = 20, int offset = 0}) async =>
          NotificationListResponse(
            items: [_sampleNotification(id: 'n-1', isRead: false)],
            limit: limit,
            offset: offset,
            hasMore: false,
          );
      repo.onGetUnreadCount = () async => 1;
      repo.onMarkNotificationRead =
          (_) async => throw const UnauthorizedException('انتهت الجلسة');

      final container = _makeContainer(repo);
      final controller =
          container.read(notificationControllerProvider.notifier);
      await controller.loadNotifications();

      await controller.markNotificationRead('n-1');
      final state = container.read(notificationControllerProvider);
      expect(state, isA<NotificationError>());
      expect(
        (state as NotificationError).errorType,
        NotificationErrorType.unauthorized,
      );
      expect(state.items.single.id, 'n-1');
    });
  });
}
