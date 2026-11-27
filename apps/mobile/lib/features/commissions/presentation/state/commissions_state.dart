import '../../data/models/commission_model.dart';

/// Distinct categorization of commission loading errors for UI rendering.
enum CommissionsErrorType {
  /// 401 Unauthorized / missing or expired session.
  unauthorized,

  /// 400 Bad Request / malformed response.
  validation,

  /// Network timeout, socket error, or device offline.
  network,

  /// 500+ Internal Server Error.
  server,

  /// Unclassified or unexpected error.
  unknown,
}

/// Base sealed class representing the immutable state of the Commissions list.
sealed class CommissionsState {
  const CommissionsState();

  bool get isInitial => this is CommissionsInitial;
  bool get isLoading => this is CommissionsLoading;
  bool get isLoaded => this is CommissionsLoaded;
  bool get isEmpty => this is CommissionsEmpty;
  bool get isError => this is CommissionsError;

  List<CommissionModel> get commissions => switch (this) {
        CommissionsLoaded(:final commissions) => commissions,
        CommissionsLoading(:final previousCommissions) =>
          previousCommissions ?? const [],
        CommissionsError(:final previousCommissions) =>
          previousCommissions ?? const [],
        CommissionsEmpty() => const [],
        _ => const [],
      };

  String? get errorMessage => switch (this) {
        CommissionsError(:final message) => message,
        _ => null,
      };

  CommissionsErrorType? get errorType => switch (this) {
        CommissionsError(:final errorType) => errorType,
        _ => null,
      };
}

/// Initial state before any commissions fetch has started.
class CommissionsInitial extends CommissionsState {
  const CommissionsInitial();

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is CommissionsInitial && runtimeType == other.runtimeType;

  @override
  int get hashCode => runtimeType.hashCode;

  @override
  String toString() => 'CommissionsInitial()';
}

/// In-flight state while commissions are being fetched from the backend.
///
/// Preserves [previousCommissions] during pull-to-refresh.
class CommissionsLoading extends CommissionsState {
  final List<CommissionModel>? previousCommissions;

  const CommissionsLoading({this.previousCommissions});

  bool get isRefreshing => previousCommissions != null;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is CommissionsLoading &&
          runtimeType == other.runtimeType &&
          _listEquals(previousCommissions, other.previousCommissions);

  @override
  int get hashCode => previousCommissions != null
      ? Object.hashAll(previousCommissions!)
      : runtimeType.hashCode;

  @override
  String toString() => 'CommissionsLoading(isRefreshing: $isRefreshing)';
}

/// Loaded state with at least one commission record.
class CommissionsLoaded extends CommissionsState {
  @override
  final List<CommissionModel> commissions;

  const CommissionsLoaded(this.commissions);

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is CommissionsLoaded &&
          runtimeType == other.runtimeType &&
          _listEquals(commissions, other.commissions);

  @override
  int get hashCode => Object.hashAll(commissions);

  @override
  String toString() =>
      'CommissionsLoaded(count: ${commissions.length})';
}

/// Empty state when the user has zero commissions.
class CommissionsEmpty extends CommissionsState {
  const CommissionsEmpty();

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is CommissionsEmpty && runtimeType == other.runtimeType;

  @override
  int get hashCode => runtimeType.hashCode;

  @override
  String toString() => 'CommissionsEmpty()';
}

/// Error state with a presentation-safe Arabic message and error category.
class CommissionsError extends CommissionsState {
  final String message;

  @override
  final CommissionsErrorType errorType;

  final List<CommissionModel>? previousCommissions;

  const CommissionsError(
    this.message, {
    required this.errorType,
    this.previousCommissions,
  });

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is CommissionsError &&
          runtimeType == other.runtimeType &&
          message == other.message &&
          errorType == other.errorType &&
          _listEquals(previousCommissions, other.previousCommissions);

  @override
  int get hashCode => Object.hash(
        message,
        errorType,
        previousCommissions != null
            ? Object.hashAll(previousCommissions!)
            : null,
      );

  @override
  String toString() =>
      'CommissionsError(errorType: $errorType, message: $message)';
}

bool _listEquals(List<CommissionModel>? a, List<CommissionModel>? b) {
  if (identical(a, b)) return true;
  if (a == null || b == null) return false;
  if (a.length != b.length) return false;
  for (var i = 0; i < a.length; i++) {
    if (a[i] != b[i]) return false;
  }
  return true;
}
