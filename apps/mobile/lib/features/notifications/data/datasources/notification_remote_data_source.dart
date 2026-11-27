import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/network/api_client.dart';
import '../../../../core/network/api_endpoints.dart';
import '../../../../core/network/api_exceptions.dart';
import '../models/notification_model.dart';

/// Provider exposing [NotificationRemoteDataSourceContract].
final notificationRemoteDataSourceProvider =
    Provider<NotificationRemoteDataSourceContract>((ref) {
  return NotificationRemoteDataSource();
});

/// Contract for customer notification API calls.
abstract interface class NotificationRemoteDataSourceContract {
  Future<NotificationListResponse> getNotifications({
    int limit = 20,
    int offset = 0,
  });

  Future<int> getUnreadCount();

  Future<MarkNotificationReadResult> markNotificationRead(String id);

  Future<int> markAllNotificationsRead();
}

/// Remote data source communicating with `/api/notifications` endpoints.
class NotificationRemoteDataSource
    implements NotificationRemoteDataSourceContract {
  final ApiClient _apiClient;

  NotificationRemoteDataSource({
    ApiClient? apiClient,
  }) : _apiClient = apiClient ?? ApiClient();

  @override
  Future<NotificationListResponse> getNotifications({
    int limit = 20,
    int offset = 0,
  }) async {
    final response = await _apiClient.get(
      ApiEndpoints.notifications,
      queryParameters: {
        'limit': limit,
        'offset': offset,
      },
    );

    final data = response.data;
    if (data is! Map<String, dynamic>) {
      throw const ValidationException(
        'استجابة غير صالحة لقائمة الإشعارات من الخادم.',
      );
    }

    return NotificationListResponse.fromJson(data);
  }

  @override
  Future<int> getUnreadCount() async {
    final response = await _apiClient.get(ApiEndpoints.notificationsUnreadCount);

    final data = response.data;
    if (data is! Map<String, dynamic> || data['unreadCount'] is! int) {
      throw const ValidationException(
        'استجابة غير صالحة لعدد الإشعارات غير المقروءة.',
      );
    }

    return data['unreadCount'] as int;
  }

  @override
  Future<MarkNotificationReadResult> markNotificationRead(String id) async {
    final cleanId = id.trim();
    if (cleanId.isEmpty) {
      throw const ValidationException('معرف الإشعار مطلوب.');
    }

    final response = await _apiClient.post(
      ApiEndpoints.notificationRead(cleanId),
    );

    final data = response.data;
    if (data is! Map<String, dynamic>) {
      throw const ValidationException(
        'استجابة غير صالحة عند تحديث حالة الإشعار.',
      );
    }

    return MarkNotificationReadResult.fromJson(data);
  }

  @override
  Future<int> markAllNotificationsRead() async {
    final response = await _apiClient.post(ApiEndpoints.notificationsReadAll);

    final data = response.data;
    if (data is! Map<String, dynamic> || data['updatedCount'] is! int) {
      throw const ValidationException(
        'استجابة غير صالحة عند تحديد جميع الإشعارات كمقروءة.',
      );
    }

    return data['updatedCount'] as int;
  }
}
