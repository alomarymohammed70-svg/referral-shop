import '../../../../core/network/api_exceptions.dart';

/// Represents a customer notification item returned by `/api/notifications`.
class NotificationModel {
  final String id;
  final String type;
  final String title;
  final String body;
  final bool isRead;
  final String? relatedEntityType;
  final String? relatedEntityId;
  final DateTime createdAt;
  final DateTime? readAt;

  const NotificationModel({
    required this.id,
    required this.type,
    required this.title,
    required this.body,
    required this.isRead,
    this.relatedEntityType,
    this.relatedEntityId,
    required this.createdAt,
    this.readAt,
  });

  factory NotificationModel.fromJson(Map<String, dynamic> json) {
    return NotificationModel(
      id: _requireNonEmptyString(json['id'], 'id'),
      type: _requireNonEmptyString(json['type'], 'type'),
      title: _requireNonEmptyString(json['title'], 'title'),
      body: _requireNonEmptyString(json['body'], 'body'),
      isRead: _requireBool(json['isRead'], 'isRead'),
      relatedEntityType: _nullableString(
        json['relatedEntityType'],
        'relatedEntityType',
      ),
      relatedEntityId: _nullableString(
        json['relatedEntityId'],
        'relatedEntityId',
      ),
      createdAt: _requireDateTime(json['createdAt'], 'createdAt'),
      readAt: _nullableDateTime(json['readAt'], 'readAt'),
    );
  }

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is NotificationModel &&
          runtimeType == other.runtimeType &&
          id == other.id &&
          type == other.type &&
          title == other.title &&
          body == other.body &&
          isRead == other.isRead &&
          relatedEntityType == other.relatedEntityType &&
          relatedEntityId == other.relatedEntityId &&
          createdAt == other.createdAt &&
          readAt == other.readAt;

  @override
  int get hashCode => Object.hash(
        id,
        type,
        title,
        body,
        isRead,
        relatedEntityType,
        relatedEntityId,
        createdAt,
        readAt,
      );
}

/// Paginated list response returned by `GET /api/notifications`.
class NotificationListResponse {
  final List<NotificationModel> items;
  final int limit;
  final int offset;
  final bool hasMore;

  const NotificationListResponse({
    required this.items,
    required this.limit,
    required this.offset,
    required this.hasMore,
  });

  factory NotificationListResponse.fromJson(Map<String, dynamic> json) {
    final rawItems = json['items'];
    if (rawItems is! List) {
      throw const ValidationException(
        'استجابة غير صالحة لقائمة الإشعارات من الخادم.',
      );
    }

    final parsedItems = <NotificationModel>[];
    for (final raw in rawItems) {
      if (raw is! Map<String, dynamic>) {
        throw const ValidationException(
          'استجابة غير صالحة لعنصر إشعار في القائمة.',
        );
      }
      parsedItems.add(NotificationModel.fromJson(raw));
    }

    return NotificationListResponse(
      items: List<NotificationModel>.unmodifiable(parsedItems),
      limit: _requireInt(json['limit'], 'limit'),
      offset: _requireInt(json['offset'], 'offset'),
      hasMore: _requireBool(json['hasMore'], 'hasMore'),
    );
  }
}

/// Response returned by `POST /api/notifications/:id/read`.
class MarkNotificationReadResult {
  final String id;
  final bool isRead;
  final DateTime? readAt;

  const MarkNotificationReadResult({
    required this.id,
    required this.isRead,
    this.readAt,
  });

  factory MarkNotificationReadResult.fromJson(Map<String, dynamic> json) {
    return MarkNotificationReadResult(
      id: _requireNonEmptyString(json['id'], 'id'),
      isRead: _requireBool(json['isRead'], 'isRead'),
      readAt: _nullableDateTime(json['readAt'], 'readAt'),
    );
  }
}

String _requireNonEmptyString(Object? value, String field) {
  if (value is String && value.trim().isNotEmpty) {
    return value.trim();
  }
  throw ValidationException('استجابة غير صالحة من الخادم: حقل $field مفقود.');
}

String? _nullableString(Object? value, String field) {
  if (value == null) return null;
  if (value is String) {
    final trimmed = value.trim();
    return trimmed.isEmpty ? null : trimmed;
  }
  throw ValidationException('استجابة غير صالحة من الخادم: حقل $field غير صالح.');
}

bool _requireBool(Object? value, String field) {
  if (value is bool) return value;
  throw ValidationException('استجابة غير صالحة من الخادم: حقل $field غير صالح.');
}

int _requireInt(Object? value, String field) {
  if (value is int) return value;
  throw ValidationException('استجابة غير صالحة من الخادم: حقل $field غير صالح.');
}

DateTime _requireDateTime(Object? value, String field) {
  if (value is String) {
    final parsed = DateTime.tryParse(value);
    if (parsed != null) return parsed;
  }
  throw ValidationException('استجابة غير صالحة من الخادم: حقل $field غير صالح.');
}

DateTime? _nullableDateTime(Object? value, String field) {
  if (value == null) return null;
  if (value is String && value.trim().isEmpty) return null;
  return _requireDateTime(value, field);
}
