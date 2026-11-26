import '../../data/models/order_model.dart';

/// Distinct categorization of order detail errors for UI rendering.
enum OrderDetailsErrorType {
  /// 401 Unauthorized / missing or expired session.
  unauthorized,

  /// 400 Bad Request / validation error.
  validation,

  /// 409 Conflict.
  conflict,

  /// Network timeout, socket error, or device offline.
  network,

  /// 500+ Internal Server Error.
  server,

  /// Unclassified or unexpected error.
  unknown,
}

/// Base sealed class representing the immutable state of Order Details.
sealed class OrderDetailsState {
  const OrderDetailsState();

  /// Whether details fetch has not yet been requested.
  bool get isInitial => this is OrderDetailsInitial;

  /// Whether an order is actively being fetched.
  bool get isLoading => this is OrderDetailsLoading;

  /// Whether the order was successfully retrieved.
  bool get isSuccess => this is OrderDetailsSuccess;

  /// Whether the requested order was not found (404 or belonging to another user).
  bool get isNotFound => this is OrderDetailsNotFound;

  /// Whether the fetch resulted in an error (other than 404 not found).
  bool get isError => this is OrderDetailsError;

  /// The loaded [OrderModel], available only on [OrderDetailsSuccess].
  OrderModel? get order => switch (this) {
        OrderDetailsSuccess(:final order) => order,
        _ => null,
      };

  /// Human-readable error message, available on [OrderDetailsNotFound] and [OrderDetailsError].
  String? get errorMessage => switch (this) {
        OrderDetailsNotFound(:final message) => message,
        OrderDetailsError(:final message) => message,
        _ => null,
      };

  /// Specific error classification, available only on [OrderDetailsError].
  OrderDetailsErrorType? get errorType => switch (this) {
        OrderDetailsError(:final errorType) => errorType,
        _ => null,
      };
}

/// Initial idle state before fetching order details.
class OrderDetailsInitial extends OrderDetailsState {
  const OrderDetailsInitial();

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is OrderDetailsInitial && runtimeType == other.runtimeType;

  @override
  int get hashCode => runtimeType.hashCode;

  @override
  String toString() => 'OrderDetailsInitial()';
}

/// In-flight state while fetching details of a specific order.
class OrderDetailsLoading extends OrderDetailsState {
  final String orderId;

  const OrderDetailsLoading({required this.orderId});

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is OrderDetailsLoading &&
          runtimeType == other.runtimeType &&
          orderId == other.orderId;

  @override
  int get hashCode => orderId.hashCode;

  @override
  String toString() => 'OrderDetailsLoading(orderId: $orderId)';
}

/// Success state holding the full verified [OrderModel] from the backend.
class OrderDetailsSuccess extends OrderDetailsState {
  @override
  final OrderModel order;

  const OrderDetailsSuccess(this.order);

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is OrderDetailsSuccess &&
          runtimeType == other.runtimeType &&
          order == other.order;

  @override
  int get hashCode => order.hashCode;

  @override
  String toString() => 'OrderDetailsSuccess(orderNumber: ${order.orderNumber})';
}

/// Distinct state when an order is not found (404) or belongs to another user.
class OrderDetailsNotFound extends OrderDetailsState {
  final String orderId;
  final String message;

  const OrderDetailsNotFound({
    required this.orderId,
    this.message = 'لم يتم العثور على الطلب المطلوب.',
  });

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is OrderDetailsNotFound &&
          runtimeType == other.runtimeType &&
          orderId == other.orderId &&
          message == other.message;

  @override
  int get hashCode => Object.hash(orderId, message);

  @override
  String toString() =>
      'OrderDetailsNotFound(orderId: $orderId, message: $message)';
}

/// Error state when fetching order details encounters a failure.
class OrderDetailsError extends OrderDetailsState {
  final String message;
  @override
  final OrderDetailsErrorType errorType;
  final String? orderId;

  const OrderDetailsError(
    this.message, {
    this.errorType = OrderDetailsErrorType.unknown,
    this.orderId,
  });

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is OrderDetailsError &&
          runtimeType == other.runtimeType &&
          message == other.message &&
          errorType == other.errorType &&
          orderId == other.orderId;

  @override
  int get hashCode => Object.hash(message, errorType, orderId);

  @override
  String toString() =>
      'OrderDetailsError(message: $message, errorType: $errorType, orderId: $orderId)';
}
