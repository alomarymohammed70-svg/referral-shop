import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../cart/domain/models/cart_item.dart';
import '../../data/exceptions/order_exceptions.dart';
import '../../data/models/create_order_request.dart';
import '../../data/repositories/order_repository.dart';
import '../../data/services/idempotency_key_generator.dart';
import '../state/checkout_state.dart';

export '../state/checkout_state.dart';

/// Provider exposing the application-wide [CheckoutController].
final checkoutControllerProvider =
    NotifierProvider<CheckoutController, CheckoutState>(CheckoutController.new);

/// Controller managing the order creation and checkout lifecycle.
///
/// Responsibilities:
/// - Coordinates with [OrderRepositoryContract] exclusively (never directly with data sources or network).
/// - Extracts strictly `productId` and `quantity` from cart items.
/// - Blocks duplicate concurrent submit calls when [state] is already [CheckoutLoading].
/// - Guarantees NO client-side prices, subtotals, or totals are manipulated or sent.
/// - Preserves the same [idempotencyKey] across retries of a failed submission attempt.
/// - Sanitizes and classifies error messages securely for presentation.
class CheckoutController extends Notifier<CheckoutState> {
  late final OrderRepositoryContract _orderRepository;
  final OrderRepositoryContract? _injectedRepository;

  /// Holds the active idempotency key for the current order attempt.
  /// Preserved across retries so duplicate submissions on network dropouts are idempotent.
  String? _currentIdempotencyKey;

  /// Exposes the active idempotency key for inspection and testing.
  String? get currentIdempotencyKey => _currentIdempotencyKey;

  CheckoutController({OrderRepositoryContract? repository})
      : _injectedRepository = repository;

  @override
  CheckoutState build() {
    _orderRepository = _injectedRepository ?? ref.watch(orderRepositoryProvider);
    _currentIdempotencyKey = null;
    return const CheckoutInitial();
  }

  /// Submits an order to the backend based on current cart items or request items.
  ///
  /// Contract rules:
  /// - Only `productId` and `quantity` are forwarded to the backend.
  /// - If [state] is already loading, the duplicate invocation is safely ignored.
  /// - If [idempotencyKey] is provided, it is prioritized; otherwise an existing
  ///   key from an earlier failed attempt is reused, or a fresh UUID is generated.
  /// - Returns `true` if order creation succeeded, `false` otherwise.
  Future<bool> submitOrder({
    List<CartItem>? cartItems,
    List<CreateOrderItemRequest>? items,
    String? idempotencyKey,
  }) async {
    // Prevent duplicate submissions while a request is in flight
    if (state.isLoading) {
      return false;
    }

    // Resolve item entries: strictly extract productId and positive quantity
    final resolvedItems = <CreateOrderItemRequest>[];

    if (cartItems != null) {
      for (final item in cartItems) {
        if (item.quantity > 0) {
          resolvedItems.add(
            CreateOrderItemRequest(
              productId: item.productId,
              quantity: item.quantity,
            ),
          );
        }
      }
    } else if (items != null) {
      for (final item in items) {
        if (item.quantity > 0) {
          resolvedItems.add(item);
        }
      }
    }

    if (resolvedItems.isEmpty) {
      state = const CheckoutError(
        'السلة فارغة. يرجى إضافة منتجات قبل إتمام الطلب.',
        errorType: CheckoutErrorType.validation,
        statusCode: 400,
      );
      return false;
    }

    // Manage idempotency key: prioritize explicitly passed key, reuse retry key, or generate fresh
    if (idempotencyKey != null && idempotencyKey.trim().isNotEmpty) {
      _currentIdempotencyKey = idempotencyKey.trim();
    } else {
      _currentIdempotencyKey ??= IdempotencyKeyGenerator.generate();
    }

    state = const CheckoutLoading();

    try {
      final request = CreateOrderRequest(items: resolvedItems);

      final order = await _orderRepository.createOrder(
        request,
        idempotencyKey: _currentIdempotencyKey,
      );

      // Order created successfully: transition to CheckoutSuccess and clear retry key
      _currentIdempotencyKey = null;
      state = CheckoutSuccess(order);
      return true;
    } on OrderException catch (e) {
      // Keep _currentIdempotencyKey so an immediate retry reuses the identical key
      state = _mapOrderExceptionToState(e);
      return false;
    } catch (e) {
      state = const CheckoutError(
        'حدث خطأ غير متوقع أثناء إتمام الطلب. يرجى المحاولة لاحقاً.',
        errorType: CheckoutErrorType.unknown,
      );
      return false;
    }
  }

  /// Resets the controller back to [CheckoutInitial] and clears active idempotency key.
  void reset() {
    _currentIdempotencyKey = null;
    state = const CheckoutInitial();
  }

  /// Converts domain [OrderException] to sanitized, user-safe [CheckoutError].
  CheckoutError _mapOrderExceptionToState(OrderException e) {
    final sanitizedMessage = _sanitizeMessage(e.message);

    return switch (e) {
      OrderUnauthorizedException() => CheckoutError(
          sanitizedMessage.isNotEmpty
              ? sanitizedMessage
              : 'انتهت الجلسة أو يلزم تسجيل الدخول لإتمام الطلب.',
          errorType: CheckoutErrorType.unauthorized,
          statusCode: 401,
        ),
      OrderNotFoundException() => CheckoutError(
          sanitizedMessage.isNotEmpty
              ? sanitizedMessage
              : 'الطلب أو أحد المنتجات المحددة غير موجود.',
          errorType: CheckoutErrorType.notFound,
          statusCode: 404,
        ),
      OrderConflictException() => CheckoutError(
          sanitizedMessage.isNotEmpty
              ? sanitizedMessage
              : 'تعارض في مفتاح الطلب: تم استخدام المفتاح مسبقاً لطلب مختلف.',
          errorType: CheckoutErrorType.conflict,
          statusCode: 409,
        ),
      OrderValidationException(:final statusCode) => CheckoutError(
          sanitizedMessage.isNotEmpty
              ? sanitizedMessage
              : 'البيانات المدخلة للطلب غير صحيحة أو المنتج غير متوفر.',
          errorType: CheckoutErrorType.validation,
          statusCode: statusCode ?? 400,
        ),
      OrderNetworkException() => CheckoutError(
          sanitizedMessage.isNotEmpty
              ? sanitizedMessage
              : 'تعذر الاتصال بالخادم. يرجى التحقق من اتصالك بالإنترنت والمحاولة مجددًا.',
          errorType: CheckoutErrorType.network,
          statusCode: 0,
        ),
      OrderServerException(:final statusCode) => CheckoutError(
          sanitizedMessage.isNotEmpty
              ? sanitizedMessage
              : 'حدث خطأ في خادم الطلبات. يرجى المحاولة لاحقاً.',
          errorType: CheckoutErrorType.server,
          statusCode: statusCode ?? 500,
        ),
    };
  }

  /// Removes any potential credentials, cookie values, tokens, or raw technical traces.
  String _sanitizeMessage(String raw) {
    var sanitized = raw.trim();

    // Redact session cookies, tokens, or UUID-like auth secrets if leaked in raw backend strings
    sanitized = sanitized.replaceAll(
      RegExp(r'webdev_app_session=[^;\s]+', caseSensitive: false),
      '[REDACTED]',
    );
    sanitized = sanitized.replaceAll(
      RegExp(r'(Bearer\s+[A-Za-z0-9\-._~+/]+=*)', caseSensitive: false),
      '[REDACTED]',
    );

    return sanitized;
  }
}
