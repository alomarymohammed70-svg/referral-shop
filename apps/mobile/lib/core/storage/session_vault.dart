import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// Contract for underlying secure key-value storage.
/// Allows seamless unit testing without requiring native platform channels.
abstract interface class SecureStorageContract {
  Future<String?> read({required String key});
  Future<void> write({required String key, required String? value});
  Future<void> delete({required String key});
  Future<bool> containsKey({required String key});
}

/// Default production implementation wrapping [FlutterSecureStorage].
class FlutterSecureStorageWrapper implements SecureStorageContract {
  final FlutterSecureStorage _storage;

  const FlutterSecureStorageWrapper([FlutterSecureStorage? storage])
      : _storage = storage ?? const FlutterSecureStorage();

  @override
  Future<String?> read({required String key}) => _storage.read(key: key);

  @override
  Future<void> write({required String key, required String? value}) =>
      _storage.write(key: key, value: value);

  @override
  Future<void> delete({required String key}) => _storage.delete(key: key);

  @override
  Future<bool> containsKey({required String key}) =>
      _storage.containsKey(key: key);
}

/// Dedicated contract for session token lifecycle management.
///
/// Strictly stores only the session token.
/// NEVER stores passwords, personal user data, or financial information.
abstract interface class SessionVaultContract {
  /// Persists the active session token in secure storage.
  Future<void> saveToken(String token);

  /// Retrieves the active session token, or `null` if none exists.
  Future<String?> getToken();

  /// Deletes the session token from secure storage (e.g. on logout or 401).
  Future<void> deleteToken();

  /// Checks whether an active session token is present.
  Future<bool> hasToken();
}

/// Implementation of [SessionVaultContract] backed by [SecureStorageContract].
class SessionVault implements SessionVaultContract {
  static const String sessionTokenKey = 'webdev_app_session_token';

  final SecureStorageContract _storage;

  SessionVault({SecureStorageContract? storage})
      : _storage = storage ?? const FlutterSecureStorageWrapper();

  @override
  Future<void> saveToken(String token) async {
    final cleanToken = token.trim();
    if (cleanToken.isEmpty) {
      throw ArgumentError('Session token cannot be empty.');
    }
    await _storage.write(key: sessionTokenKey, value: cleanToken);
  }

  @override
  Future<String?> getToken() async {
    final token = await _storage.read(key: sessionTokenKey);
    if (token == null || token.trim().isEmpty) {
      return null;
    }
    return token.trim();
  }

  @override
  Future<void> deleteToken() async {
    await _storage.delete(key: sessionTokenKey);
  }

  @override
  Future<bool> hasToken() async {
    try {
      final token = await getToken();
      return token != null;
    } catch (_) {
      return false;
    }
  }
}
