/// Response payload returned by the OTP request endpoint.
///
/// Strictly matches backend response schema:
/// ```json
/// {
///   "accepted": true
/// }
/// ```
class RequestOtpResponse {
  final bool accepted;

  const RequestOtpResponse({
    required this.accepted,
  });

  /// Factory parser that strictly validates the schema.
  /// Throws [FormatException] if `accepted` is missing or not a boolean.
  factory RequestOtpResponse.fromJson(Map<String, dynamic> json) {
    final accepted = json['accepted'];
    if (accepted is! bool) {
      throw const FormatException(
        'حقل accepted مفقود أو ذو نوع غير صالح (يجب أن يكون bool).',
      );
    }
    return RequestOtpResponse(accepted: accepted);
  }

  Map<String, dynamic> toJson() {
    return {
      'accepted': accepted,
    };
  }

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is RequestOtpResponse &&
          runtimeType == other.runtimeType &&
          accepted == other.accepted;

  @override
  int get hashCode => accepted.hashCode;
}
