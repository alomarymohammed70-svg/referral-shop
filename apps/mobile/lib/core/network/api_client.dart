import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:http/http.dart' as http;

import '../storage/session_vault.dart';
import 'api_endpoints.dart';
import 'api_exceptions.dart';
import 'cookie_helper.dart';

/// Structured wrapper for successful API responses.
class ApiResponse<T> {
  final T data;
  final int statusCode;
  final Map<String, String> headers;

  const ApiResponse({
    required this.data,
    required this.statusCode,
    required this.headers,
  });

  /// Extracts the session cookie value from response headers if present.
  String? get sessionCookie => CookieHelper.extractFromHeaders(headers);
}

/// Generic HTTP client for communicating with the Referral Shop Backend.
///
/// Features:
/// - Base URL management via [ApiEndpoints].
/// - Automatic JSON encoding/decoding.
/// - Injects `Cookie: webdev_app_session=<token>` when a session token is active.
/// - STRICTLY avoids `Authorization: Bearer` to adhere to backend session guard.
/// - Maps HTTP errors and timeouts to descriptive [ApiException]s.
class ApiClient {
  final http.Client _httpClient;
  final SessionVaultContract _sessionVault;
  final Duration _timeout;

  ApiClient({
    http.Client? httpClient,
    SessionVaultContract? sessionVault,
    this._timeout = const Duration(seconds: 15),
  })  : _httpClient = httpClient ?? http.Client(),
        _sessionVault = sessionVault ?? SessionVault();

  /// Executes a GET request against [path].
  Future<ApiResponse<dynamic>> get(
    String path, {
    Map<String, String>? headers,
    Map<String, dynamic>? queryParameters,
  }) async {
    final uri = ApiEndpoints.uri(path, queryParameters);
    final requestHeaders = await _buildHeaders(additionalHeaders: headers);

    return _execute(() => _httpClient.get(uri, headers: requestHeaders));
  }

  /// Executes a POST request against [path] with an optional JSON [body].
  Future<ApiResponse<dynamic>> post(
    String path, {
    dynamic body,
    Map<String, String>? headers,
    Map<String, dynamic>? queryParameters,
  }) async {
    final uri = ApiEndpoints.uri(path, queryParameters);
    final requestHeaders = await _buildHeaders(additionalHeaders: headers);
    final encodedBody = body != null ? jsonEncode(body) : null;

    return _execute(
      () => _httpClient.post(uri, headers: requestHeaders, body: encodedBody),
    );
  }

  /// Builds standard request headers with session cookie when available.
  Future<Map<String, String>> _buildHeaders({
    Map<String, String>? additionalHeaders,
  }) async {
    final headers = <String, String>{
      'Content-Type': 'application/json',
      'Accept': 'application/json',
    };

    final token = await _sessionVault.getToken();
    if (token != null && token.isNotEmpty) {
      headers['Cookie'] = CookieHelper.formatCookieHeader(token);
    }

    if (additionalHeaders != null) {
      headers.addAll(additionalHeaders);
    }

    return headers;
  }

  /// Executes an HTTP request with timeout and standardized error handling.
  Future<ApiResponse<dynamic>> _execute(
    Future<http.Response> Function() requestFn,
  ) async {
    try {
      final response = await requestFn().timeout(_timeout);
      return _handleResponse(response);
    } on TimeoutException {
      throw const RequestTimeoutException();
    } on SocketException catch (e) {
      throw NetworkException(
        'تعذر الاتصال بالخادم. يرجى التحقق من اتصالك بالإنترنت.',
        e,
      );
    } on http.ClientException catch (e) {
      throw NetworkException('فشل في الاتصال بالشبكة.', e);
    } on ApiException {
      rethrow;
    } catch (e) {
      if (e is Exception && e.toString().contains('TimeoutException')) {
        throw const RequestTimeoutException();
      }
      throw NetworkException(
        'حدث خطأ غير متوقع أثناء الاتصال بالخادم.',
        e,
      );
    }
  }

  /// Handles HTTP response status codes and decodes JSON body.
  ApiResponse<dynamic> _handleResponse(http.Response response) {
    dynamic decodedBody;
    if (response.bodyBytes.isNotEmpty) {
      try {
        final decodedString = utf8.decode(response.bodyBytes);
        decodedBody = jsonDecode(decodedString);
      } catch (_) {
        decodedBody = response.body;
      }
    }

    final statusCode = response.statusCode;

    if (statusCode >= 200 && statusCode < 300) {
      return ApiResponse(
        data: decodedBody,
        statusCode: statusCode,
        headers: response.headers,
      );
    }

    // Extract human-readable error message if available in response
    String? errorMessage;
    if (decodedBody is Map<String, dynamic>) {
      final message = decodedBody['message'];
      if (message is List) {
        errorMessage = message.join('، ');
      } else if (message != null) {
        errorMessage = message.toString();
      }
    }

    if (statusCode == 401) {
      throw UnauthorizedException(
        errorMessage ?? 'انتهت الجلسة أو يلزم تسجيل الدخول للمتابعة.',
        decodedBody,
      );
    }

    if (statusCode == 403) {
      throw ForbiddenException(
        errorMessage ?? 'ليس لديك صلاحية للوصول إلى هذا المورد.',
        decodedBody,
      );
    }

    if (statusCode == 400 || statusCode == 422) {
      throw ValidationException(
        errorMessage ?? 'البيانات المدخلة غير صحيحة.',
        statusCode: statusCode,
        details: decodedBody,
      );
    }

    if (statusCode >= 500) {
      throw ServerException(
        errorMessage ?? 'حدث خطأ في الخادم. يرجى المحاولة لاحقًا.',
        statusCode,
        decodedBody,
      );
    }

    throw ValidationException(
      errorMessage ?? 'فشل الطلب مع رمز الحالة ($statusCode).',
      statusCode: statusCode,
      details: decodedBody,
    );
  }
}
