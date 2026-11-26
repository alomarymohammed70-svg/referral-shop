import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/network/api_client.dart';
import '../../../../core/network/api_endpoints.dart';
import '../../../../core/network/api_exceptions.dart';
import '../exceptions/order_exceptions.dart';
import '../models/create_order_request.dart';
import '../models/order_model.dart';

/// Provider exposing the [OrderRemoteDataSourceContract].
final orderRemoteDataSourceProvider =
    Provider<OrderRemoteDataSourceContract>((ref) {
  return OrderRemoteDataSource();
});

/// Contract for the remote orders and checkout data source.
abstract interface class OrderRemoteDataSourceContract {
  /// Submits a new order to the backend via POST /api/orders.
  ///
  /// Requires an [idempotencyKey] (max 128 chars) to guarantee idempotency.
  Future<OrderModel> createOrder(
    CreateOrderRequest request, {
    required String idempotencyKey,
  });

  /// Fetches orders belonging to the authenticated user via GET /api/orders.
  Future<List<OrderModel>> getMyOrders();

  /// Fetches a specific order by [id] via GET /api/orders/:id.
  Future<OrderModel> getOrderById(String id);
}

/// Remote data source communicating with the backend `/api/orders` endpoints.
class OrderRemoteDataSource implements OrderRemoteDataSourceContract {
  final ApiClient _apiClient;

  OrderRemoteDataSource({
    ApiClient? apiClient,
  }) : _apiClient = apiClient ?? ApiClient();

  @override
  Future<OrderModel> createOrder(
    CreateOrderRequest request, {
    required String idempotencyKey,
  }) async {
    final cleanKey = idempotencyKey.trim();
    if (cleanKey.isEmpty || cleanKey.length > 128) {
      throw const OrderValidationException(
        'مفتاح منع التكرار (Idempotency-Key) غير صالح أو يتجاوز الحد المسموح.',
      );
    }

    try {
      final response = await _apiClient.post(
        ApiEndpoints.orders,
        body: request.toJson(),
        headers: {
          'Idempotency-Key': cleanKey,
        },
      );

      final data = response.data;
      if (data is! Map<String, dynamic>) {
        throw const OrderValidationException('استجابة غير صالحة من خادم الطلبات.');
      }

      return OrderModel.fromJson(data);
    } on ApiException catch (e) {
      throw _mapApiException(e);
    } catch (e) {
      if (e is OrderException) rethrow;
      throw OrderNetworkException(
        'حدث خطأ غير متوقع أثناء إرسال الطلب: $e',
      );
    }
  }

  @override
  Future<List<OrderModel>> getMyOrders() async {
    try {
      final response = await _apiClient.get(ApiEndpoints.orders);

      final data = response.data;
      if (data is! List) {
        throw const OrderValidationException(
          'استجابة غير صالحة لقائمة الطلبات من الخادم.',
        );
      }

      return data
          .whereType<Map<String, dynamic>>()
          .map(OrderModel.fromJson)
          .toList();
    } on ApiException catch (e) {
      throw _mapApiException(e);
    } catch (e) {
      if (e is OrderException) rethrow;
      throw OrderNetworkException('حدث خطأ غير متوقع أثناء استرجاع الطلبات: $e');
    }
  }

  @override
  Future<OrderModel> getOrderById(String id) async {
    try {
      final response = await _apiClient.get(ApiEndpoints.orderById(id));

      final data = response.data;
      if (data is! Map<String, dynamic>) {
        throw const OrderValidationException(
          'استجابة غير صالحة لتفاصيل الطلب من الخادم.',
        );
      }

      return OrderModel.fromJson(data);
    } on ApiException catch (e) {
      throw _mapApiException(e);
    } catch (e) {
      if (e is OrderException) rethrow;
      throw OrderNetworkException('حدث خطأ غير متوقع أثناء استرجاع الطلب: $e');
    }
  }

  /// Maps generic [ApiException] to specific domain [OrderException].
  OrderException _mapApiException(ApiException e) {
    final status = e.statusCode;

    if (e is UnauthorizedException || status == 401) {
      return OrderUnauthorizedException(e.message, e.details);
    }

    if (status == 404) {
      return OrderNotFoundException(e.message, e.details);
    }

    if (status == 409) {
      return OrderConflictException(e.message, e.details);
    }

    if (e is ValidationException || status == 400 || status == 422) {
      return OrderValidationException(
        e.message,
        statusCode: status ?? 400,
        details: e.details,
      );
    }

    if (e is RequestTimeoutException || e is NetworkException) {
      return OrderNetworkException(e.message, e.details);
    }

    if (e is ServerException || (status != null && status >= 500)) {
      return OrderServerException(e.message, status ?? 500, e.details);
    }

    return OrderValidationException(
      e.message,
      statusCode: status ?? 400,
      details: e.details,
    );
  }
}
