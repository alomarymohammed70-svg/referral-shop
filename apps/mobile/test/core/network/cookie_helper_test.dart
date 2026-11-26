import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/network/cookie_helper.dart';

void main() {
  group('CookieHelper Unit Tests', () {
    test('extracts single session cookie with all standard directives', () {
      const header =
          'webdev_app_session=s%3Axyz_token.signature; Path=/; HttpOnly; SameSite=Lax';

      final result = CookieHelper.extractCookieValue(header);
      expect(result, equals('s%3Axyz_token.signature'));
    });

    test('extracts session cookie with Max-Age and Expires directives', () {
      const header =
          'webdev_app_session=token12345; Max-Age=2592000; Path=/; Expires=Wed, 21 Oct 2026 07:28:00 GMT; HttpOnly; Secure';

      final result = CookieHelper.extractCookieValue(header);
      expect(result, equals('token12345'));
    });

    test('extracts session cookie when multiple cookies are comma-joined', () {
      const header =
          'csrftoken=csrf_abc123; Path=/, webdev_app_session=actual_session_token; Path=/; HttpOnly';

      final result = CookieHelper.extractCookieValue(header);
      expect(result, equals('actual_session_token'));
    });

    test('extracts session cookie when it is the first of multiple cookies', () {
      const header =
          'webdev_app_session=token_at_start; Path=/; HttpOnly, tracking_id=track_999; Path=/';

      final result = CookieHelper.extractCookieValue(header);
      expect(result, equals('token_at_start'));
    });

    test('strips surrounding quotes from cookie value', () {
      const header = 'webdev_app_session="quoted_token_val"; Path=/';

      final result = CookieHelper.extractCookieValue(header);
      expect(result, equals('quoted_token_val'));
    });

    test('handles case-insensitive cookie name match', () {
      const header = 'WEBDEV_APP_SESSION=caps_token_123; Path=/';

      final result = CookieHelper.extractCookieValue(header);
      expect(result, equals('caps_token_123'));
    });

    test('returns null when cookie header is null or empty', () {
      expect(CookieHelper.extractCookieValue(null), isNull);
      expect(CookieHelper.extractCookieValue(''), isNull);
      expect(CookieHelper.extractCookieValue('   '), isNull);
    });

    test('returns null when target cookie is not present in header', () {
      const header = 'other_session=abc; Path=/; HttpOnly';
      expect(CookieHelper.extractCookieValue(header), isNull);
    });

    test('returns null when target cookie value is empty', () {
      const header = 'webdev_app_session=; Path=/; HttpOnly';
      expect(CookieHelper.extractCookieValue(header), isNull);
    });

    test('extractFromHeaders finds cookie regardless of header key casing', () {
      final headersLower = {
        'content-type': 'application/json',
        'set-cookie': 'webdev_app_session=token_lower; Path=/',
      };
      expect(
        CookieHelper.extractFromHeaders(headersLower),
        equals('token_lower'),
      );

      final headersMixed = {
        'Set-Cookie': 'webdev_app_session=token_mixed; Path=/',
      };
      expect(
        CookieHelper.extractFromHeaders(headersMixed),
        equals('token_mixed'),
      );
    });

    test('formatCookieHeader formats standard Cookie header value', () {
      expect(
        CookieHelper.formatCookieHeader('my_test_token'),
        equals('webdev_app_session=my_test_token'),
      );
    });
  });
}
