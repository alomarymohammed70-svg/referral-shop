import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/network/api_client.dart';
import '../../../../core/network/api_endpoints.dart';
import '../../../../core/network/api_exceptions.dart';
import '../models/commission_model.dart';

/// Provider exposing the [CommissionRemoteDataSourceContract].
final commissionRemoteDataSourceProvider =
    Provider<CommissionRemoteDataSourceContract>((ref) {
  return CommissionRemoteDataSource();
});

/// Contract for the remote commissions data source.
abstract interface class CommissionRemoteDataSourceContract {
  /// Fetches commissions belonging to the authenticated user via `GET /api/commissions`.
  Future<List<CommissionModel>> getCommissions();
}

/// Remote data source communicating with `/api/commissions` endpoint.
class CommissionRemoteDataSource implements CommissionRemoteDataSourceContract {
  final ApiClient _apiClient;

  CommissionRemoteDataSource({
    ApiClient? apiClient,
  }) : _apiClient = apiClient ?? ApiClient();

  @override
  Future<List<CommissionModel>> getCommissions() async {
    final response = await _apiClient.get(ApiEndpoints.commissions);

    final data = response.data;
    if (data is! List) {
      throw const ValidationException(
        'استجابة غير صالحة لقائمة العمولات من الخادم.',
      );
    }

    final commissions = <CommissionModel>[];
    for (final item in data) {
      if (item is! Map<String, dynamic>) {
        throw const ValidationException(
          'استجابة غير صالحة لعنصر في قائمة العمولات.',
        );
      }
      commissions.add(CommissionModel.fromJson(item));
    }
    return commissions;
  }
}
