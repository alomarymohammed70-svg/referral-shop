/// Request payload for user registration.
///
/// Strictly matches the backend `RegisterDto` contract:
/// - [phoneNumber]: required E.164 phone string
/// - [password]: required password (min 12 characters backend rule)
/// - [otp]: required 6-digit OTP string
/// - [referralCode]: optional referral code
///
/// NEVER stores any session token or security-sensitive runtime data.
class RegisterRequest {
  final String phoneNumber;
  final String password;
  final String otp;
  final String? referralCode;

  const RegisterRequest({
    required this.phoneNumber,
    required this.password,
    required this.otp,
    this.referralCode,
  });

  /// Serializes the request to JSON for the `POST /api/auth/register` endpoint.
  ///
  /// Omits [referralCode] if it is null or empty to avoid sending undefined values.
  Map<String, dynamic> toJson() {
    final map = <String, dynamic>{
      'phoneNumber': phoneNumber,
      'password': password,
      'otp': otp,
    };
    if (referralCode != null && referralCode!.trim().isNotEmpty) {
      map['referralCode'] = referralCode!.trim();
    }
    return map;
  }

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is RegisterRequest &&
          runtimeType == other.runtimeType &&
          phoneNumber == other.phoneNumber &&
          password == other.password &&
          otp == other.otp &&
          referralCode == other.referralCode;

  @override
  int get hashCode =>
      phoneNumber.hashCode ^
      password.hashCode ^
      otp.hashCode ^
      referralCode.hashCode;
}
