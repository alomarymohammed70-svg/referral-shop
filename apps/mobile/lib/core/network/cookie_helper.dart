class CookieHelper {
  CookieHelper._();

  /// Default session cookie name used by the backend.
  static const String sessionCookieName = 'webdev_app_session';

  /// Extracts the raw value of [cookieName] from a `Set-Cookie` header string.
  ///
  /// Strips directives such as `Path`, `HttpOnly`, `SameSite`, `Max-Age`, `Expires`.
  /// Strips surrounding quotes if present.
  /// Returns `null` if the cookie is not present or has an empty value.
  static String? extractCookieValue(
    String? setCookieHeader, {
    String cookieName = sessionCookieName,
  }) {
    if (setCookieHeader == null || setCookieHeader.trim().isEmpty) {
      return null;
    }

    // A single Set-Cookie header string may contain multiple cookies joined by commas,
    // and within each cookie directives are separated by semicolons.
    //
    // Matches: `cookieName=<captured_value>` bounded by start-of-string or [;,] and terminated by [;,] or end-of-string.
    final pattern = RegExp(
      r'(?:^|[;,]\s*)' + RegExp.escape(cookieName) + r'=([^;,]+)',
      caseSensitive: false,
    );

    final match = pattern.firstMatch(setCookieHeader);
    if (match == null) {
      return null;
    }

    var value = match.group(1)?.trim();
    if (value == null || value.isEmpty) {
      return null;
    }

    // Strip wrapping quotes if present: "token" -> token
    if (value.startsWith('"') && value.endsWith('"') && value.length >= 2) {
      value = value.substring(1, value.length - 1).trim();
    }

    return value.isEmpty ? null : value;
  }

  /// Extracts the session cookie value from a Map of HTTP response headers.
  /// Handles case-insensitive lookup (e.g. `set-cookie` or `Set-Cookie`).
  static String? extractFromHeaders(
    Map<String, String>? headers, {
    String cookieName = sessionCookieName,
  }) {
    if (headers == null || headers.isEmpty) return null;

    for (final entry in headers.entries) {
      if (entry.key.toLowerCase() == 'set-cookie') {
        final extracted = extractCookieValue(entry.value, cookieName: cookieName);
        if (extracted != null) {
          return extracted;
        }
      }
    }
    return null;
  }

  /// Formats the `Cookie` header string for outgoing authenticated requests.
  static String formatCookieHeader(
    String token, {
    String cookieName = sessionCookieName,
  }) {
    return '$cookieName=$token';
  }
}
