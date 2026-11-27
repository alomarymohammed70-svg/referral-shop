import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/network/api_client.dart';
import '../../../../core/network/api_endpoints.dart';
import '../../../../core/network/api_exceptions.dart';
import '../models/ledger_entry_model.dart';
import '../models/wallet_balance_model.dart';

/// Provider exposing the [WalletRemoteDataSourceContract].
final walletRemoteDataSourceProvider =
    Provider<WalletRemoteDataSourceContract>((ref) {
  return WalletRemoteDataSource();
});

/// Contract for the remote wallet and ledger data source.
abstract interface class WalletRemoteDataSourceContract {
  /// Fetches the authenticated user's wallet projection via `GET /api/wallet`.
  Future<WalletBalanceModel> getWallet();

  /// Fetches the authenticated user's ledger entries via `GET /api/wallet/transactions`.
  Future<List<LedgerEntryModel>> getTransactions();

  /// Reconciles the authenticated user's wallet via `GET /api/wallet/reconcile`.
  Future<WalletBalanceModel> reconcile();
}

/// Remote data source communicating with `/api/wallet` endpoints.
class WalletRemoteDataSource implements WalletRemoteDataSourceContract {
  final ApiClient _apiClient;

  WalletRemoteDataSource({
    ApiClient? apiClient,
  }) : _apiClient = apiClient ?? ApiClient();

  @override
  Future<WalletBalanceModel> getWallet() async {
    final response = await _apiClient.get(ApiEndpoints.wallet);

    final data = response.data;
    if (data is! Map<String, dynamic>) {
      throw const ValidationException(
        'استجابة غير صالحة لبيانات المحفظة من الخادم.',
      );
    }

    return WalletBalanceModel.fromJson(data);
  }

  @override
  Future<List<LedgerEntryModel>> getTransactions() async {
    final response = await _apiClient.get(ApiEndpoints.walletTransactions);

    final data = response.data;
    if (data is! List) {
      throw const ValidationException(
        'استجابة غير صالحة لسجل الحركات المالية من الخادم.',
      );
    }

    final entries = <LedgerEntryModel>[];
    for (final item in data) {
      if (item is! Map<String, dynamic>) {
        throw const ValidationException(
          'استجابة غير صالحة لعنصر في سجل الحركات المالية.',
        );
      }
      entries.add(LedgerEntryModel.fromJson(item));
    }
    return entries;
  }

  @override
  Future<WalletBalanceModel> reconcile() async {
    final response = await _apiClient.get(ApiEndpoints.walletReconcile);

    final data = response.data;
    if (data is! Map<String, dynamic>) {
      throw const ValidationException(
        'استجابة غير صالحة لبيانات مطابقة المحفظة من الخادم.',
      );
    }

    return WalletBalanceModel.fromJson(data);
  }
}
