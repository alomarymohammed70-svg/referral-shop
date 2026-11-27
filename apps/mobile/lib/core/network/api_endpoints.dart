class ApiEndpoints {
  ApiEndpoints._();

  /// Default Base URL for local development on the current Windows environment.
  static const String defaultBaseUrl = 'http://192.168.0.101:4000';

  static String _baseUrl = defaultBaseUrl;

  /// Current Base URL used across all network calls.
  static String get baseUrl => _baseUrl;

  /// Allows changing the Base URL dynamically (e.g. for testing or production).
  static void setBaseUrl(String url) {
    final trimmed = url.trim();
    _baseUrl = trimmed.endsWith('/')
        ? trimmed.substring(0, trimmed.length - 1)
        : trimmed;
  }

  /// Resets the Base URL to the default value.
  static void resetBaseUrl() {
    _baseUrl = defaultBaseUrl;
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
    final fullUrl = '$_baseUrl$cleanPath';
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
