import '../../../../core/network/api_client.dart';
import '../../../../core/network/api_endpoints.dart';
import '../../../../core/network/api_exceptions.dart';
import '../../../../core/storage/session_vault.dart';
import '../models/login_request.dart';
import '../models/register_request.dart';
import '../models/request_otp_request.dart';
import '../models/request_otp_response.dart';
import '../models/user_model.dart';

/// Contract for remote authentication data source.
abstract interface class AuthRemoteDataSourceContract {
  Future<UserModel> login(LoginRequest request);
  Future<UserModel> getCurrentUser();
  Future<void> logout();
  Future<bool> hasSession();
  Future<bool> requestRegistrationOtp(String phoneNumber);
  Future<UserModel> register(RegisterRequest request);
}

/// Remote data source responsible for network authentication against backend APIs.
class AuthRemoteDataSource implements AuthRemoteDataSourceContract {
  final ApiClient _apiClient;
  final SessionVaultContract _sessionVault;

  AuthRemoteDataSource({
    ApiClient? apiClient,
    SessionVaultContract? sessionVault,
  })  : _apiClient = apiClient ?? ApiClient(),
        _sessionVault = sessionVault ?? SessionVault();

  @override
  Future<UserModel> login(LoginRequest request) async {
    final response = await _apiClient.post(
      ApiEndpoints.authLogin,
      body: request.toJson(),
    );

    // Extract session cookie from Set-Cookie header
    final sessionToken = response.sessionCookie;
    if (sessionToken == null || sessionToken.isEmpty) {
      throw const UnauthorizedException(
        'لم يتم استلام كوكي الجلسة من الخادم.',
      );
    }

    // Persist only the session token in secure storage (never store password or full response)
    await _sessionVault.saveToken(sessionToken);

    final data = response.data;
    if (data is! Map<String, dynamic> || data['user'] is! Map<String, dynamic>) {
      throw const ValidationException('استجابة غير صالحة من الخادم.');
    }

    return UserModel.fromJson(data['user'] as Map<String, dynamic>);
  }

  @override
  Future<UserModel> getCurrentUser() async {
    final response = await _apiClient.get(ApiEndpoints.authMe);

    final data = response.data;
    if (data is! Map<String, dynamic> || data['user'] is! Map<String, dynamic>) {
      throw const ValidationException('استجابة غير صالحة من الخادم.');
    }

    return UserModel.fromJson(data['user'] as Map<String, dynamic>);
  }

  @override
  Future<void> logout() async {
    try {
      await _apiClient.post(ApiEndpoints.authLogout);
    } catch (_) {
      // Proceed to clear local session even if remote network call fails
    } finally {
      // Always guarantee session token is cleared locally so user is never trapped in a broken session
      await _sessionVault.deleteToken();
    }
  }

  @override
  Future<bool> hasSession() => _sessionVault.hasToken();

  @override
  Future<bool> requestRegistrationOtp(String phoneNumber) async {
    final requestDto = RequestOtpRequest(phoneNumber: phoneNumber);
    final response = await _apiClient.post(
      ApiEndpoints.authOtpRequest,
      body: requestDto.toJson(),
    );

    final data = response.data;
    if (data is! Map<String, dynamic>) {
      throw const ValidationException('استجابة غير صالحة من الخادم.');
    }

    try {
      final otpResponse = RequestOtpResponse.fromJson(data);
      return otpResponse.accepted;
    } on FormatException {
      throw const ValidationException('استجابة غير صالحة من الخادم.');
    }
  }

  @override
  Future<UserModel> register(RegisterRequest request) async {
    final response = await _apiClient.post(
      ApiEndpoints.authRegister,
      body: request.toJson(),
    );

    // Extract session cookie from Set-Cookie header using the same mechanism as login
    final sessionToken = response.sessionCookie;
    if (sessionToken == null || sessionToken.isEmpty) {
      throw const UnauthorizedException(
        'لم يتم استلام كوكي الجلسة من الخادم.',
      );
    }

    // Persist only the session token in secure storage (never store password, OTP, or full response)
    await _sessionVault.saveToken(sessionToken);

    final data = response.data;
    if (data is! Map<String, dynamic> || data['user'] is! Map<String, dynamic>) {
      throw const ValidationException('استجابة غير صالحة من الخادم.');
    }

    return UserModel.fromJson(data['user'] as Map<String, dynamic>);
  }
}
