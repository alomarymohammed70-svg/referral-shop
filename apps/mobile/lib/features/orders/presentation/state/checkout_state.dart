import '../../data/models/order_model.dart';

/// Distinct categorization of checkout failures for UI and error handling.
enum CheckoutErrorType {
  /// 400 Bad Request / input validation / unavailable product / missing price.
  validation,

  /// 401 Unauthorized / missing or expired session.
  unauthorized,

  /// 404 Not Found / product or order not found.
  notFound,

  /// 409 Conflict / idempotency key conflict.
  conflict,

  /// Network timeout, socket error, or device offline.
  network,

  /// 500+ Internal Server Error.
  server,

  /// Unclassified error.
  unknown,
}

/// Base sealed class representing the immutable state of the Checkout process.
///
/// Financial rule:
/// NO financial amounts (unit price, subtotal, discount, shipping, total)
/// are stored here as values to be sent to the backend.
/// The only financial values reside within the read-only [order] snapshot
/// returned by the server on [CheckoutSuccess].
sealed class CheckoutState {
  const CheckoutState();

  /// Whether checkout has not yet started or has been reset.
  bool get isInitial => this is CheckoutInitial;

  /// Whether an order submission is actively in-flight.
  bool get isLoading => this is CheckoutLoading;

  /// Whether an order was successfully created and verified by backend.
  bool get isSuccess => this is CheckoutSuccess;

  /// Whether the last submission resulted in an error.
  bool get isError => this is CheckoutError;

  /// The resulting created [OrderModel], available only on [CheckoutSuccess].
  OrderModel? get order => switch (this) {
        CheckoutSuccess(:final order) => order,
        _ => null,
      };

  /// Human-readable error message, available only on [CheckoutError].
  String? get errorMessage => switch (this) {
        CheckoutError(:final message) => message,
        _ => null,
      };

  /// Specific error classification, available only on [CheckoutError].
  CheckoutErrorType? get errorType => switch (this) {
        CheckoutError(:final errorType) => errorType,
        _ => null,
      };
}

/// Initial idle state before an order submission has been triggered.
class CheckoutInitial extends CheckoutState {
  const CheckoutInitial();

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is CheckoutInitial && runtimeType == other.runtimeType;

  @override
  int get hashCode => runtimeType.hashCode;

  @override
  String toString() => 'CheckoutInitial()';
}

/// In-flight state while an order creation request is executing.
class CheckoutLoading extends CheckoutState {
  const CheckoutLoading();

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is CheckoutLoading && runtimeType == other.runtimeType;

  @override
  int get hashCode => runtimeType.hashCode;

  @override
  String toString() => 'CheckoutLoading()';
}

/// Successful state holding the confirmed, server-calculated [OrderModel].
class CheckoutSuccess extends CheckoutState {
  @override
  final OrderModel order;

  const CheckoutSuccess(this.order);

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is CheckoutSuccess &&
          runtimeType == other.runtimeType &&
          order == other.order;

  @override
  int get hashCode => order.hashCode;

  @override
  String toString() =>
      'CheckoutSuccess(orderNumber: ${order.orderNumber}, total: ${order.totalAmount} ${order.currency})';
}

/// Failure state holding a sanitized, user-safe error message and classification.
class CheckoutError extends CheckoutState {
  final String message;

  @override
  final CheckoutErrorType errorType;

  final int? statusCode;

  const CheckoutError(
    this.message, {
    this.errorType = CheckoutErrorType.unknown,
    this.statusCode,
  });

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is CheckoutError &&
          runtimeType == other.runtimeType &&
          message == other.message &&
          errorType == other.errorType &&
          statusCode == other.statusCode;

  @override
  int get hashCode => Object.hash(message, errorType, statusCode);

  @override
  String toString() =>
      'CheckoutError(message: $message, errorType: $errorType, statusCode: $statusCode)';
}
