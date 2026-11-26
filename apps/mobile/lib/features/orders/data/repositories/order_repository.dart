import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../datasources/order_remote_data_source.dart';
import '../exceptions/order_exceptions.dart';
import '../models/create_order_request.dart';
import '../models/order_model.dart';
import '../services/idempotency_key_generator.dart';

/// Provider exposing the [OrderRepositoryContract].
final orderRepositoryProvider = Provider<OrderRepositoryContract>((ref) {
  final remoteDataSource = ref.watch(orderRemoteDataSourceProvider);
  return OrderRepository(remoteDataSource: remoteDataSource);
});

/// Contract for the orders repository.
abstract interface class OrderRepositoryContract {
  /// Submits an order request to the backend.
  ///
  /// If [idempotencyKey] is provided (e.g. during a retry attempt),
  /// it is preserved strictly. If omitted, a fresh v4 UUID is generated.
  Future<OrderModel> createOrder(
    CreateOrderRequest request, {
    String? idempotencyKey,
  });

  /// Fetches orders for the currently authenticated user.
  Future<List<OrderModel>> getMyOrders();

  /// Fetches a specific order by ID.
  Future<OrderModel> getOrderById(String id);
}

/// Repository coordinating order creation and retrieval operations.
class OrderRepository implements OrderRepositoryContract {
  final OrderRemoteDataSourceContract _remoteDataSource;

  OrderRepository({
    OrderRemoteDataSourceContract? remoteDataSource,
  }) : _remoteDataSource = remoteDataSource ?? OrderRemoteDataSource();

  @override
  Future<OrderModel> createOrder(
    CreateOrderRequest request, {
    String? idempotencyKey,
  }) async {
    if (request.items.isEmpty) {
      throw const OrderValidationException(
        'يجب أن يحتوي الطلب على منتج واحد على الأقل.',
      );
    }

    // Preserve existing key on retry, or generate a fresh key for new order
    final resolvedKey = (idempotencyKey != null && idempotencyKey.trim().isNotEmpty)
        ? idempotencyKey.trim()
        : IdempotencyKeyGenerator.generate();

    return _remoteDataSource.createOrder(
      request,
      idempotencyKey: resolvedKey,
    );
  }

  @override
  Future<List<OrderModel>> getMyOrders() => _remoteDataSource.getMyOrders();

  @override
  Future<OrderModel> getOrderById(String id) =>
      _remoteDataSource.getOrderById(id);
}
