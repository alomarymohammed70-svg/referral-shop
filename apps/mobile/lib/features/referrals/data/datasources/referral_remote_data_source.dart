import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/network/api_client.dart';
import '../../../../core/network/api_endpoints.dart';
import '../../../../core/network/api_exceptions.dart';
import '../models/downline_model.dart';

/// Provider exposing [ReferralRemoteDataSourceContract].
final referralRemoteDataSourceProvider =
    Provider<ReferralRemoteDataSourceContract>((ref) {
  return ReferralRemoteDataSource();
});

/// Contract for remote referral downline API calls.
abstract interface class ReferralRemoteDataSourceContract {
  Future<DownlineResponseModel> getDownline({
    int? level,
    int limit = 20,
    int offset = 0,
  });
}

/// Remote data source communicating with `/api/referrals/downline`.
class ReferralRemoteDataSource implements ReferralRemoteDataSourceContract {
  final ApiClient _apiClient;

  ReferralRemoteDataSource({
    ApiClient? apiClient,
  }) : _apiClient = apiClient ?? ApiClient();

  @override
  Future<DownlineResponseModel> getDownline({
    int? level,
    int limit = 20,
    int offset = 0,
  }) async {
    final queryParams = <String, dynamic>{
      'limit': limit,
      'offset': offset,
      'level': ?level,
    };

    final response = await _apiClient.get(
      ApiEndpoints.referralsDownline,
      queryParameters: queryParams,
    );

    final data = response.data;
    if (data is! Map<String, dynamic>) {
      throw const ValidationException(
        'استجابة غير صالحة لبيانات شبكة الإحالات من الخادم.',
      );
    }

    return DownlineResponseModel.fromJson(data);
  }
}
