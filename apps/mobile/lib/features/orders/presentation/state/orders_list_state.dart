import '../../data/models/order_model.dart';

/// Distinct categorization of order listing errors for UI rendering.
enum OrdersListErrorType {
  /// 401 Unauthorized / missing or expired session.
  unauthorized,

  /// 404 Not Found.
  notFound,

  /// 400 Bad Request / validation failure.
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

/// Base sealed class representing the immutable state of the Orders List.
sealed class OrdersListState {
  const OrdersListState();

  /// Whether the orders list is in its initial uninitialized state.
  bool get isInitial => this is OrdersListInitial;

  /// Whether orders are actively being fetched from the repository.
  bool get isLoading => this is OrdersListLoading;

  /// Whether orders have been successfully loaded and contains at least one order.
  bool get isLoaded => this is OrdersListLoaded;

  /// Whether the orders list has been fetched and contains zero orders.
  bool get isEmpty => this is OrdersListEmpty;

  /// Whether the last fetch attempt resulted in an error.
  bool get isError => this is OrdersListError;

  /// The list of loaded orders, or empty list if none loaded.
  List<OrderModel> get orders => switch (this) {
        OrdersListLoaded(:final orders) => orders,
        OrdersListLoading(:final previousOrders) => previousOrders ?? const [],
        OrdersListEmpty() => const [],
        _ => const [],
      };

  /// Human-readable error message, available only on [OrdersListError].
  String? get errorMessage => switch (this) {
        OrdersListError(:final message) => message,
        _ => null,
      };

  /// Specific error classification, available only on [OrdersListError].
  OrdersListErrorType? get errorType => switch (this) {
        OrdersListError(:final errorType) => errorType,
        _ => null,
      };
}

/// Initial state before any order history fetch has started.
class OrdersListInitial extends OrdersListState {
  const OrdersListInitial();

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is OrdersListInitial && runtimeType == other.runtimeType;

  @override
  int get hashCode => runtimeType.hashCode;

  @override
  String toString() => 'OrdersListInitial()';
}

/// In-flight state while orders are being fetched from the backend.
///
/// Preserves [previousOrders] if available so the UI can display existing
/// data (e.g. during pull-to-refresh) without jarring white screens.
class OrdersListLoading extends OrdersListState {
  final List<OrderModel>? previousOrders;

  const OrdersListLoading({this.previousOrders});

  /// Whether this loading state is refreshing an already loaded list.
  bool get isRefreshing => previousOrders != null;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is OrdersListLoading &&
          runtimeType == other.runtimeType &&
          _listEquals(previousOrders, other.previousOrders);

  @override
  int get hashCode => previousOrders != null
      ? Object.hashAll(previousOrders!)
      : runtimeType.hashCode;

  static bool _listEquals(List<OrderModel>? a, List<OrderModel>? b) {
    if (identical(a, b)) return true;
    if (a == null || b == null) return false;
    if (a.length != b.length) return false;
    for (var i = 0; i < a.length; i++) {
      if (a[i] != b[i]) return false;
    }
    return true;
  }

  @override
  String toString() => 'OrdersListLoading(isRefreshing: $isRefreshing)';
}

/// Successful state holding the list of orders.
class OrdersListLoaded extends OrdersListState {
  @override
  final List<OrderModel> orders;

  const OrdersListLoaded(this.orders);

  /// Number of orders in this list.
  int get count => orders.length;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is OrdersListLoaded &&
          runtimeType == other.runtimeType &&
          _listEquals(orders, other.orders);

  @override
  int get hashCode => Object.hashAll(orders);

  static bool _listEquals(List<OrderModel> a, List<OrderModel> b) {
    if (identical(a, b)) return true;
    if (a.length != b.length) return false;
    for (var i = 0; i < a.length; i++) {
      if (a[i] != b[i]) return false;
    }
    return true;
  }

  @override
  String toString() => 'OrdersListLoaded(count: ${orders.length})';
}

/// Successful empty state when the user has not placed any orders yet.
class OrdersListEmpty extends OrdersListState {
  const OrdersListEmpty();

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is OrdersListEmpty && runtimeType == other.runtimeType;

  @override
  int get hashCode => runtimeType.hashCode;

  @override
  String toString() => 'OrdersListEmpty()';
}

/// Error state when the orders list fetch fails.
class OrdersListError extends OrdersListState {
  final String message;
  @override
  final OrdersListErrorType errorType;
  final List<OrderModel>? previousOrders;

  const OrdersListError(
    this.message, {
    this.errorType = OrdersListErrorType.unknown,
    this.previousOrders,
  });

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is OrdersListError &&
          runtimeType == other.runtimeType &&
          message == other.message &&
          errorType == other.errorType;

  @override
  int get hashCode => Object.hash(message, errorType);

  @override
  String toString() => 'OrdersListError(message: $message, errorType: $errorType)';
}
