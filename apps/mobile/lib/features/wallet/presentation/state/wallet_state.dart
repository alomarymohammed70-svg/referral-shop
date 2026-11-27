import '../../data/models/ledger_entry_model.dart';
import '../../data/models/wallet_balance_model.dart';

/// Distinct categorization of wallet and ledger errors for UI rendering.
enum WalletErrorType {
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

/// Base sealed class representing the immutable state of the Wallet & Ledger screen.
sealed class WalletState {
  const WalletState();

  bool get isInitial => this is WalletInitial;
  bool get isLoading => this is WalletLoading;
  bool get isLoaded => this is WalletLoaded;
  bool get isEmpty => this is WalletEmpty;
  bool get isError => this is WalletError;

  WalletBalanceModel? get wallet => switch (this) {
        WalletLoaded(:final wallet) => wallet,
        WalletEmpty(:final wallet) => wallet,
        WalletLoading(:final previousWallet) => previousWallet,
        WalletError(:final previousWallet) => previousWallet,
        _ => null,
      };

  List<LedgerEntryModel> get transactions => switch (this) {
        WalletLoaded(:final transactions) => transactions,
        WalletLoading(:final previousTransactions) =>
          previousTransactions ?? const [],
        WalletError(:final previousTransactions) =>
          previousTransactions ?? const [],
        WalletEmpty() => const [],
        _ => const [],
      };

  String? get errorMessage => switch (this) {
        WalletError(:final message) => message,
        _ => null,
      };

  WalletErrorType? get errorType => switch (this) {
        WalletError(:final errorType) => errorType,
        _ => null,
      };
}

/// Initial state before any wallet fetch has started.
class WalletInitial extends WalletState {
  const WalletInitial();

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is WalletInitial && runtimeType == other.runtimeType;

  @override
  int get hashCode => runtimeType.hashCode;

  @override
  String toString() => 'WalletInitial()';
}

/// In-flight state while wallet balance and ledger entries are being fetched.
///
/// Preserves [previousWallet] and [previousTransactions] during pull-to-refresh.
class WalletLoading extends WalletState {
  final WalletBalanceModel? previousWallet;
  final List<LedgerEntryModel>? previousTransactions;

  const WalletLoading({
    this.previousWallet,
    this.previousTransactions,
  });

  bool get isRefreshing => previousWallet != null;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is WalletLoading &&
          runtimeType == other.runtimeType &&
          previousWallet == other.previousWallet &&
          _listEquals(previousTransactions, other.previousTransactions);

  @override
  int get hashCode => Object.hash(
        previousWallet,
        previousTransactions != null
            ? Object.hashAll(previousTransactions!)
            : null,
      );

  @override
  String toString() => 'WalletLoading(isRefreshing: $isRefreshing)';
}

/// Loaded state with a valid [wallet] balance and non-empty [transactions].
class WalletLoaded extends WalletState {
  @override
  final WalletBalanceModel wallet;

  @override
  final List<LedgerEntryModel> transactions;

  const WalletLoaded({
    required this.wallet,
    required this.transactions,
  });

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is WalletLoaded &&
          runtimeType == other.runtimeType &&
          wallet == other.wallet &&
          _listEquals(transactions, other.transactions);

  @override
  int get hashCode => Object.hash(wallet, Object.hashAll(transactions));

  @override
  String toString() =>
      'WalletLoaded(balance: ${wallet.availableBalance}, transactions: ${transactions.length})';
}

/// Empty-transactions state: [wallet] is loaded (e.g. `0.00 YER`), with zero ledger entries.
class WalletEmpty extends WalletState {
  @override
  final WalletBalanceModel wallet;

  const WalletEmpty({required this.wallet});

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is WalletEmpty &&
          runtimeType == other.runtimeType &&
          wallet == other.wallet;

  @override
  int get hashCode => wallet.hashCode;

  @override
  String toString() => 'WalletEmpty(balance: ${wallet.availableBalance})';
}

/// Error state with a presentation-safe Arabic message and error category.
class WalletError extends WalletState {
  final String message;

  @override
  final WalletErrorType errorType;

  final WalletBalanceModel? previousWallet;
  final List<LedgerEntryModel>? previousTransactions;

  const WalletError(
    this.message, {
    required this.errorType,
    this.previousWallet,
    this.previousTransactions,
  });

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is WalletError &&
          runtimeType == other.runtimeType &&
          message == other.message &&
          errorType == other.errorType &&
          previousWallet == other.previousWallet &&
          _listEquals(previousTransactions, other.previousTransactions);

  @override
  int get hashCode => Object.hash(
        message,
        errorType,
        previousWallet,
        previousTransactions != null
            ? Object.hashAll(previousTransactions!)
            : null,
      );

  @override
  String toString() =>
      'WalletError(errorType: $errorType, message: $message)';
}

bool _listEquals(List<LedgerEntryModel>? a, List<LedgerEntryModel>? b) {
  if (identical(a, b)) return true;
  if (a == null || b == null) return false;
  if (a.length != b.length) return false;
  for (var i = 0; i < a.length; i++) {
    if (a[i] != b[i]) return false;
  }
  return true;
}
