/// Request payload for requesting a registration OTP.
///
/// Strictly matches the backend `RequestOtpDto` contract:
/// - [phoneNumber]: E.164 phone string (e.g. `+967700000001`).
class RequestOtpRequest {
  final String phoneNumber;

  const RequestOtpRequest({
    required this.phoneNumber,
  });

  /// Serializes the request to JSON for `POST /api/auth/otp/request`.
  Map<String, dynamic> toJson() {
    return {
      'phoneNumber': phoneNumber,
    };
  }

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is RequestOtpRequest &&
          runtimeType == other.runtimeType &&
          phoneNumber == other.phoneNumber;

  @override
  int get hashCode => phoneNumber.hashCode;
}
