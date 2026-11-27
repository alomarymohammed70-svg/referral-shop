import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/network/api_exceptions.dart';
import 'package:mobile/core/theme/app_theme.dart';
import 'package:mobile/features/auth/data/models/login_request.dart';
import 'package:mobile/features/auth/data/models/register_request.dart';
import 'package:mobile/features/auth/data/models/user_model.dart';
import 'package:mobile/features/auth/data/repositories/auth_repository.dart';
import 'package:mobile/features/auth/presentation/controllers/auth_controller.dart';
import 'package:mobile/features/notifications/data/models/notification_model.dart';
import 'package:mobile/features/notifications/data/repositories/notification_repository.dart';
import 'package:mobile/features/notifications/presentation/pages/notifications_page.dart';

class _FakeAuthRepository implements AuthRepositoryContract {
  int logoutCalls = 0;

  @override
  Future<bool> hasSession() async => true;

  @override
  Future<UserModel> getCurrentUser() async => const UserModel(
        id: 'u-1',
        phoneNumberE164: '+967700000001',
        status: 'active',
        referralCode: 'REF-1',
        roles: ['user'],
      );

  @override
  Future<UserModel> login(LoginRequest request) async => getCurrentUser();

  @override
  Future<void> logout() async {
    logoutCalls++;
  }

  @override
  Future<bool> requestRegistrationOtp(String phoneNumber) async => true;

  @override
  Future<UserModel> register(RegisterRequest request) async => getCurrentUser();
}

class _FakeNotificationRepository implements NotificationRepositoryContract {
  Future<NotificationListResponse> Function({int limit, int offset})?
      onGetNotifications;
  Future<int> Function()? onGetUnreadCount;
  Future<MarkNotificationReadResult> Function(String id)?
      onMarkNotificationRead;
  Future<int> Function()? onMarkAllNotificationsRead;

  @override
  Future<NotificationListResponse> getNotifications({
    int limit = 20,
    int offset = 0,
  }) {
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
    if (onGetUnreadCount != null) {
      return onGetUnreadCount!();
    }
    return Future.value(0);
  }

  @override
  Future<MarkNotificationReadResult> markNotificationRead(String id) {
    if (onMarkNotificationRead != null) {
      return onMarkNotificationRead!(id);
    }
    return Future.value(
      MarkNotificationReadResult(
        id: id,
        isRead: true,
        readAt: DateTime.parse('2026-11-27T17:00:00.000Z'),
      ),
    );
  }

  @override
  Future<int> markAllNotificationsRead() {
    if (onMarkAllNotificationsRead != null) {
      return onMarkAllNotificationsRead!();
    }
    return Future.value(0);
  }
}

NotificationModel _notif({
  required String id,
  required String title,
  bool isRead = false,
}) =>
    NotificationModel(
      id: id,
      type: 'WITHDRAWAL_REQUESTED',
      title: title,
      body: 'تفاصيل الإشعار $id',
      isRead: isRead,
      relatedEntityType: 'withdrawal',
      relatedEntityId: 'wd-1',
      createdAt: DateTime.parse('2026-11-27T14:27:58.028Z'),
      readAt: isRead ? DateTime.parse('2026-11-27T15:00:00.000Z') : null,
    );

Widget _wrap(
  _FakeNotificationRepository repo,
  _FakeAuthRepository authRepo,
) {
  return ProviderScope(
    overrides: [
      notificationRepositoryProvider.overrideWithValue(repo),
      authRepositoryProvider.overrideWithValue(authRepo),
    ],
    child: MaterialApp(
      theme: AppTheme.light,
      home: const NotificationsPage(),
    ),
  );
}

void main() {
  group('NotificationsPage Widget Tests', () {
    testWidgets('1. Loading state renders CircularProgressIndicator',
        (tester) async {
      final completer = Completer<NotificationListResponse>();
      final repo = _FakeNotificationRepository();
      repo.onGetNotifications =
          ({int limit = 20, int offset = 0}) => completer.future;
      repo.onGetUnreadCount = () async => 0;

      await tester.pumpWidget(_wrap(repo, _FakeAuthRepository()));
      await tester.pump();

      expect(find.byType(CircularProgressIndicator), findsOneWidget);

      completer.complete(
        const NotificationListResponse(
          items: [],
          limit: 20,
          offset: 0,
          hasMore: false,
        ),
      );
      await tester.pumpAndSettle();
    });

    testWidgets('2. Success state renders unread count and read/unread badges',
        (tester) async {
      final repo = _FakeNotificationRepository();
      repo.onGetNotifications = ({int limit = 20, int offset = 0}) async =>
          NotificationListResponse(
            items: [
              _notif(id: 'n-1', title: 'إشعار جديد', isRead: false),
              _notif(id: 'n-2', title: 'إشعار قديم', isRead: true),
            ],
            limit: 20,
            offset: 0,
            hasMore: false,
          );
      repo.onGetUnreadCount = () async => 1;

      await tester.pumpWidget(_wrap(repo, _FakeAuthRepository()));
      await tester.pumpAndSettle();

      expect(find.text('غير المقروءة: 1'), findsOneWidget);
      expect(find.text('إشعار جديد'), findsOneWidget);
      expect(find.text('إشعار قديم'), findsOneWidget);
      expect(find.text('جديد'), findsOneWidget);
      expect(find.text('مقروء'), findsOneWidget);
      expect(find.text('قراءة الكل'), findsOneWidget);
    });

    testWidgets('3. Empty state renders Arabic empty message', (tester) async {
      final repo = _FakeNotificationRepository();

      await tester.pumpWidget(_wrap(repo, _FakeAuthRepository()));
      await tester.pumpAndSettle();

      expect(find.text('لا توجد إشعارات حاليًا'), findsOneWidget);
    });

    testWidgets('4. Error state and retry recovers notifications',
        (tester) async {
      var attempt = 0;
      final repo = _FakeNotificationRepository();
      repo.onGetNotifications = ({int limit = 20, int offset = 0}) async {
        attempt++;
        if (attempt == 1) {
          throw const NetworkException('تعذر الاتصال بالشبكة');
        }
        return NotificationListResponse(
          items: [_notif(id: 'n-1', title: 'تم الاسترداد', isRead: false)],
          limit: 20,
          offset: 0,
          hasMore: false,
        );
      };
      repo.onGetUnreadCount = () async => 1;

      await tester.pumpWidget(_wrap(repo, _FakeAuthRepository()));
      await tester.pumpAndSettle();

      expect(find.text('تعذر الاتصال بالشبكة'), findsOneWidget);
      await tester.tap(find.text('إعادة المحاولة'));
      await tester.pumpAndSettle();

      expect(find.text('تم الاسترداد'), findsOneWidget);
    });

    testWidgets('5. Mark single notification read updates UI and unread count',
        (tester) async {
      var unread = 1;
      final repo = _FakeNotificationRepository();
      repo.onGetNotifications = ({int limit = 20, int offset = 0}) async =>
          NotificationListResponse(
            items: [_notif(id: 'n-1', title: 'إشعار 1', isRead: false)],
            limit: 20,
            offset: 0,
            hasMore: false,
          );
      repo.onGetUnreadCount = () async => unread;
      repo.onMarkNotificationRead = (id) async {
        unread = 0;
        return MarkNotificationReadResult(
          id: id,
          isRead: true,
          readAt: DateTime.parse('2026-11-27T17:00:00.000Z'),
        );
      };

      await tester.pumpWidget(_wrap(repo, _FakeAuthRepository()));
      await tester.pumpAndSettle();

      expect(find.text('غير المقروءة: 1'), findsOneWidget);
      await tester.tap(find.text('تحديد كمقروء'));
      await tester.pumpAndSettle();

      expect(find.text('جميع الإشعارات مقروءة'), findsOneWidget);
      expect(find.text('مقروء'), findsOneWidget);
    });

    testWidgets('6. Mark all read marks all notifications as read',
        (tester) async {
      var unread = 2;
      final repo = _FakeNotificationRepository();
      repo.onGetNotifications = ({int limit = 20, int offset = 0}) async =>
          NotificationListResponse(
            items: [
              _notif(id: 'n-1', title: 'إشعار 1', isRead: false),
              _notif(id: 'n-2', title: 'إشعار 2', isRead: false),
            ],
            limit: 20,
            offset: 0,
            hasMore: false,
          );
      repo.onGetUnreadCount = () async => unread;
      repo.onMarkAllNotificationsRead = () async {
        unread = 0;
        return 2;
      };

      await tester.pumpWidget(_wrap(repo, _FakeAuthRepository()));
      await tester.pumpAndSettle();

      await tester.tap(find.text('قراءة الكل'));
      await tester.pumpAndSettle();

      expect(find.text('جميع الإشعارات مقروءة'), findsOneWidget);
      expect(find.text('جديد'), findsNothing);
    });

    testWidgets('7. Pagination loads next page and refresh reloads list',
        (tester) async {
      var refreshCount = 0;
      final repo = _FakeNotificationRepository();
      repo.onGetNotifications = ({int limit = 20, int offset = 0}) async {
        if (offset == 0) {
          refreshCount++;
          return NotificationListResponse(
            items: [
              _notif(
                id: 'n-1',
                title: refreshCount == 1 ? 'صفحة 1' : 'صفحة 1 محدثة',
              ),
            ],
            limit: 1,
            offset: 0,
            hasMore: true,
          );
        }
        return NotificationListResponse(
          items: [_notif(id: 'n-2', title: 'صفحة 2')],
          limit: 1,
          offset: 1,
          hasMore: false,
        );
      };
      repo.onGetUnreadCount = () async => 2;

      await tester.pumpWidget(_wrap(repo, _FakeAuthRepository()));
      await tester.pumpAndSettle();

      expect(find.text('صفحة 1'), findsOneWidget);
      await tester.tap(find.text('عرض المزيد'));
      await tester.pumpAndSettle();

      expect(find.text('صفحة 2'), findsOneWidget);
      expect(find.text('عرض المزيد'), findsNothing);

      await tester.tap(find.byIcon(Icons.refresh));
      await tester.pumpAndSettle();

      expect(find.text('صفحة 1 محدثة'), findsOneWidget);
    });

    testWidgets('8. 401 unauthorized shows login action and triggers logout',
        (tester) async {
      final authRepo = _FakeAuthRepository();
      final repo = _FakeNotificationRepository();
      repo.onGetNotifications = ({int limit = 20, int offset = 0}) async =>
          throw const UnauthorizedException('انتهت الجلسة');

      await tester.pumpWidget(_wrap(repo, authRepo));
      await tester.pumpAndSettle();

      expect(find.text('انتهت الجلسة'), findsOneWidget);
      await tester.tap(find.text('تسجيل الدخول'));
      await tester.pumpAndSettle();

      expect(authRepo.logoutCalls, 1);
    });
  });
}
