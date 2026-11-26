import 'dart:math';

/// Generates RFC 4122 v4 UUID idempotency keys using cryptographically secure random bytes.
///
/// Ensures compliance with the Backend constraint:
/// - Non-empty string
/// - Max length <= 128 characters (v4 UUID produces exactly 36 characters)
class IdempotencyKeyGenerator {
  static final Random _secureRandom = Random.secure();

  /// Generates a standard RFC 4122 Version 4 UUID string.
  static String generate() {
    final bytes = List<int>.generate(16, (_) => _secureRandom.nextInt(256));

    // Set Version 4 bits (0100xxxx)
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    // Set Variant bits (10xxxxxx)
    bytes[8] = (bytes[8] & 0x3f) | 0x80;

    final hex = bytes.map((b) => b.toRadixString(16).padLeft(2, '0')).join();

    return '${hex.substring(0, 8)}-'
        '${hex.substring(8, 12)}-'
        '${hex.substring(12, 16)}-'
        '${hex.substring(16, 20)}-'
        '${hex.substring(20)}';
  }
}
