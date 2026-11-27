import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/network/api_exceptions.dart';
import '../../data/models/ledger_entry_model.dart';
import '../../data/models/wallet_balance_model.dart';
import '../../data/repositories/wallet_repository.dart';
import '../state/wallet_state.dart';

/// Provider exposing the [WalletController].
final walletControllerProvider =
    NotifierProvider<WalletController, WalletState>(
  WalletController.new,
);

/// Riverpod controller managing wallet balance and ledger transaction state.
class WalletController extends Notifier<WalletState> {
  late final WalletRepositoryContract _repository;
  final WalletRepositoryContract? _injectedRepository;
  int _activeRequestId = 0;

  WalletController({WalletRepositoryContract? repository})
      : _injectedRepository = repository;

  @override
  WalletState build() {
    _repository = _injectedRepository ?? ref.watch(walletRepositoryProvider);
    return const WalletInitial();
  }

  /// Loads wallet balance and ledger transactions together.
  ///
  /// Prevents overlapping in-flight fetches and preserves existing loaded data
  /// during pull-to-refresh.
  Future<void> loadWallet() async {
    if (state is WalletLoading) return;

    final previousWallet = state.wallet;
    final previousTransactions =
        previousWallet != null ? state.transactions : null;
    final requestId = ++_activeRequestId;

    state = WalletLoading(
      previousWallet: previousWallet,
      previousTransactions: previousTransactions,
    );

    try {
      final results = await Future.wait([
        _repository.getWallet(),
        _repository.getTransactions(),
      ]);
      if (requestId != _activeRequestId) return;

      final wallet = results[0] as WalletBalanceModel;
      final transactions = results[1] as List<LedgerEntryModel>;

      if (transactions.isEmpty) {
        state = WalletEmpty(wallet: wallet);
      } else {
        state = WalletLoaded(wallet: wallet, transactions: transactions);
      }
    } on ApiException catch (e) {
      if (requestId != _activeRequestId) return;
      state = _mapApiException(
        e,
        previousWallet: previousWallet,
        previousTransactions: previousTransactions,
      );
    } catch (_) {
      if (requestId != _activeRequestId) return;
      state = WalletError(
        'تعذر تحميل بيانات المحفظة. يرجى المحاولة لاحقًا.',
        errorType: WalletErrorType.unknown,
        previousWallet: previousWallet,
        previousTransactions: previousTransactions,
      );
    }
  }

  /// Loads ledger transactions (and wallet balance if not yet loaded).
  Future<void> loadTransactions() async {
    if (state is WalletLoading) return;

    final previousWallet = state.wallet;
    if (previousWallet == null) {
      return loadWallet();
    }

    final previousTransactions = state.transactions;
    final requestId = ++_activeRequestId;

    state = WalletLoading(
      previousWallet: previousWallet,
      previousTransactions: previousTransactions,
    );

    try {
      final transactions = await _repository.getTransactions();
      if (requestId != _activeRequestId) return;

      if (transactions.isEmpty) {
        state = WalletEmpty(wallet: previousWallet);
      } else {
        state = WalletLoaded(
          wallet: previousWallet,
          transactions: transactions,
        );
      }
    } on ApiException catch (e) {
      if (requestId != _activeRequestId) return;
      state = _mapApiException(
        e,
        previousWallet: previousWallet,
        previousTransactions: previousTransactions,
      );
    } catch (_) {
      if (requestId != _activeRequestId) return;
      state = WalletError(
        'تعذر تحميل سجل الحركات المالية. يرجى المحاولة لاحقًا.',
        errorType: WalletErrorType.unknown,
        previousWallet: previousWallet,
        previousTransactions: previousTransactions,
      );
    }
  }

  /// Pull-to-refresh preserving existing data during reload.
  Future<void> refresh() => loadWallet();

  /// Reconciles the wallet projection against the ledger via `GET /api/wallet/reconcile`.
  Future<void> reconcile() async {
    if (state is WalletLoading) return;

    final previousWallet = state.wallet;
    final previousTransactions =
        previousWallet != null ? state.transactions : null;
    final requestId = ++_activeRequestId;

    state = WalletLoading(
      previousWallet: previousWallet,
      previousTransactions: previousTransactions,
    );

    try {
      final reconciledWallet = await _repository.reconcile();
      if (requestId != _activeRequestId) return;

      final transactions = previousTransactions ?? const <LedgerEntryModel>[];
      if (transactions.isEmpty) {
        state = WalletEmpty(wallet: reconciledWallet);
      } else {
        state = WalletLoaded(
          wallet: reconciledWallet,
          transactions: transactions,
        );
      }
    } on ApiException catch (e) {
      if (requestId != _activeRequestId) return;
      state = _mapApiException(
        e,
        previousWallet: previousWallet,
        previousTransactions: previousTransactions,
      );
    } catch (_) {
      if (requestId != _activeRequestId) return;
      state = WalletError(
        'تعذر مطابقة المحفظة. يرجى المحاولة لاحقًا.',
        errorType: WalletErrorType.unknown,
        previousWallet: previousWallet,
        previousTransactions: previousTransactions,
      );
    }
  }

  /// Retries loading wallet and transactions.
  Future<void> retry() => loadWallet();

  WalletError _mapApiException(
    ApiException error, {
    required WalletBalanceModel? previousWallet,
    required List<LedgerEntryModel>? previousTransactions,
  }) {
    switch (error) {
      case UnauthorizedException():
        return WalletError(
          error.message.isNotEmpty
              ? error.message
              : 'انتهت الجلسة أو يلزم تسجيل الدخول للمتابعة.',
          errorType: WalletErrorType.unauthorized,
          previousWallet: previousWallet,
          previousTransactions: previousTransactions,
        );
      case ForbiddenException():
        return WalletError(
          error.message.isNotEmpty
              ? error.message
              : 'ليس لديك صلاحية للوصول إلى المحفظة.',
          errorType: WalletErrorType.unauthorized,
          previousWallet: previousWallet,
          previousTransactions: previousTransactions,
        );
      case ValidationException():
        return WalletError(
          error.message.isNotEmpty
              ? error.message
              : 'استجابة غير صالحة لبيانات المحفظة.',
          errorType: WalletErrorType.validation,
          previousWallet: previousWallet,
          previousTransactions: previousTransactions,
        );
      case NetworkException():
      case RequestTimeoutException():
        return WalletError(
          error.message.isNotEmpty
              ? error.message
              : 'تعذر الاتصال بالخادم. يرجى التحقق من اتصالك بالإنترنت.',
          errorType: WalletErrorType.network,
          previousWallet: previousWallet,
          previousTransactions: previousTransactions,
        );
      case ServerException():
        return WalletError(
          error.message.isNotEmpty
              ? error.message
              : 'حدث خطأ في الخادم. يرجى المحاولة لاحقًا.',
          errorType: WalletErrorType.server,
          previousWallet: previousWallet,
          previousTransactions: previousTransactions,
        );
    }
  }
}
