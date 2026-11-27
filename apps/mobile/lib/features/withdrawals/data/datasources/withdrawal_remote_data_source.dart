import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/network/api_client.dart';
import '../../../../core/network/api_endpoints.dart';
import '../../../../core/network/api_exceptions.dart';
import '../models/create_withdrawal_request.dart';
import '../models/withdrawal_model.dart';

/// Provider exposing [WithdrawalRemoteDataSourceContract].
final withdrawalRemoteDataSourceProvider =
    Provider<WithdrawalRemoteDataSourceContract>((ref) {
  return WithdrawalRemoteDataSource();
});

/// Contract for remote withdrawal API calls.
abstract interface class WithdrawalRemoteDataSourceContract {
  /// Submits a withdrawal request via `POST /api/withdrawals`.
  Future<WithdrawalModel> createWithdrawal(
    CreateWithdrawalRequest request, {
    required String idempotencyKey,
  });

  /// Fetches withdrawals belonging to the authenticated user via `GET /api/withdrawals`.
  Future<List<WithdrawalModel>> getWithdrawals();

  /// Fetches a specific withdrawal via `GET /api/withdrawals/:id`.
  Future<WithdrawalModel> getWithdrawalById(String id);
}

/// Remote data source communicating with `/api/withdrawals` endpoints.
class WithdrawalRemoteDataSource implements WithdrawalRemoteDataSourceContract {
  final ApiClient _apiClient;

  WithdrawalRemoteDataSource({
    ApiClient? apiClient,
  }) : _apiClient = apiClient ?? ApiClient();

  @override
  Future<WithdrawalModel> createWithdrawal(
    CreateWithdrawalRequest request, {
    required String idempotencyKey,
  }) async {
    final cleanKey = idempotencyKey.trim();
    if (cleanKey.isEmpty || cleanKey.length > 128) {
      throw const ValidationException(
        'مفتاح منع التكرار (Idempotency-Key) غير صالح.',
      );
    }

    final response = await _apiClient.post(
      ApiEndpoints.withdrawals,
      body: request.toJson(),
      headers: {
        'Idempotency-Key': cleanKey,
      },
    );

    final data = response.data;
    if (data is! Map<String, dynamic>) {
      throw const ValidationException(
        'استجابة غير صالحة من خادم طلبات السحب.',
      );
    }

    return WithdrawalModel.fromJson(data);
  }

  @override
  Future<List<WithdrawalModel>> getWithdrawals() async {
    final response = await _apiClient.get(ApiEndpoints.withdrawals);

    final data = response.data;
    if (data is! List) {
      throw const ValidationException(
        'استجابة غير صالحة لقائمة طلبات السحب من الخادم.',
      );
    }

    final items = <WithdrawalModel>[];
    for (final item in data) {
      if (item is! Map<String, dynamic>) {
        throw const ValidationException(
          'استجابة غير صالحة لعنصر في قائمة طلبات السحب.',
        );
      }
      items.add(WithdrawalModel.fromJson(item));
    }
    return items;
  }

  @override
  Future<WithdrawalModel> getWithdrawalById(String id) async {
    final cleanId = id.trim();
    if (cleanId.isEmpty) {
      throw const ValidationException('معرّف طلب السحب غير صالح.');
    }

    final response = await _apiClient.get(ApiEndpoints.withdrawalById(cleanId));

    final data = response.data;
    if (data is! Map<String, dynamic>) {
      throw const ValidationException(
        'استجابة غير صالحة لتفاصيل طلب السحب من الخادم.',
      );
    }

    return WithdrawalModel.fromJson(data);
  }
}
