import '../../data/models/notification_model.dart';

/// Distinct categorization of notification errors for UI rendering.
enum NotificationErrorType {
  /// 401 Unauthorized / 403 Forbidden / missing or expired session.
  unauthorized,

  /// 400 Bad Request / malformed response.
  validation,

  /// 404 Not Found.
  notFound,

  /// 429 Too Many Requests.
  rateLimit,

  /// Network timeout, socket error, or device offline.
  network,

  /// 500+ Internal Server Error.
  server,

  /// Unclassified or unexpected error.
  unknown,
}

/// Base sealed class representing the immutable state of customer notifications.
sealed class NotificationState {
  const NotificationState();

  bool get isInitial => this is NotificationInitial;
  bool get isLoading => this is NotificationLoading;
  bool get isLoaded => this is NotificationLoaded;
  bool get isEmpty => this is NotificationEmpty;
  bool get isError => this is NotificationError;

  List<NotificationModel> get items => switch (this) {
        NotificationLoaded(:final items) => items,
        NotificationLoading(:final previousItems) =>
          previousItems ?? const [],
        NotificationError(:final previousItems) => previousItems ?? const [],
        NotificationEmpty() => const [],
        _ => const [],
      };

  int get unreadCount => switch (this) {
        NotificationLoaded(:final unreadCount) => unreadCount,
        NotificationEmpty(:final unreadCount) => unreadCount,
        NotificationLoading(:final previousUnreadCount) =>
          previousUnreadCount ?? 0,
        NotificationError(:final previousUnreadCount) =>
          previousUnreadCount ?? 0,
        _ => 0,
      };

  int get limit => switch (this) {
        NotificationLoaded(:final limit) => limit,
        NotificationLoading(:final previousLimit) => previousLimit ?? 20,
        NotificationError(:final previousLimit) => previousLimit ?? 20,
        _ => 20,
      };

  int get offset => switch (this) {
        NotificationLoaded(:final offset) => offset,
        NotificationLoading(:final previousOffset) => previousOffset ?? 0,
        NotificationError(:final previousOffset) => previousOffset ?? 0,
        _ => 0,
      };

  bool get hasMore => switch (this) {
        NotificationLoaded(:final hasMore) => hasMore,
        NotificationLoading(:final previousHasMore) => previousHasMore ?? false,
        NotificationError(:final previousHasMore) => previousHasMore ?? false,
        _ => false,
      };

  String? get errorMessage => switch (this) {
        NotificationError(:final message) => message,
        NotificationLoaded(:final mutationErrorMessage) => mutationErrorMessage,
        NotificationEmpty(:final mutationErrorMessage) => mutationErrorMessage,
        _ => null,
      };

  NotificationErrorType? get errorType => switch (this) {
        NotificationError(:final errorType) => errorType,
        NotificationLoaded(:final mutationErrorType) => mutationErrorType,
        NotificationEmpty(:final mutationErrorType) => mutationErrorType,
        _ => null,
      };
}

/// Initial state before any notifications fetch has started.
class NotificationInitial extends NotificationState {
  const NotificationInitial();

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is NotificationInitial && runtimeType == other.runtimeType;

  @override
  int get hashCode => runtimeType.hashCode;

  @override
  String toString() => 'NotificationInitial()';
}

/// In-flight state while notifications are being fetched.
///
/// Preserves previous loaded data during pull-to-refresh.
class NotificationLoading extends NotificationState {
  final List<NotificationModel>? previousItems;
  final int? previousLimit;
  final int? previousOffset;
  final bool? previousHasMore;
  final int? previousUnreadCount;

  const NotificationLoading({
    this.previousItems,
    this.previousLimit,
    this.previousOffset,
    this.previousHasMore,
    this.previousUnreadCount,
  });

  bool get isRefreshing => previousItems != null;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is NotificationLoading &&
          runtimeType == other.runtimeType &&
          previousLimit == other.previousLimit &&
          previousOffset == other.previousOffset &&
          previousHasMore == other.previousHasMore &&
          previousUnreadCount == other.previousUnreadCount &&
          _listEquals(previousItems, other.previousItems);

  @override
  int get hashCode => Object.hash(
        previousLimit,
        previousOffset,
        previousHasMore,
        previousUnreadCount,
        previousItems != null ? Object.hashAll(previousItems!) : null,
      );

  @override
  String toString() => 'NotificationLoading(isRefreshing: $isRefreshing)';
}

/// Loaded state with notifications list, pagination metadata, and server unread count.
class NotificationLoaded extends NotificationState {
  @override
  final List<NotificationModel> items;

  @override
  final int limit;

  @override
  final int offset;

  @override
  final bool hasMore;

  @override
  final int unreadCount;

  final bool isMutating;
  final bool isLoadingMore;
  final String? mutationErrorMessage;
  final NotificationErrorType? mutationErrorType;
  final String? paginationErrorMessage;
  final NotificationErrorType? paginationErrorType;

  const NotificationLoaded({
    required this.items,
    required this.limit,
    required this.offset,
    required this.hasMore,
    required this.unreadCount,
    this.isMutating = false,
    this.isLoadingMore = false,
    this.mutationErrorMessage,
    this.mutationErrorType,
    this.paginationErrorMessage,
    this.paginationErrorType,
  });

  NotificationLoaded copyWith({
    List<NotificationModel>? items,
    int? limit,
    int? offset,
    bool? hasMore,
    int? unreadCount,
    bool? isMutating,
    bool? isLoadingMore,
    String? mutationErrorMessage,
    NotificationErrorType? mutationErrorType,
    bool clearMutationError = false,
    String? paginationErrorMessage,
    NotificationErrorType? paginationErrorType,
    bool clearPaginationError = false,
  }) {
    return NotificationLoaded(
      items: items ?? this.items,
      limit: limit ?? this.limit,
      offset: offset ?? this.offset,
      hasMore: hasMore ?? this.hasMore,
      unreadCount: unreadCount ?? this.unreadCount,
      isMutating: isMutating ?? this.isMutating,
      isLoadingMore: isLoadingMore ?? this.isLoadingMore,
      mutationErrorMessage: clearMutationError
          ? null
          : (mutationErrorMessage ?? this.mutationErrorMessage),
      mutationErrorType: clearMutationError
          ? null
          : (mutationErrorType ?? this.mutationErrorType),
      paginationErrorMessage: clearPaginationError
          ? null
          : (paginationErrorMessage ?? this.paginationErrorMessage),
      paginationErrorType: clearPaginationError
          ? null
          : (paginationErrorType ?? this.paginationErrorType),
    );
  }

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is NotificationLoaded &&
          runtimeType == other.runtimeType &&
          limit == other.limit &&
          offset == other.offset &&
          hasMore == other.hasMore &&
          unreadCount == other.unreadCount &&
          isMutating == other.isMutating &&
          isLoadingMore == other.isLoadingMore &&
          mutationErrorMessage == other.mutationErrorMessage &&
          mutationErrorType == other.mutationErrorType &&
          paginationErrorMessage == other.paginationErrorMessage &&
          paginationErrorType == other.paginationErrorType &&
          _listEquals(items, other.items);

  @override
  int get hashCode => Object.hash(
        Object.hashAll(items),
        limit,
        offset,
        hasMore,
        unreadCount,
        isMutating,
        isLoadingMore,
        mutationErrorMessage,
        mutationErrorType,
        paginationErrorMessage,
        paginationErrorType,
      );

  @override
  String toString() =>
      'NotificationLoaded(count: ${items.length}, unreadCount: $unreadCount, hasMore: $hasMore)';
}

/// Empty state when the user has zero notifications.
class NotificationEmpty extends NotificationState {
  @override
  final int unreadCount;
  final String? mutationErrorMessage;
  final NotificationErrorType? mutationErrorType;

  const NotificationEmpty({
    this.unreadCount = 0,
    this.mutationErrorMessage,
    this.mutationErrorType,
  });

  NotificationEmpty copyWith({
    int? unreadCount,
    String? mutationErrorMessage,
    NotificationErrorType? mutationErrorType,
    bool clearMutationError = false,
  }) {
    return NotificationEmpty(
      unreadCount: unreadCount ?? this.unreadCount,
      mutationErrorMessage: clearMutationError
          ? null
          : (mutationErrorMessage ?? this.mutationErrorMessage),
      mutationErrorType: clearMutationError
          ? null
          : (mutationErrorType ?? this.mutationErrorType),
    );
  }

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is NotificationEmpty &&
          runtimeType == other.runtimeType &&
          unreadCount == other.unreadCount &&
          mutationErrorMessage == other.mutationErrorMessage &&
          mutationErrorType == other.mutationErrorType;

  @override
  int get hashCode =>
      Object.hash(unreadCount, mutationErrorMessage, mutationErrorType);

  @override
  String toString() => 'NotificationEmpty(unreadCount: $unreadCount)';
}

/// Error state when loading notifications fails.
class NotificationError extends NotificationState {
  final String message;

  @override
  final NotificationErrorType errorType;

  final List<NotificationModel>? previousItems;
  final int? previousLimit;
  final int? previousOffset;
  final bool? previousHasMore;
  final int? previousUnreadCount;

  const NotificationError(
    this.message, {
    required this.errorType,
    this.previousItems,
    this.previousLimit,
    this.previousOffset,
    this.previousHasMore,
    this.previousUnreadCount,
  });

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is NotificationError &&
          runtimeType == other.runtimeType &&
          message == other.message &&
          errorType == other.errorType &&
          previousLimit == other.previousLimit &&
          previousOffset == other.previousOffset &&
          previousHasMore == other.previousHasMore &&
          previousUnreadCount == other.previousUnreadCount &&
          _listEquals(previousItems, other.previousItems);

  @override
  int get hashCode => Object.hash(
        message,
        errorType,
        previousLimit,
        previousOffset,
        previousHasMore,
        previousUnreadCount,
        previousItems != null ? Object.hashAll(previousItems!) : null,
      );

  @override
  String toString() =>
      'NotificationError(type: $errorType, message: $message)';
}

bool _listEquals<T>(List<T>? a, List<T>? b) {
  if (identical(a, b)) return true;
  if (a == null || b == null || a.length != b.length) return false;
  for (var i = 0; i < a.length; i++) {
    if (a[i] != b[i]) return false;
  }
  return true;
}
