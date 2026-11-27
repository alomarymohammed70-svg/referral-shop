import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../datasources/referral_remote_data_source.dart';
import '../models/downline_model.dart';

/// Provider exposing [ReferralRepositoryContract].
final referralRepositoryProvider = Provider<ReferralRepositoryContract>((ref) {
  final remoteDataSource = ref.watch(referralRemoteDataSourceProvider);
  return ReferralRepository(remoteDataSource: remoteDataSource);
});

/// Contract for referral downline data retrieval.
abstract interface class ReferralRepositoryContract {
  Future<DownlineResponseModel> getDownline({
    int? level,
    int limit = 20,
    int offset = 0,
  });
}

/// Repository hiding HTTP details for referral downline retrieval.
class ReferralRepository implements ReferralRepositoryContract {
  final ReferralRemoteDataSourceContract _remoteDataSource;

  ReferralRepository({
    ReferralRemoteDataSourceContract? remoteDataSource,
  }) : _remoteDataSource = remoteDataSource ?? ReferralRemoteDataSource();

  @override
  Future<DownlineResponseModel> getDownline({
    int? level,
    int limit = 20,
    int offset = 0,
  }) =>
      _remoteDataSource.getDownline(
        level: level,
        limit: limit,
        offset: offset,
      );
}
