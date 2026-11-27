import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../datasources/commission_remote_data_source.dart';
import '../models/commission_model.dart';

/// Provider exposing the [CommissionRepositoryContract].
final commissionRepositoryProvider =
    Provider<CommissionRepositoryContract>((ref) {
  final remoteDataSource = ref.watch(commissionRemoteDataSourceProvider);
  return CommissionRepository(remoteDataSource: remoteDataSource);
});

/// Contract for reading user commission history.
abstract interface class CommissionRepositoryContract {
  Future<List<CommissionModel>> getCommissions();
}

/// Repository coordinating commission history retrieval.
class CommissionRepository implements CommissionRepositoryContract {
  final CommissionRemoteDataSourceContract _remoteDataSource;

  CommissionRepository({
    CommissionRemoteDataSourceContract? remoteDataSource,
  }) : _remoteDataSource = remoteDataSource ?? CommissionRemoteDataSource();

  @override
  Future<List<CommissionModel>> getCommissions() =>
      _remoteDataSource.getCommissions();
}
