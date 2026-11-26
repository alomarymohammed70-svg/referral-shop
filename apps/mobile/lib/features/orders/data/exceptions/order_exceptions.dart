/// Base exception for all order and checkout related errors.
sealed class OrderException implements Exception {
  final String message;
  final int? statusCode;
  final dynamic details;

  const OrderException(this.message, {this.statusCode, this.details});

  @override
  String toString() => message;
}

/// 400 Bad Request:
/// - Missing or invalid Idempotency-Key.
/// - Empty items array or invalid item quantity.
/// - Product not available or missing price in YER.
class OrderValidationException extends OrderException {
  const OrderValidationException(
    super.message, {
    super.statusCode = 400,
    super.details,
  });
}

/// 401 Unauthorized:
/// - Session cookie missing, expired, or invalid.
class OrderUnauthorizedException extends OrderException {
  const OrderUnauthorizedException([
    super.message = 'انتهت الجلسة أو يلزم تسجيل الدخول لإتمام الطلب.',
    dynamic details,
  ]) : super(statusCode: 401, details: details);
}

/// 404 Not Found:
/// - Order with the specified ID was not found or does not belong to the user.
/// - Product not found in database.
class OrderNotFoundException extends OrderException {
  const OrderNotFoundException([
    super.message = 'الطلب أو أحد المنتجات المحددة غير موجود.',
    dynamic details,
  ]) : super(statusCode: 404, details: details);
}

/// 409 Conflict:
/// - Idempotency key reused with a different request payload / items.
class OrderConflictException extends OrderException {
  const OrderConflictException([
    super.message = 'تعارض في مفتاح الطلب: تم استخدام المفتاح مسبقاً لطلب مختلف.',
    dynamic details,
  ]) : super(statusCode: 409, details: details);
}

/// Network failure, timeout, or unreachable server.
class OrderNetworkException extends OrderException {
  const OrderNetworkException([
    super.message = 'تعذر الاتصال بالخادم لإتمام الطلب. يرجى التحقق من اتصالك بالإنترنت والمحاولة مجددًا.',
    dynamic details,
  ]) : super(statusCode: 0, details: details);
}

/// 500+ Internal Server Error.
class OrderServerException extends OrderException {
  const OrderServerException([
    super.message = 'حدث خطأ في خادم الطلبات. يرجى المحاولة لاحقاً.',
    int? statusCode = 500,
    dynamic details,
  ]) : super(statusCode: statusCode, details: details);
}
