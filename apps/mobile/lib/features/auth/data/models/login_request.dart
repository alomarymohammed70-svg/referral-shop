/// Request payload for authentication login.
///
/// Strictly matches the backend LoginDto contract (`phoneNumber`, `password`).
/// NEVER contains OTP, session tokens, or extraneous fields.
class LoginRequest {
  final String phoneNumber;
  final String password;

  const LoginRequest({
    required this.phoneNumber,
    required this.password,
  });

  Map<String, dynamic> toJson() {
    return {
      'phoneNumber': phoneNumber,
      'password': password,
    };
  }
}
