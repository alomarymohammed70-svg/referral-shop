import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../orders/data/services/idempotency_key_generator.dart';
import '../datasources/withdrawal_remote_data_source.dart';
import '../models/create_withdrawal_request.dart';
import '../models/withdrawal_model.dart';

/// Provider exposing [WithdrawalRepositoryContract].
final withdrawalRepositoryProvider =
    Provider<WithdrawalRepositoryContract>((ref) {
  final remoteDataSource = ref.watch(withdrawalRemoteDataSourceProvider);
  return WithdrawalRepository(remoteDataSource: remoteDataSource);
});

/// Contract for withdrawal creation and retrieval.
abstract interface class WithdrawalRepositoryContract {
  /// Submits a withdrawal request, generating an [idempotencyKey] if omitted,
  /// or preserving the supplied [idempotencyKey] on retry.
  Future<WithdrawalModel> createWithdrawal(
    CreateWithdrawalRequest request, {
    String? idempotencyKey,
  });

  Future<List<WithdrawalModel>> getWithdrawals();

  Future<WithdrawalModel> getWithdrawalById(String id);
}

/// Repository coordinating withdrawal API operations.
class WithdrawalRepository implements WithdrawalRepositoryContract {
  final WithdrawalRemoteDataSourceContract _remoteDataSource;

  WithdrawalRepository({
    WithdrawalRemoteDataSourceContract? remoteDataSource,
  }) : _remoteDataSource = remoteDataSource ?? WithdrawalRemoteDataSource();

  @override
  Future<WithdrawalModel> createWithdrawal(
    CreateWithdrawalRequest request, {
    String? idempotencyKey,
  }) async {
    request.validate();

    final resolvedKey =
        (idempotencyKey != null && idempotencyKey.trim().isNotEmpty)
            ? idempotencyKey.trim()
            : IdempotencyKeyGenerator.generate();

    return _remoteDataSource.createWithdrawal(
      request,
      idempotencyKey: resolvedKey,
    );
  }

  @override
  Future<List<WithdrawalModel>> getWithdrawals() =>
      _remoteDataSource.getWithdrawals();

  @override
  Future<WithdrawalModel> getWithdrawalById(String id) =>
      _remoteDataSource.getWithdrawalById(id);
}
