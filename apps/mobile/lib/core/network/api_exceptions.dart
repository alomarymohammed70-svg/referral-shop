/// Base exception for all API and network related failures.
sealed class ApiException implements Exception {
  final String message;
  final int? statusCode;
  final dynamic details;

  const ApiException(this.message, {this.statusCode, this.details});

  @override
  String toString() => message;
}

/// 401 Unauthorized: Session missing, expired, or invalid credentials.
class UnauthorizedException extends ApiException {
  const UnauthorizedException([
    super.message = 'انتهت الجلسة أو يلزم تسجيل الدخول للمتابعة.',
    dynamic details,
  ]) : super(statusCode: 401, details: details);
}

/// 403 Forbidden: Authenticated user lacks permission.
class ForbiddenException extends ApiException {
  const ForbiddenException([
    super.message = 'ليس لديك صلاحية للوصول إلى هذا المورد.',
    dynamic details,
  ]) : super(statusCode: 403, details: details);
}

/// 400 Bad Request or 422 Unprocessable Entity: Input validation failures.
class ValidationException extends ApiException {
  const ValidationException(
    super.message, {
    super.statusCode = 400,
    super.details,
  });
}

/// Network failure: Socket errors, DNS resolution, device offline.
class NetworkException extends ApiException {
  const NetworkException([
    super.message = 'تعذر الاتصال بالخادم. يرجى التحقق من اتصالك بالإنترنت.',
    dynamic details,
  ]) : super(details: details);
}

/// Request timeout: Server took longer than client timeout to respond.
class RequestTimeoutException extends ApiException {
  const RequestTimeoutException([
    super.message = 'استغرق الطلب وقتًا أطول من المتوقع. يرجى المحاولة لاحقًا.',
    dynamic details,
  ]) : super(statusCode: 408, details: details);
}

/// 500+ Internal Server Error: Backend crash or unexpected server exception.
class ServerException extends ApiException {
  const ServerException([
    super.message = 'حدث خطأ في الخادم. يرجى المحاولة لاحقًا.',
    int? statusCode = 500,
    dynamic details,
  ]) : super(statusCode: statusCode, details: details);
}
