import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../datasources/notification_remote_data_source.dart';
import '../models/notification_model.dart';

/// Provider exposing [NotificationRepositoryContract].
final notificationRepositoryProvider =
    Provider<NotificationRepositoryContract>((ref) {
  final remoteDataSource = ref.watch(notificationRemoteDataSourceProvider);
  return NotificationRepository(remoteDataSource: remoteDataSource);
});

/// Contract for customer notification operations.
abstract interface class NotificationRepositoryContract {
  Future<NotificationListResponse> getNotifications({
    int limit = 20,
    int offset = 0,
  });

  Future<int> getUnreadCount();

  Future<MarkNotificationReadResult> markNotificationRead(String id);

  Future<int> markAllNotificationsRead();
}

/// Repository hiding HTTP details for customer notifications.
class NotificationRepository implements NotificationRepositoryContract {
  final NotificationRemoteDataSourceContract _remoteDataSource;

  NotificationRepository({
    NotificationRemoteDataSourceContract? remoteDataSource,
  }) : _remoteDataSource = remoteDataSource ?? NotificationRemoteDataSource();

  @override
  Future<NotificationListResponse> getNotifications({
    int limit = 20,
    int offset = 0,
  }) =>
      _remoteDataSource.getNotifications(limit: limit, offset: offset);

  @override
  Future<int> getUnreadCount() => _remoteDataSource.getUnreadCount();

  @override
  Future<MarkNotificationReadResult> markNotificationRead(String id) =>
      _remoteDataSource.markNotificationRead(id);

  @override
  Future<int> markAllNotificationsRead() =>
      _remoteDataSource.markAllNotificationsRead();
}
