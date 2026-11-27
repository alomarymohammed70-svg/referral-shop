import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/network/api_exceptions.dart';
import '../../data/models/notification_model.dart';
import '../../data/repositories/notification_repository.dart';
import '../state/notification_state.dart';

/// Provider exposing the [NotificationController].
final notificationControllerProvider =
    NotifierProvider<NotificationController, NotificationState>(
  NotificationController.new,
);

/// Riverpod controller managing customer notifications and unread count state.
class NotificationController extends Notifier<NotificationState> {
  late NotificationRepositoryContract _repository;
  final NotificationRepositoryContract? _injectedRepository;

  int _activeLoadRequestId = 0;
  int _activeUnreadRequestId = 0;
  bool _isLoadingList = false;
  bool _isLoadingMore = false;
  bool _isLoadingUnread = false;
  bool _isMutating = false;

  int _lastLimit = 20;
  int _lastOffset = 0;

  NotificationController({NotificationRepositoryContract? repository})
      : _injectedRepository = repository;

  @override
  NotificationState build() {
    _repository =
        _injectedRepository ?? ref.watch(notificationRepositoryProvider);
    return const NotificationInitial();
  }

  /// Loads notifications and authoritative unread count from the backend.
  ///
  /// Ignores overlapping calls while a list fetch is already in flight.
  Future<void> loadNotifications({int limit = 20, int offset = 0}) {
    return _fetchNotifications(limit: limit, offset: offset, force: false);
  }

  /// Refreshes notifications while preserving existing state and protecting
  /// against stale in-flight responses.
  Future<void> refreshNotifications({int? limit, int? offset}) {
    return _fetchNotifications(
      limit: limit ?? _lastLimit,
      offset: offset ?? _lastOffset,
      force: true,
    );
  }

  Future<void> _fetchNotifications({
    required int limit,
    required int offset,
    required bool force,
  }) async {
    if (!force && _isLoadingList) return;

    _lastLimit = limit;
    _lastOffset = offset;
    _isLoadingList = true;

    final previousItems = state.isLoaded ? state.items : _preservedItems();
    final previousLimit = previousItems != null ? state.limit : null;
    final previousOffset = previousItems != null ? state.offset : null;
    final previousHasMore = previousItems != null ? state.hasMore : null;
    final previousUnreadCount =
        (state.isLoaded || state.isEmpty || previousItems != null)
            ? state.unreadCount
            : null;

    final requestId = ++_activeLoadRequestId;

    state = NotificationLoading(
      previousItems: previousItems,
      previousLimit: previousLimit,
      previousOffset: previousOffset,
      previousHasMore: previousHasMore,
      previousUnreadCount: previousUnreadCount,
    );

    try {
      final results = await Future.wait([
        _repository.getNotifications(limit: limit, offset: offset),
        _repository.getUnreadCount(),
      ]);
      if (requestId != _activeLoadRequestId) return;

      _isLoadingList = false;
      final listResponse = results[0] as NotificationListResponse;
      final unreadCount = results[1] as int;

      if (listResponse.items.isEmpty) {
        state = NotificationEmpty(unreadCount: unreadCount);
      } else {
        state = NotificationLoaded(
          items: listResponse.items,
          limit: listResponse.limit,
          offset: listResponse.offset,
          hasMore: listResponse.hasMore,
          unreadCount: unreadCount,
        );
      }
    } on ApiException catch (e) {
      if (requestId != _activeLoadRequestId) return;
      _isLoadingList = false;
      state = _mapApiException(
        e,
        previousItems: previousItems,
        previousLimit: previousLimit,
        previousOffset: previousOffset,
        previousHasMore: previousHasMore,
        previousUnreadCount: previousUnreadCount,
      );
    } on FormatException {
      if (requestId != _activeLoadRequestId) return;
      _isLoadingList = false;
      state = NotificationError(
        'استجابة غير صالحة لبيانات الإشعارات.',
        errorType: NotificationErrorType.validation,
        previousItems: previousItems,
        previousLimit: previousLimit,
        previousOffset: previousOffset,
        previousHasMore: previousHasMore,
        previousUnreadCount: previousUnreadCount,
      );
    } catch (_) {
      if (requestId != _activeLoadRequestId) return;
      _isLoadingList = false;
      state = NotificationError(
        'تعذر تحميل الإشعارات. يرجى المحاولة لاحقًا.',
        errorType: NotificationErrorType.unknown,
        previousItems: previousItems,
        previousLimit: previousLimit,
        previousOffset: previousOffset,
        previousHasMore: previousHasMore,
        previousUnreadCount: previousUnreadCount,
      );
    }
  }

  /// Loads the server-authoritative unread notification count.
  Future<void> loadUnreadCount() => _fetchUnreadCount(force: false);

  /// Refreshes the unread notification count with stale-response protection.
  Future<void> refreshUnreadCount() => _fetchUnreadCount(force: true);

  Future<void> _fetchUnreadCount({required bool force}) async {
    if (!force && _isLoadingUnread) return;
    _isLoadingUnread = true;
    final requestId = ++_activeUnreadRequestId;

    try {
      final count = await _repository.getUnreadCount();
      if (requestId != _activeUnreadRequestId) return;
      _isLoadingUnread = false;

      switch (state) {
        case final NotificationLoaded loaded:
          state = loaded.copyWith(unreadCount: count);
        case final NotificationEmpty empty:
          state = empty.copyWith(unreadCount: count);
        default:
          break;
      }
    } on ApiException catch (e) {
      if (requestId != _activeUnreadRequestId) return;
      _isLoadingUnread = false;

      if (e is UnauthorizedException || e is ForbiddenException) {
        state = _mapApiException(
          e,
          previousItems: _preservedItems(),
          previousLimit: state.isLoaded ? state.limit : null,
          previousOffset: state.isLoaded ? state.offset : null,
          previousHasMore: state.isLoaded ? state.hasMore : null,
          previousUnreadCount: state.unreadCount,
        );
      }
    } catch (_) {
      if (requestId != _activeUnreadRequestId) return;
      _isLoadingUnread = false;
    }
  }

  /// Marks a single notification as read on the server, then updates local
  /// item state and reloads the authoritative unread count.
  Future<void> markNotificationRead(String id) async {
    if (_isMutating) return;
    _isMutating = true;

    final previousState = state;
    if (previousState is NotificationLoaded) {
      state = previousState.copyWith(
        isMutating: true,
        clearMutationError: true,
      );
    }

    try {
      final result = await _repository.markNotificationRead(id);
      final serverUnreadCount = await _repository.getUnreadCount();
      _isMutating = false;

      final current = state;
      if (current is NotificationLoaded) {
        final updatedItems = current.items.map((item) {
          if (item.id != id) return item;
          return NotificationModel(
            id: item.id,
            type: item.type,
            title: item.title,
            body: item.body,
            isRead: result.isRead,
            relatedEntityType: item.relatedEntityType,
            relatedEntityId: item.relatedEntityId,
            createdAt: item.createdAt,
            readAt: result.readAt ?? item.readAt,
          );
        }).toList(growable: false);

        state = current.copyWith(
          items: updatedItems,
          unreadCount: serverUnreadCount,
          isMutating: false,
          clearMutationError: true,
        );
      } else if (current is NotificationEmpty) {
        state = current.copyWith(
          unreadCount: serverUnreadCount,
          clearMutationError: true,
        );
      }
    } on ApiException catch (e) {
      _isMutating = false;
      _handleMutationFailure(e, previousState);
    } on FormatException {
      _isMutating = false;
      _restoreWithMutationError(
        previousState,
        'استجابة غير صالحة من الخادم.',
        NotificationErrorType.validation,
      );
    } catch (_) {
      _isMutating = false;
      _restoreWithMutationError(
        previousState,
        'تعذر تحديث حالة الإشعار. يرجى المحاولة لاحقًا.',
        NotificationErrorType.unknown,
      );
    }
  }

  /// Marks all notifications as read on the server and updates local state
  /// only after receiving a valid server response.
  Future<void> markAllNotificationsRead() async {
    if (_isMutating) return;
    _isMutating = true;

    final previousState = state;
    if (previousState is NotificationLoaded) {
      state = previousState.copyWith(
        isMutating: true,
        clearMutationError: true,
      );
    }

    try {
      final updatedCount = await _repository.markAllNotificationsRead();
      final serverUnreadCount = await _repository.getUnreadCount();
      _isMutating = false;

      final current = state;
      if (current is NotificationLoaded) {
        final updatedItems = updatedCount > 0
            ? current.items
                .map(
                  (item) => item.isRead
                      ? item
                      : NotificationModel(
                          id: item.id,
                          type: item.type,
                          title: item.title,
                          body: item.body,
                          isRead: true,
                          relatedEntityType: item.relatedEntityType,
                          relatedEntityId: item.relatedEntityId,
                          createdAt: item.createdAt,
                          readAt: item.readAt ?? DateTime.now().toUtc(),
                        ),
                )
                .toList(growable: false)
            : current.items;

        state = current.copyWith(
          items: updatedItems,
          unreadCount: serverUnreadCount,
          isMutating: false,
          clearMutationError: true,
        );
      } else if (current is NotificationEmpty) {
        state = current.copyWith(
          unreadCount: serverUnreadCount,
          clearMutationError: true,
        );
      }
    } on ApiException catch (e) {
      _isMutating = false;
      _handleMutationFailure(e, previousState);
    } on FormatException {
      _isMutating = false;
      _restoreWithMutationError(
        previousState,
        'استجابة غير صالحة من الخادم.',
        NotificationErrorType.validation,
      );
    } catch (_) {
      _isMutating = false;
      _restoreWithMutationError(
        previousState,
        'تعذر تحديث جميع الإشعارات. يرجى المحاولة لاحقًا.',
        NotificationErrorType.unknown,
      );
    }
  }

  /// Loads the next page of notifications when [NotificationLoaded.hasMore] is true.
  Future<void> loadNextPage() async {
    final current = state;
    if (current is! NotificationLoaded) return;
    if (!current.hasMore || _isLoadingList || _isLoadingMore) return;

    _isLoadingMore = true;
    final requestId = _activeLoadRequestId;
    final nextOffset = current.offset + current.items.length;

    state = current.copyWith(
      isLoadingMore: true,
      clearPaginationError: true,
    );

    try {
      final response = await _repository.getNotifications(
        limit: current.limit,
        offset: nextOffset,
      );
      if (requestId != _activeLoadRequestId) return;

      _isLoadingMore = false;
      final latest = state;
      if (latest is! NotificationLoaded) return;

      state = latest.copyWith(
        items: [...latest.items, ...response.items],
        limit: response.limit,
        offset: response.offset,
        hasMore: response.hasMore,
        isLoadingMore: false,
        clearPaginationError: true,
      );
    } on ApiException catch (e) {
      if (requestId != _activeLoadRequestId) return;
      _isLoadingMore = false;

      final mapped = _mapApiException(
        e,
        previousItems: current.items,
        previousLimit: current.limit,
        previousOffset: current.offset,
        previousHasMore: current.hasMore,
        previousUnreadCount: current.unreadCount,
      );

      if (mapped.errorType == NotificationErrorType.unauthorized) {
        state = mapped;
        return;
      }

      state = current.copyWith(
        isLoadingMore: false,
        paginationErrorMessage: mapped.message,
        paginationErrorType: mapped.errorType,
      );
    } on FormatException {
      if (requestId != _activeLoadRequestId) return;
      _isLoadingMore = false;
      state = current.copyWith(
        isLoadingMore: false,
        paginationErrorMessage: 'استجابة غير صالحة لبيانات الإشعارات.',
        paginationErrorType: NotificationErrorType.validation,
      );
    } catch (_) {
      if (requestId != _activeLoadRequestId) return;
      _isLoadingMore = false;
      state = current.copyWith(
        isLoadingMore: false,
        paginationErrorMessage: 'تعذر تحميل المزيد من الإشعارات. يرجى المحاولة لاحقًا.',
        paginationErrorType: NotificationErrorType.unknown,
      );
    }
  }

  /// Retries loading notifications using the last requested pagination params.
  Future<void> retry() {
    final current = state;
    if (current is NotificationLoaded &&
        current.paginationErrorMessage != null) {
      return loadNextPage();
    }
    return _fetchNotifications(
      limit: _lastLimit,
      offset: _lastOffset,
      force: true,
    );
  }

  void _handleMutationFailure(
    ApiException error,
    NotificationState previousState,
  ) {
    final mapped = _mapApiException(
      error,
      previousItems: _preservedItemsFrom(previousState),
      previousLimit: previousState.isLoaded ? previousState.limit : null,
      previousOffset: previousState.isLoaded ? previousState.offset : null,
      previousHasMore: previousState.isLoaded ? previousState.hasMore : null,
      previousUnreadCount: previousState.unreadCount,
    );

    if (mapped.errorType == NotificationErrorType.unauthorized) {
      state = mapped;
      return;
    }

    _restoreWithMutationError(previousState, mapped.message, mapped.errorType);
  }

  void _restoreWithMutationError(
    NotificationState previousState,
    String message,
    NotificationErrorType errorType,
  ) {
    switch (previousState) {
      case final NotificationLoaded loaded:
        state = loaded.copyWith(
          isMutating: false,
          mutationErrorMessage: message,
          mutationErrorType: errorType,
        );
      case final NotificationEmpty empty:
        state = empty.copyWith(
          mutationErrorMessage: message,
          mutationErrorType: errorType,
        );
      default:
        state = NotificationError(
          message,
          errorType: errorType,
          previousItems: _preservedItemsFrom(previousState),
          previousUnreadCount: previousState.unreadCount,
        );
    }
  }

  List<NotificationModel>? _preservedItems() => _preservedItemsFrom(state);

  List<NotificationModel>? _preservedItemsFrom(NotificationState target) {
    return switch (target) {
      NotificationLoaded(:final items) => items,
      NotificationLoading(:final previousItems) => previousItems,
      NotificationError(:final previousItems) => previousItems,
      NotificationEmpty() => const [],
      _ => null,
    };
  }

  NotificationError _mapApiException(
    ApiException error, {
    required List<NotificationModel>? previousItems,
    required int? previousLimit,
    required int? previousOffset,
    required bool? previousHasMore,
    required int? previousUnreadCount,
  }) {
    switch (error) {
      case UnauthorizedException():
      case ForbiddenException():
        return NotificationError(
          error.message.isNotEmpty
              ? error.message
              : 'انتهت الجلسة أو يلزم تسجيل الدخول للمتابعة.',
          errorType: NotificationErrorType.unauthorized,
          previousItems: previousItems,
          previousLimit: previousLimit,
          previousOffset: previousOffset,
          previousHasMore: previousHasMore,
          previousUnreadCount: previousUnreadCount,
        );
      case ValidationException():
        final type = switch (error.statusCode) {
          404 => NotificationErrorType.notFound,
          429 => NotificationErrorType.rateLimit,
          _ => NotificationErrorType.validation,
        };
        return NotificationError(
          error.message.isNotEmpty
              ? error.message
              : 'استجابة غير صالحة لبيانات الإشعارات.',
          errorType: type,
          previousItems: previousItems,
          previousLimit: previousLimit,
          previousOffset: previousOffset,
          previousHasMore: previousHasMore,
          previousUnreadCount: previousUnreadCount,
        );
      case NetworkException():
      case RequestTimeoutException():
        return NotificationError(
          error.message.isNotEmpty
              ? error.message
              : 'تعذر الاتصال بالخادم. يرجى التحقق من اتصالك بالإنترنت.',
          errorType: NotificationErrorType.network,
          previousItems: previousItems,
          previousLimit: previousLimit,
          previousOffset: previousOffset,
          previousHasMore: previousHasMore,
          previousUnreadCount: previousUnreadCount,
        );
      case ServerException():
        return NotificationError(
          error.message.isNotEmpty
              ? error.message
              : 'حدث خطأ في الخادم. يرجى المحاولة لاحقًا.',
          errorType: NotificationErrorType.server,
          previousItems: previousItems,
          previousLimit: previousLimit,
          previousOffset: previousOffset,
          previousHasMore: previousHasMore,
          previousUnreadCount: previousUnreadCount,
        );
    }
  }
}
