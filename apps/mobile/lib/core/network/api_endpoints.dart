import 'package:flutter/foundation.dart';

class ApiEndpoints {
  ApiEndpoints._();

  static const String _envBaseUrl = String.fromEnvironment('API_BASE_URL');
  static const String _devDefaultBaseUrl = 'http://10.0.2.2:4000';

  /// Default Base URL resolved from `API_BASE_URL` dart-define.
  /// In release mode (`kReleaseMode`), requires a public HTTPS URL.
  static String get defaultBaseUrl => resolveDefaultBaseUrl();

  static String resolveDefaultBaseUrl({
    String? configuredUrl,
    bool releaseMode = kReleaseMode,
  }) {
    final raw = (configuredUrl ?? _envBaseUrl).trim();
    if (releaseMode) {
      if (raw.isEmpty) {
        throw StateError(
          'API_BASE_URL must be configured via --dart-define=API_BASE_URL=https://... in release builds.',
        );
      }
      final uri = Uri.tryParse(raw);
      final host = uri?.host.toLowerCase() ?? '';
      if (uri == null ||
          uri.scheme != 'https' ||
          host.isEmpty ||
          host == 'localhost' ||
          host == '127.0.0.1' ||
          host == '10.0.2.2' ||
          host.startsWith('192.168.') ||
          host.startsWith('10.')) {
        throw StateError(
          'Release API_BASE_URL must be a public HTTPS URL (got "$raw").',
        );
      }
      return raw.endsWith('/') ? raw.substring(0, raw.length - 1) : raw;
    }

    final devUrl = raw.isNotEmpty ? raw : _devDefaultBaseUrl;
    return devUrl.endsWith('/') ? devUrl.substring(0, devUrl.length - 1) : devUrl;
  }

  static String? _overrideBaseUrl;

  /// Current Base URL used across all network calls.
  static String get baseUrl => _overrideBaseUrl ?? defaultBaseUrl;

  /// Allows changing the Base URL dynamically (e.g. for testing).
  static void setBaseUrl(String url) {
    final trimmed = url.trim();
    _overrideBaseUrl = trimmed.endsWith('/')
        ? trimmed.substring(0, trimmed.length - 1)
        : trimmed;
  }

  /// Resets the Base URL to the default value.
  static void resetBaseUrl() {
    _overrideBaseUrl = null;
  }

  // Auth endpoints (relative paths)
  static const String authLogin = '/api/auth/login';
  static const String authLogout = '/api/auth/logout';
  static const String authMe = '/api/auth/me';
  static const String authRegister = '/api/auth/register';
  static const String authOtpRequest = '/api/auth/otp/request';

  // Products endpoints (relative paths)
  static const String products = '/api/products';
  static String productById(String id) => '/api/products/$id';

  // Orders endpoints (relative paths)
  static const String orders = '/api/orders';
  static String orderById(String id) => '/api/orders/$id';

  // Wallet & Commissions endpoints (relative paths)
  static const String wallet = '/api/wallet';
  static const String walletTransactions = '/api/wallet/transactions';
  static const String walletReconcile = '/api/wallet/reconcile';
  static const String commissions = '/api/commissions';

  // Withdrawals endpoints (relative paths)
  static const String withdrawals = '/api/withdrawals';
  static String withdrawalById(String id) => '/api/withdrawals/$id';

  // Notifications endpoints (relative paths)
  static const String notifications = '/api/notifications';
  static const String notificationsUnreadCount =
      '/api/notifications/unread-count';
  static String notificationRead(String id) => '/api/notifications/$id/read';
  static const String notificationsReadAll = '/api/notifications/read-all';

  // Referrals endpoints (relative paths)
  static const String referralsDownline = '/api/referrals/downline';

  /// Resolves a relative path to a full [Uri] based on [baseUrl].
  static Uri uri(String path, [Map<String, dynamic>? queryParameters]) {
    final cleanPath = path.startsWith('/') ? path : '/$path';
    final fullUrl = '$baseUrl$cleanPath';
    final parsedUri = Uri.parse(fullUrl);

    if (queryParameters != null && queryParameters.isNotEmpty) {
      return parsedUri.replace(
        queryParameters: {
          ...parsedUri.queryParameters,
          ...queryParameters.map((k, v) => MapEntry(k, v.toString())),
        },
      );
    }
    return parsedUri;
  }
}
