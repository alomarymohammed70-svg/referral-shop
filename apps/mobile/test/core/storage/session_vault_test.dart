import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/storage/session_vault.dart';

class FakeSecureStorage implements SecureStorageContract {
  final Map<String, String> _data = {};

  @override
  Future<String?> read({required String key}) async => _data[key];

  @override
  Future<void> write({required String key, required String? value}) async {
    if (value != null) {
      _data[key] = value;
    } else {
      _data.remove(key);
    }
  }

  @override
  Future<void> delete({required String key}) async {
    _data.remove(key);
  }

  @override
  Future<bool> containsKey({required String key}) async => _data.containsKey(key);
}

void main() {
  group('SessionVault Unit Tests', () {
    late FakeSecureStorage fakeStorage;
    late SessionVault vault;

    setUp(() {
      fakeStorage = FakeSecureStorage();
      vault = SessionVault(storage: fakeStorage);
    });

    test('initially has no token', () async {
      expect(await vault.hasToken(), isFalse);
      expect(await vault.getToken(), isNull);
    });

    test('saves and retrieves valid session token', () async {
      const token = 'sample_session_token_12345';
      await vault.saveToken(token);

      expect(await vault.hasToken(), isTrue);
      expect(await vault.getToken(), equals(token));
      expect(
        await fakeStorage.read(key: SessionVault.sessionTokenKey),
        equals(token),
      );
    });

    test('trims whitespace when saving and retrieving token', () async {
      await vault.saveToken('   token_with_spaces   ');

      expect(await vault.getToken(), equals('token_with_spaces'));
    });

    test('throws ArgumentError when saving empty or whitespace token', () async {
      expect(() => vault.saveToken(''), throwsArgumentError);
      expect(() => vault.saveToken('   '), throwsArgumentError);
    });

    test('deletes token successfully', () async {
      await vault.saveToken('token_to_delete');
      expect(await vault.hasToken(), isTrue);

      await vault.deleteToken();
      expect(await vault.hasToken(), isFalse);
      expect(await vault.getToken(), isNull);
    });
  });
}
