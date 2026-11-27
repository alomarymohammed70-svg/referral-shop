import '../../data/models/withdrawal_model.dart';

/// Distinct categorization of withdrawal errors for UI presentation.
enum WithdrawalErrorType {
  /// 401 Unauthorized / missing or expired session.
  unauthorized,

  /// 400 Bad Request / validation failure.
  validation,

  /// Network timeout, socket error, or device offline.
  network,

  /// 500+ Internal Server Error or 409 Conflict.
  server,

  /// Unclassified or unexpected error.
  unknown,
}

/// Base sealed class representing immutable Withdrawal state.
sealed class WithdrawalState {
  const WithdrawalState();

  bool get isInitial => this is WithdrawalInitial;
  bool get isLoading => this is WithdrawalLoading;
  bool get isLoaded => this is WithdrawalLoaded;
  bool get isEmpty => this is WithdrawalEmpty;
  bool get isError => this is WithdrawalError;

  List<WithdrawalModel> get withdrawals => switch (this) {
        WithdrawalLoaded(:final withdrawals) => withdrawals,
        WithdrawalLoading(:final previousWithdrawals) =>
          previousWithdrawals ?? const [],
        WithdrawalError(:final previousWithdrawals) =>
          previousWithdrawals ?? const [],
        WithdrawalEmpty() => const [],
        _ => const [],
      };

  WithdrawalModel? get selectedWithdrawal => switch (this) {
        WithdrawalLoaded(:final selectedWithdrawal) => selectedWithdrawal,
        WithdrawalEmpty(:final selectedWithdrawal) => selectedWithdrawal,
        WithdrawalLoading(:final previousSelectedWithdrawal) =>
          previousSelectedWithdrawal,
        WithdrawalError(:final previousSelectedWithdrawal) =>
          previousSelectedWithdrawal,
        _ => null,
      };

  WithdrawalModel? get lastCreatedWithdrawal => switch (this) {
        WithdrawalLoaded(:final lastCreatedWithdrawal) => lastCreatedWithdrawal,
        WithdrawalEmpty(:final lastCreatedWithdrawal) => lastCreatedWithdrawal,
        _ => null,
      };

  String? get errorMessage => switch (this) {
        WithdrawalError(:final message) => message,
        _ => null,
      };

  WithdrawalErrorType? get errorType => switch (this) {
        WithdrawalError(:final errorType) => errorType,
        _ => null,
      };
}

/// Initial state before any withdrawal operation has started.
class WithdrawalInitial extends WithdrawalState {
  const WithdrawalInitial();

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is WithdrawalInitial && runtimeType == other.runtimeType;

  @override
  int get hashCode => runtimeType.hashCode;

  @override
  String toString() => 'WithdrawalInitial()';
}

/// In-flight state while loading list, loading details, or submitting a withdrawal.
class WithdrawalLoading extends WithdrawalState {
  final List<WithdrawalModel>? previousWithdrawals;
  final WithdrawalModel? previousSelectedWithdrawal;
  final bool isSubmitting;

  const WithdrawalLoading({
    this.previousWithdrawals,
    this.previousSelectedWithdrawal,
    this.isSubmitting = false,
  });

  bool get isRefreshing => previousWithdrawals != null;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is WithdrawalLoading &&
          runtimeType == other.runtimeType &&
          isSubmitting == other.isSubmitting &&
          previousSelectedWithdrawal == other.previousSelectedWithdrawal &&
          _listEquals(previousWithdrawals, other.previousWithdrawals);

  @override
  int get hashCode => Object.hash(
        isSubmitting,
        previousSelectedWithdrawal,
        previousWithdrawals != null ? Object.hashAll(previousWithdrawals!) : null,
      );

  @override
  String toString() =>
      'WithdrawalLoading(isRefreshing: $isRefreshing, isSubmitting: $isSubmitting)';
}

/// Loaded state holding the withdrawal list and/or selected detail record.
class WithdrawalLoaded extends WithdrawalState {
  @override
  final List<WithdrawalModel> withdrawals;

  @override
  final WithdrawalModel? selectedWithdrawal;

  @override
  final WithdrawalModel? lastCreatedWithdrawal;

  const WithdrawalLoaded({
    required this.withdrawals,
    this.selectedWithdrawal,
    this.lastCreatedWithdrawal,
  });

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is WithdrawalLoaded &&
          runtimeType == other.runtimeType &&
          selectedWithdrawal == other.selectedWithdrawal &&
          lastCreatedWithdrawal == other.lastCreatedWithdrawal &&
          _listEquals(withdrawals, other.withdrawals);

  @override
  int get hashCode => Object.hash(
        Object.hashAll(withdrawals),
        selectedWithdrawal,
        lastCreatedWithdrawal,
      );

  @override
  String toString() =>
      'WithdrawalLoaded(count: ${withdrawals.length}, hasSelected: ${selectedWithdrawal != null})';
}

/// Empty state when the user has zero withdrawals (not an error).
class WithdrawalEmpty extends WithdrawalState {
  @override
  final WithdrawalModel? selectedWithdrawal;

  @override
  final WithdrawalModel? lastCreatedWithdrawal;

  const WithdrawalEmpty({
    this.selectedWithdrawal,
    this.lastCreatedWithdrawal,
  });

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is WithdrawalEmpty &&
          runtimeType == other.runtimeType &&
          selectedWithdrawal == other.selectedWithdrawal &&
          lastCreatedWithdrawal == other.lastCreatedWithdrawal;

  @override
  int get hashCode => Object.hash(selectedWithdrawal, lastCreatedWithdrawal);

  @override
  String toString() => 'WithdrawalEmpty()';
}

/// Error state with a presentation-safe message and error classification.
class WithdrawalError extends WithdrawalState {
  final String message;

  @override
  final WithdrawalErrorType errorType;

  final List<WithdrawalModel>? previousWithdrawals;
  final WithdrawalModel? previousSelectedWithdrawal;

  const WithdrawalError(
    this.message, {
    required this.errorType,
    this.previousWithdrawals,
    this.previousSelectedWithdrawal,
  });

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is WithdrawalError &&
          runtimeType == other.runtimeType &&
          message == other.message &&
          errorType == other.errorType &&
          previousSelectedWithdrawal == other.previousSelectedWithdrawal &&
          _listEquals(previousWithdrawals, other.previousWithdrawals);

  @override
  int get hashCode => Object.hash(
        message,
        errorType,
        previousSelectedWithdrawal,
        previousWithdrawals != null ? Object.hashAll(previousWithdrawals!) : null,
      );

  @override
  String toString() =>
      'WithdrawalError(errorType: $errorType, message: $message)';
}

bool _listEquals(List<WithdrawalModel>? a, List<WithdrawalModel>? b) {
  if (identical(a, b)) return true;
  if (a == null || b == null) return false;
  if (a.length != b.length) return false;
  for (var i = 0; i < a.length; i++) {
    if (a[i] != b[i]) return false;
  }
  return true;
}
