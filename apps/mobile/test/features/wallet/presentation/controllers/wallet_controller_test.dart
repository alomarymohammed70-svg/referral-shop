import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/network/api_exceptions.dart';
import 'package:mobile/features/wallet/data/models/ledger_entry_model.dart';
import 'package:mobile/features/wallet/data/models/wallet_balance_model.dart';
import 'package:mobile/features/wallet/data/repositories/wallet_repository.dart';
import 'package:mobile/features/wallet/presentation/controllers/wallet_controller.dart';
import 'package:mobile/features/wallet/presentation/state/wallet_state.dart';

class FakeWalletRepository implements WalletRepositoryContract {
  Future<WalletBalanceModel> Function()? onGetWallet;
  Future<List<LedgerEntryModel>> Function()? onGetTransactions;
  int getWalletCalls = 0;
  int getTransactionsCalls = 0;

  @override
  Future<WalletBalanceModel> getWallet() {
    getWalletCalls++;
    return onGetWallet!();
  }

  @override
  Future<List<LedgerEntryModel>> getTransactions() {
    getTransactionsCalls++;
    return onGetTransactions!();
  }

  @override
  Future<WalletBalanceModel> reconcile() => onGetWallet!();
}

WalletBalanceModel buildWallet({
  String availableBalance = '3500.00',
  String ledgerDerivedBalance = '3500.00',
}) {
  return WalletBalanceModel(
    userId: 'user-1',
    currency: 'YER',
    availableBalance: availableBalance,
    ledgerDerivedBalance: ledgerDerivedBalance,
    reconciled: true,
  );
}

LedgerEntryModel buildEntry({
  String id = 'led-1',
  String amount = '2000.50',
  LedgerDirection direction = LedgerDirection.credit,
}) {
  return LedgerEntryModel(
    id: id,
    userId: 'user-1',
    entryType: LedgerEntryType.commission,
    rawEntryType: 'COMMISSION',
    direction: direction,
    rawDirection: direction.value,
    amount: amount,
    currency: 'YER',
    referenceType: 'COMMISSION',
    referenceId: 'comm-1',
    commissionId: 'comm-1',
    withdrawalId: null,
    adjustmentId: null,
    description: 'Commission credit',
    createdAt: DateTime.parse('2026-11-26T18:14:00.000Z'),
  );
}

ProviderContainer createContainer(FakeWalletRepository repo) {
  return ProviderContainer(
    overrides: [
      walletRepositoryProvider.overrideWithValue(repo),
    ],
  );
}

void main() {
  group('WalletController & WalletState Unit Tests', () {
    test('1. Initial state makes zero repository calls', () {
      final repo = FakeWalletRepository();
      final container = createContainer(repo);
      addTearDown(container.dispose);

      final state = container.read(walletControllerProvider);
      expect(state, const WalletInitial());
      expect(state.isInitial, isTrue);
      expect(repo.getWalletCalls, 0);
      expect(repo.getTransactionsCalls, 0);
    });

    test('2-4. Loading -> Loaded balance & transactions with String financial amounts', () async {
      final walletCompleter = Completer<WalletBalanceModel>();
      final txCompleter = Completer<List<LedgerEntryModel>>();
      final repo = FakeWalletRepository();
      repo.onGetWallet = () => walletCompleter.future;
      repo.onGetTransactions = () => txCompleter.future;

      final container = createContainer(repo);
      addTearDown(container.dispose);

      final future =
          container.read(walletControllerProvider.notifier).loadWallet();
      expect(container.read(walletControllerProvider), isA<WalletLoading>());
      expect(
        (container.read(walletControllerProvider) as WalletLoading).isRefreshing,
        isFalse,
      );

      walletCompleter.complete(buildWallet(availableBalance: '3500.00'));
      txCompleter.complete([buildEntry(amount: '2000.50')]);
      await future;

      final state = container.read(walletControllerProvider);
      expect(state, isA<WalletLoaded>());
      expect(state.wallet?.availableBalance, isA<String>());
      expect(state.wallet?.availableBalance, '3500.00');
      expect(state.transactions.single.amount, isA<String>());
      expect(state.transactions.single.amount, '2000.50');
    });

    test('5. Zero balance ("0.00" / "0") + empty transactions yields WalletEmpty (not Error)', () async {
      final repo = FakeWalletRepository();
      repo.onGetWallet = () async => buildWallet(
            availableBalance: '0.00',
            ledgerDerivedBalance: '0',
          );
      repo.onGetTransactions = () async => [];

      final container = createContainer(repo);
      addTearDown(container.dispose);

      await container.read(walletControllerProvider.notifier).loadWallet();

      final state = container.read(walletControllerProvider);
      expect(state, isA<WalletEmpty>());
      expect(state.isError, isFalse);
      expect(state.wallet?.availableBalance, '0.00');
      expect(state.wallet?.ledgerDerivedBalance, '0');
      expect(state.transactions, isEmpty);
    });

    test('6. API error transitions to WalletError with safe message', () async {
      final repo = FakeWalletRepository();
      repo.onGetWallet = () async => throw const ServerException();
      repo.onGetTransactions = () async => [];

      final container = createContainer(repo);
      addTearDown(container.dispose);

      await container.read(walletControllerProvider.notifier).loadWallet();

      final state = container.read(walletControllerProvider);
      expect(state, isA<WalletError>());
      expect(state.errorType, WalletErrorType.server);
      expect(state.errorMessage, isNotEmpty);
    });

    test('7. 401 UnauthorizedException maps to WalletErrorType.unauthorized', () async {
      final repo = FakeWalletRepository();
      repo.onGetWallet = () async => throw const UnauthorizedException();
      repo.onGetTransactions = () async => [];

      final container = createContainer(repo);
      addTearDown(container.dispose);

      await container.read(walletControllerProvider.notifier).loadWallet();

      final state = container.read(walletControllerProvider);
      expect(state, isA<WalletError>());
      expect(state.errorType, WalletErrorType.unauthorized);
    });

    test('8. refresh preserves previous data during loading and updates on success', () async {
      final repo = FakeWalletRepository();
      repo.onGetWallet = () async => buildWallet(availableBalance: '2000.00');
      repo.onGetTransactions = () async => [buildEntry(id: 'led-1', amount: '2000.00')];

      final container = createContainer(repo);
      addTearDown(container.dispose);

      await container.read(walletControllerProvider.notifier).loadWallet();
      expect(container.read(walletControllerProvider), isA<WalletLoaded>());

      final refreshWalletCompleter = Completer<WalletBalanceModel>();
      repo.onGetWallet = () => refreshWalletCompleter.future;
      repo.onGetTransactions = () async => [
            buildEntry(id: 'led-2', amount: '1500.00'),
            buildEntry(id: 'led-1', amount: '2000.00'),
          ];

      final refreshFuture =
          container.read(walletControllerProvider.notifier).refresh();
      final loadingState = container.read(walletControllerProvider);
      expect(loadingState, isA<WalletLoading>());
      expect((loadingState as WalletLoading).isRefreshing, isTrue);
      expect(loadingState.wallet?.availableBalance, '2000.00');
      expect(loadingState.transactions.length, 1);

      refreshWalletCompleter.complete(buildWallet(availableBalance: '3500.00'));
      await refreshFuture;

      final loaded = container.read(walletControllerProvider);
      expect(loaded, isA<WalletLoaded>());
      expect(loaded.wallet?.availableBalance, '3500.00');
      expect(loaded.transactions.length, 2);
    });

    test('9. refresh failure preserves previousWallet and previousTransactions on WalletError', () async {
      final repo = FakeWalletRepository();
      repo.onGetWallet = () async => buildWallet(availableBalance: '2000.00');
      repo.onGetTransactions = () async => [buildEntry(id: 'led-1', amount: '2000.00')];

      final container = createContainer(repo);
      addTearDown(container.dispose);

      await container.read(walletControllerProvider.notifier).loadWallet();

      repo.onGetWallet = () async => throw const NetworkException();
      await container.read(walletControllerProvider.notifier).refresh();

      final state = container.read(walletControllerProvider);
      expect(state, isA<WalletError>());
      expect(state.errorType, WalletErrorType.network);
      expect(state.wallet?.availableBalance, '2000.00');
      expect(state.transactions.single.id, 'led-1');
    });

    test('10. concurrent loadWallet/refresh calls do not trigger duplicate repository fetches', () async {
      final walletCompleter = Completer<WalletBalanceModel>();
      final txCompleter = Completer<List<LedgerEntryModel>>();
      final repo = FakeWalletRepository();
      repo.onGetWallet = () => walletCompleter.future;
      repo.onGetTransactions = () => txCompleter.future;

      final container = createContainer(repo);
      addTearDown(container.dispose);

      final notifier = container.read(walletControllerProvider.notifier);
      final f1 = notifier.loadWallet();
      final f2 = notifier.refresh();
      final f3 = notifier.loadTransactions();

      expect(repo.getWalletCalls, 1);
      expect(repo.getTransactionsCalls, 1);

      walletCompleter.complete(buildWallet());
      txCompleter.complete([buildEntry()]);
      await Future.wait([f1, f2, f3]);

      expect(container.read(walletControllerProvider), isA<WalletLoaded>());
    });
  });
}
