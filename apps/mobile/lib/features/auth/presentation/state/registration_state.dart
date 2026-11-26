/// Status of the registration flow.
enum RegistrationStatus {
  initial,
  loading,
  otpSent,
  success,
  error,
}

/// Represents the state of the user registration process.
///
/// Security:
/// - Strictly never persists [password] or [otp] in storage.
/// - Does not include sensitive fields in [toString] to avoid log leakage.
/// - Contains no balance, commission, or accounting data.
class RegistrationState {
  final RegistrationStatus status;
  final String phoneNumber;
  final String? referralCode;
  final String? errorMessage;
  final bool isOtpSent;
  final String? password;
  final String? otp;

  const RegistrationState({
    this.status = RegistrationStatus.initial,
    this.phoneNumber = '',
    this.referralCode,
    this.errorMessage,
    this.isOtpSent = false,
    this.password,
    this.otp,
  });

  const RegistrationState.initial()
      : this(
          status: RegistrationStatus.initial,
          phoneNumber: '',
          referralCode: null,
          errorMessage: null,
          isOtpSent: false,
          password: null,
          otp: null,
        );

  const RegistrationState.loading({
    String phoneNumber = '',
    String? referralCode,
    bool isOtpSent = false,
  }) : this(
          status: RegistrationStatus.loading,
          phoneNumber: phoneNumber,
          referralCode: referralCode,
          errorMessage: null,
          isOtpSent: isOtpSent,
          password: null,
          otp: null,
        );

  const RegistrationState.otpSent({
    required String phoneNumber,
    String? referralCode,
  }) : this(
          status: RegistrationStatus.otpSent,
          phoneNumber: phoneNumber,
          referralCode: referralCode,
          errorMessage: null,
          isOtpSent: true,
          password: null,
          otp: null,
        );

  const RegistrationState.success({
    required String phoneNumber,
    String? referralCode,
  }) : this(
          status: RegistrationStatus.success,
          phoneNumber: phoneNumber,
          referralCode: referralCode,
          errorMessage: null,
          isOtpSent: true,
          password: null,
          otp: null,
        );

  const RegistrationState.error({
    required String message,
    String phoneNumber = '',
    String? referralCode,
    bool isOtpSent = false,
  }) : this(
          status: RegistrationStatus.error,
          phoneNumber: phoneNumber,
          referralCode: referralCode,
          errorMessage: message,
          isOtpSent: isOtpSent,
          password: null,
          otp: null,
        );

  bool get isInitial => status == RegistrationStatus.initial;
  bool get isLoading => status == RegistrationStatus.loading;
  bool get isSuccess => status == RegistrationStatus.success;
  bool get isError => status == RegistrationStatus.error;

  RegistrationState copyWith({
    RegistrationStatus? status,
    String? phoneNumber,
    String? referralCode,
    String? errorMessage,
    bool? isOtpSent,
    String? password,
    String? otp,
    bool clearError = false,
    bool clearSecrets = false,
  }) {
    return RegistrationState(
      status: status ?? this.status,
      phoneNumber: phoneNumber ?? this.phoneNumber,
      referralCode: referralCode ?? this.referralCode,
      errorMessage: clearError ? null : (errorMessage ?? this.errorMessage),
      isOtpSent: isOtpSent ?? this.isOtpSent,
      password: clearSecrets ? null : (password ?? this.password),
      otp: clearSecrets ? null : (otp ?? this.otp),
    );
  }

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is RegistrationState &&
          runtimeType == other.runtimeType &&
          status == other.status &&
          phoneNumber == other.phoneNumber &&
          referralCode == other.referralCode &&
          errorMessage == other.errorMessage &&
          isOtpSent == other.isOtpSent &&
          password == other.password &&
          otp == other.otp;

  @override
  int get hashCode =>
      status.hashCode ^
      phoneNumber.hashCode ^
      referralCode.hashCode ^
      errorMessage.hashCode ^
      isOtpSent.hashCode ^
      password.hashCode ^
      otp.hashCode;

  @override
  String toString() =>
      'RegistrationState(status: $status, phoneNumber: $phoneNumber, referralCode: $referralCode, isOtpSent: $isOtpSent, errorMessage: $errorMessage)';
}
