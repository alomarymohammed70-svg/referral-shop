import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../datasources/wallet_remote_data_source.dart';
import '../models/ledger_entry_model.dart';
import '../models/wallet_balance_model.dart';

/// Provider exposing the [WalletRepositoryContract].
final walletRepositoryProvider = Provider<WalletRepositoryContract>((ref) {
  final remoteDataSource = ref.watch(walletRemoteDataSourceProvider);
  return WalletRepository(remoteDataSource: remoteDataSource);
});

/// Contract for reading wallet balance and ledger transactions.
abstract interface class WalletRepositoryContract {
  Future<WalletBalanceModel> getWallet();
  Future<List<LedgerEntryModel>> getTransactions();
  Future<WalletBalanceModel> reconcile();
}

/// Repository coordinating wallet and ledger data retrieval.
class WalletRepository implements WalletRepositoryContract {
  final WalletRemoteDataSourceContract _remoteDataSource;

  WalletRepository({
    WalletRemoteDataSourceContract? remoteDataSource,
  }) : _remoteDataSource = remoteDataSource ?? WalletRemoteDataSource();

  @override
  Future<WalletBalanceModel> getWallet() => _remoteDataSource.getWallet();

  @override
  Future<List<LedgerEntryModel>> getTransactions() =>
      _remoteDataSource.getTransactions();

  @override
  Future<WalletBalanceModel> reconcile() => _remoteDataSource.reconcile();
}
