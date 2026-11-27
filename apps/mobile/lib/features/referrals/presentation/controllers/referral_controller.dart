import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/network/api_exceptions.dart';
import '../../data/models/downline_model.dart';
import '../../data/repositories/referral_repository.dart';
import '../state/referral_state.dart';

/// Provider exposing the [ReferralController].
final referralControllerProvider =
    NotifierProvider<ReferralController, ReferralState>(
  ReferralController.new,
);

/// Riverpod controller managing referral downline list, level filtering, and pagination.
class ReferralController extends Notifier<ReferralState> {
  late ReferralRepositoryContract _repository;
  final ReferralRepositoryContract? _injectedRepository;

  int _activeRequestId = 0;
  bool _isLoading = false;
  bool _isLoadingMore = false;

  int? _selectedLevel;
  int _lastLimit = 20;
  int _lastOffset = 0;

  ReferralController({ReferralRepositoryContract? repository})
      : _injectedRepository = repository;

  @override
  ReferralState build() {
    _repository = _injectedRepository ?? ref.watch(referralRepositoryProvider);
    return const ReferralInitial();
  }

  /// Loads downline members for [level] (`null`, `1`, `2`, or `3`).
  ///
  /// Ignores overlapping calls while a load is already in flight.
  Future<void> loadDownline({
    int? level,
    int limit = 20,
    int offset = 0,
  }) {
    return _fetchDownline(
      level: level,
      limit: limit,
      offset: offset,
      force: false,
    );
  }

  /// Refreshes the current level from offset 0 while preserving existing data.
  Future<void> refreshDownline() {
    return _fetchDownline(
      level: _selectedLevel,
      limit: _lastLimit,
      offset: 0,
      force: true,
    );
  }

  /// Changes the active level filter (`null`, `1`, `2`, `3`) and loads page 0.
  Future<void> setLevel(int? level) {
    return _fetchDownline(
      level: level,
      limit: _lastLimit,
      offset: 0,
      force: true,
    );
  }

  /// Loads the next page when [ReferralLoaded.hasMore] is true.
  ///
  /// Prevents duplicate concurrent pagination requests and preserves existing
  /// items if loading the next page fails.
  Future<void> loadNextPage() async {
    final current = state;
    if (current is! ReferralLoaded) return;
    if (!current.hasMore || _isLoading || _isLoadingMore) return;

    _isLoadingMore = true;
    final requestId = _activeRequestId;
    final nextOffset = current.offset + current.items.length;

    state = current.copyWith(
      isLoadingMore: true,
      clearPaginationError: true,
    );

    try {
      final response = await _repository.getDownline(
        level: current.selectedLevel,
        limit: current.limit,
        offset: nextOffset,
      );
      if (requestId != _activeRequestId) return;

      _isLoadingMore = false;
      final latest = state;
      if (latest is! ReferralLoaded) return;

      state = latest.copyWith(
        summary: response.summary,
        items: [...latest.items, ...response.items],
        limit: response.limit,
        offset: response.offset,
        hasMore: response.hasMore,
        isLoadingMore: false,
        clearPaginationError: true,
      );
    } on ApiException catch (e) {
      if (requestId != _activeRequestId) return;
      _isLoadingMore = false;

      final mapped = _mapApiException(
        e,
        previousSummary: current.summary,
        previousItems: current.items,
        previousLimit: current.limit,
        previousOffset: current.offset,
        previousHasMore: current.hasMore,
        selectedLevel: current.selectedLevel,
      );

      if (mapped.errorType == ReferralErrorType.unauthorized) {
        state = mapped;
        return;
      }

      state = current.copyWith(
        isLoadingMore: false,
        paginationErrorMessage: mapped.message,
        paginationErrorType: mapped.errorType,
      );
    } on FormatException {
      if (requestId != _activeRequestId) return;
      _isLoadingMore = false;
      state = current.copyWith(
        isLoadingMore: false,
        paginationErrorMessage: 'استجابة غير صالحة لبيانات فريق الإحالة.',
        paginationErrorType: ReferralErrorType.validation,
      );
    } catch (_) {
      if (requestId != _activeRequestId) return;
      _isLoadingMore = false;
      state = current.copyWith(
        isLoadingMore: false,
        paginationErrorMessage: 'تعذر تحميل المزيد من الأعضاء. يرجى المحاولة لاحقًا.',
        paginationErrorType: ReferralErrorType.unknown,
      );
    }
  }

  /// Retries the failed load or failed pagination request.
  Future<void> retry() {
    final current = state;
    if (current is ReferralLoaded && current.paginationErrorMessage != null) {
      return loadNextPage();
    }
    return _fetchDownline(
      level: _selectedLevel,
      limit: _lastLimit,
      offset: _lastOffset,
      force: true,
    );
  }

  Future<void> _fetchDownline({
    required int? level,
    required int limit,
    required int offset,
    required bool force,
  }) async {
    if (!_isValidLevel(level)) {
      _activeRequestId++;
      _isLoading = false;
      _isLoadingMore = false;
      state = ReferralError(
        'المستوى المحدد غير صالح. المستويات المتاحة من 1 إلى 3 فقط.',
        errorType: ReferralErrorType.validation,
        previousSummary: state.summary,
        previousItems: state.isLoaded ? state.items : null,
        previousLimit: state.isLoaded ? state.limit : null,
        previousOffset: state.isLoaded ? state.offset : null,
        previousHasMore: state.isLoaded ? state.hasMore : null,
        selectedLevel: _selectedLevel,
      );
      return;
    }

    if (!force && _isLoading) return;

    _selectedLevel = level;
    _lastLimit = limit;
    _lastOffset = offset;
    _isLoading = true;
    _isLoadingMore = false;

    final previousSummary = state.summary;
    final previousItems = previousSummary != null ? state.items : null;
    final previousLimit = previousSummary != null ? state.limit : null;
    final previousOffset = previousSummary != null ? state.offset : null;
    final previousHasMore = previousSummary != null ? state.hasMore : null;

    final requestId = ++_activeRequestId;

    state = ReferralLoading(
      previousSummary: previousSummary,
      previousItems: previousItems,
      previousLimit: previousLimit,
      previousOffset: previousOffset,
      previousHasMore: previousHasMore,
      selectedLevel: level,
    );

    try {
      final response = await _repository.getDownline(
        level: level,
        limit: limit,
        offset: offset,
      );
      if (requestId != _activeRequestId) return;

      _isLoading = false;
      if (response.items.isEmpty) {
        state = ReferralEmpty(
          summary: response.summary,
          selectedLevel: level,
        );
      } else {
        state = ReferralLoaded(
          summary: response.summary,
          items: response.items,
          limit: response.limit,
          offset: response.offset,
          hasMore: response.hasMore,
          selectedLevel: level,
        );
      }
    } on ApiException catch (e) {
      if (requestId != _activeRequestId) return;
      _isLoading = false;
      state = _mapApiException(
        e,
        previousSummary: previousSummary,
        previousItems: previousItems,
        previousLimit: previousLimit,
        previousOffset: previousOffset,
        previousHasMore: previousHasMore,
        selectedLevel: level,
      );
    } on FormatException {
      if (requestId != _activeRequestId) return;
      _isLoading = false;
      state = ReferralError(
        'استجابة غير صالحة لبيانات فريق الإحالة.',
        errorType: ReferralErrorType.validation,
        previousSummary: previousSummary,
        previousItems: previousItems,
        previousLimit: previousLimit,
        previousOffset: previousOffset,
        previousHasMore: previousHasMore,
        selectedLevel: level,
      );
    } catch (_) {
      if (requestId != _activeRequestId) return;
      _isLoading = false;
      state = ReferralError(
        'تعذر تحميل فريق الإحالة. يرجى المحاولة لاحقًا.',
        errorType: ReferralErrorType.unknown,
        previousSummary: previousSummary,
        previousItems: previousItems,
        previousLimit: previousLimit,
        previousOffset: previousOffset,
        previousHasMore: previousHasMore,
        selectedLevel: level,
      );
    }
  }

  bool _isValidLevel(int? level) => level == null || (level >= 1 && level <= 3);

  ReferralError _mapApiException(
    ApiException error, {
    required DownlineSummaryModel? previousSummary,
    required List<DownlineItemModel>? previousItems,
    required int? previousLimit,
    required int? previousOffset,
    required bool? previousHasMore,
    required int? selectedLevel,
  }) {
    switch (error) {
      case UnauthorizedException():
      case ForbiddenException():
        return ReferralError(
          error.message.isNotEmpty
              ? error.message
              : 'انتهت الجلسة أو يلزم تسجيل الدخول للمتابعة.',
          errorType: ReferralErrorType.unauthorized,
          previousSummary: previousSummary,
          previousItems: previousItems,
          previousLimit: previousLimit,
          previousOffset: previousOffset,
          previousHasMore: previousHasMore,
          selectedLevel: selectedLevel,
        );
      case ValidationException():
        final type = switch (error.statusCode) {
          404 => ReferralErrorType.notFound,
          429 => ReferralErrorType.rateLimit,
          _ => ReferralErrorType.validation,
        };
        return ReferralError(
          error.message.isNotEmpty
              ? error.message
              : 'استجابة غير صالحة لبيانات فريق الإحالة.',
          errorType: type,
          previousSummary: previousSummary,
          previousItems: previousItems,
          previousLimit: previousLimit,
          previousOffset: previousOffset,
          previousHasMore: previousHasMore,
          selectedLevel: selectedLevel,
        );
      case NetworkException():
      case RequestTimeoutException():
        return ReferralError(
          error.message.isNotEmpty
              ? error.message
              : 'تعذر الاتصال بالخادم. يرجى التحقق من اتصالك بالإنترنت.',
          errorType: ReferralErrorType.network,
          previousSummary: previousSummary,
          previousItems: previousItems,
          previousLimit: previousLimit,
          previousOffset: previousOffset,
          previousHasMore: previousHasMore,
          selectedLevel: selectedLevel,
        );
      case ServerException():
        return ReferralError(
          error.message.isNotEmpty
              ? error.message
              : 'حدث خطأ في الخادم. يرجى المحاولة لاحقًا.',
          errorType: ReferralErrorType.server,
          previousSummary: previousSummary,
          previousItems: previousItems,
          previousLimit: previousLimit,
          previousOffset: previousOffset,
          previousHasMore: previousHasMore,
          selectedLevel: selectedLevel,
        );
    }
  }
}
