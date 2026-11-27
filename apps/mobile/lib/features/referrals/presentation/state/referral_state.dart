import '../../data/models/downline_model.dart';

/// Distinct categorization of referral downline errors for UI rendering.
enum ReferralErrorType {
  /// 401 Unauthorized / 403 Forbidden / missing or expired session.
  unauthorized,

  /// 400 Bad Request / invalid level / malformed response.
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

/// Base sealed class representing the immutable state of the Referral Downline.
sealed class ReferralState {
  const ReferralState();

  bool get isInitial => this is ReferralInitial;
  bool get isLoading => this is ReferralLoading;
  bool get isLoaded => this is ReferralLoaded;
  bool get isEmpty => this is ReferralEmpty;
  bool get isError => this is ReferralError;

  DownlineSummaryModel? get summary => switch (this) {
        ReferralLoaded(:final summary) => summary,
        ReferralEmpty(:final summary) => summary,
        ReferralLoading(:final previousSummary) => previousSummary,
        ReferralError(:final previousSummary) => previousSummary,
        _ => null,
      };

  List<DownlineItemModel> get items => switch (this) {
        ReferralLoaded(:final items) => items,
        ReferralLoading(:final previousItems) => previousItems ?? const [],
        ReferralError(:final previousItems) => previousItems ?? const [],
        ReferralEmpty() => const [],
        _ => const [],
      };

  int get limit => switch (this) {
        ReferralLoaded(:final limit) => limit,
        ReferralLoading(:final previousLimit) => previousLimit ?? 20,
        ReferralError(:final previousLimit) => previousLimit ?? 20,
        _ => 20,
      };

  int get offset => switch (this) {
        ReferralLoaded(:final offset) => offset,
        ReferralLoading(:final previousOffset) => previousOffset ?? 0,
        ReferralError(:final previousOffset) => previousOffset ?? 0,
        _ => 0,
      };

  bool get hasMore => switch (this) {
        ReferralLoaded(:final hasMore) => hasMore,
        ReferralLoading(:final previousHasMore) => previousHasMore ?? false,
        ReferralError(:final previousHasMore) => previousHasMore ?? false,
        _ => false,
      };

  int? get selectedLevel => switch (this) {
        ReferralLoaded(:final selectedLevel) => selectedLevel,
        ReferralEmpty(:final selectedLevel) => selectedLevel,
        ReferralLoading(:final selectedLevel) => selectedLevel,
        ReferralError(:final selectedLevel) => selectedLevel,
        _ => null,
      };

  String? get errorMessage => switch (this) {
        ReferralError(:final message) => message,
        ReferralLoaded(:final paginationErrorMessage) => paginationErrorMessage,
        _ => null,
      };

  ReferralErrorType? get errorType => switch (this) {
        ReferralError(:final errorType) => errorType,
        ReferralLoaded(:final paginationErrorType) => paginationErrorType,
        _ => null,
      };
}

/// Initial state before any downline fetch has started.
class ReferralInitial extends ReferralState {
  const ReferralInitial();

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is ReferralInitial && runtimeType == other.runtimeType;

  @override
  int get hashCode => runtimeType.hashCode;

  @override
  String toString() => 'ReferralInitial()';
}

/// In-flight state while downline data is being fetched.
class ReferralLoading extends ReferralState {
  final DownlineSummaryModel? previousSummary;
  final List<DownlineItemModel>? previousItems;
  final int? previousLimit;
  final int? previousOffset;
  final bool? previousHasMore;

  @override
  final int? selectedLevel;

  const ReferralLoading({
    this.previousSummary,
    this.previousItems,
    this.previousLimit,
    this.previousOffset,
    this.previousHasMore,
    this.selectedLevel,
  });

  bool get isRefreshing => previousSummary != null;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is ReferralLoading &&
          runtimeType == other.runtimeType &&
          previousSummary == other.previousSummary &&
          previousLimit == other.previousLimit &&
          previousOffset == other.previousOffset &&
          previousHasMore == other.previousHasMore &&
          selectedLevel == other.selectedLevel &&
          _listEquals(previousItems, other.previousItems);

  @override
  int get hashCode => Object.hash(
        previousSummary,
        previousLimit,
        previousOffset,
        previousHasMore,
        selectedLevel,
        previousItems != null ? Object.hashAll(previousItems!) : null,
      );

  @override
  String toString() =>
      'ReferralLoading(isRefreshing: $isRefreshing, selectedLevel: $selectedLevel)';
}

/// Loaded state with downline summary, items, pagination metadata, and active level filter.
class ReferralLoaded extends ReferralState {
  @override
  final DownlineSummaryModel summary;

  @override
  final List<DownlineItemModel> items;

  @override
  final int limit;

  @override
  final int offset;

  @override
  final bool hasMore;

  @override
  final int? selectedLevel;

  final bool isLoadingMore;
  final String? paginationErrorMessage;
  final ReferralErrorType? paginationErrorType;

  const ReferralLoaded({
    required this.summary,
    required this.items,
    required this.limit,
    required this.offset,
    required this.hasMore,
    this.selectedLevel,
    this.isLoadingMore = false,
    this.paginationErrorMessage,
    this.paginationErrorType,
  });

  ReferralLoaded copyWith({
    DownlineSummaryModel? summary,
    List<DownlineItemModel>? items,
    int? limit,
    int? offset,
    bool? hasMore,
    int? selectedLevel,
    bool clearSelectedLevel = false,
    bool? isLoadingMore,
    String? paginationErrorMessage,
    ReferralErrorType? paginationErrorType,
    bool clearPaginationError = false,
  }) {
    return ReferralLoaded(
      summary: summary ?? this.summary,
      items: items ?? this.items,
      limit: limit ?? this.limit,
      offset: offset ?? this.offset,
      hasMore: hasMore ?? this.hasMore,
      selectedLevel:
          clearSelectedLevel ? null : (selectedLevel ?? this.selectedLevel),
      isLoadingMore: isLoadingMore ?? this.isLoadingMore,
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
      other is ReferralLoaded &&
          runtimeType == other.runtimeType &&
          summary == other.summary &&
          limit == other.limit &&
          offset == other.offset &&
          hasMore == other.hasMore &&
          selectedLevel == other.selectedLevel &&
          isLoadingMore == other.isLoadingMore &&
          paginationErrorMessage == other.paginationErrorMessage &&
          paginationErrorType == other.paginationErrorType &&
          _listEquals(items, other.items);

  @override
  int get hashCode => Object.hash(
        summary,
        Object.hashAll(items),
        limit,
        offset,
        hasMore,
        selectedLevel,
        isLoadingMore,
        paginationErrorMessage,
        paginationErrorType,
      );

  @override
  String toString() =>
      'ReferralLoaded(count: ${items.length}, hasMore: $hasMore, selectedLevel: $selectedLevel)';
}

/// Empty state when the user has zero downline members for the selected level.
class ReferralEmpty extends ReferralState {
  @override
  final DownlineSummaryModel summary;

  @override
  final int? selectedLevel;

  const ReferralEmpty({
    required this.summary,
    this.selectedLevel,
  });

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is ReferralEmpty &&
          runtimeType == other.runtimeType &&
          summary == other.summary &&
          selectedLevel == other.selectedLevel;

  @override
  int get hashCode => Object.hash(summary, selectedLevel);

  @override
  String toString() => 'ReferralEmpty(selectedLevel: $selectedLevel)';
}

/// Error state when fetching downline data fails.
class ReferralError extends ReferralState {
  final String message;

  @override
  final ReferralErrorType errorType;

  final DownlineSummaryModel? previousSummary;
  final List<DownlineItemModel>? previousItems;
  final int? previousLimit;
  final int? previousOffset;
  final bool? previousHasMore;

  @override
  final int? selectedLevel;

  const ReferralError(
    this.message, {
    required this.errorType,
    this.previousSummary,
    this.previousItems,
    this.previousLimit,
    this.previousOffset,
    this.previousHasMore,
    this.selectedLevel,
  });

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is ReferralError &&
          runtimeType == other.runtimeType &&
          message == other.message &&
          errorType == other.errorType &&
          previousSummary == other.previousSummary &&
          previousLimit == other.previousLimit &&
          previousOffset == other.previousOffset &&
          previousHasMore == other.previousHasMore &&
          selectedLevel == other.selectedLevel &&
          _listEquals(previousItems, other.previousItems);

  @override
  int get hashCode => Object.hash(
        message,
        errorType,
        previousSummary,
        previousLimit,
        previousOffset,
        previousHasMore,
        selectedLevel,
        previousItems != null ? Object.hashAll(previousItems!) : null,
      );

  @override
  String toString() => 'ReferralError(type: $errorType, message: $message)';
}

bool _listEquals<T>(List<T>? a, List<T>? b) {
  if (identical(a, b)) return true;
  if (a == null || b == null || a.length != b.length) return false;
  for (var i = 0; i < a.length; i++) {
    if (a[i] != b[i]) return false;
  }
  return true;
}
