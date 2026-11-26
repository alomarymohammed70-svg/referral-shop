import '../models/login_request.dart';
import '../models/register_request.dart';
import '../models/user_model.dart';
import '../sources/auth_remote_data_source.dart';

/// Contract for the authentication repository.
abstract interface class AuthRepositoryContract {
  Future<UserModel> login(LoginRequest request);
  Future<UserModel> getCurrentUser();
  Future<void> logout();
  Future<bool> hasSession();
  Future<bool> requestRegistrationOtp(String phoneNumber);
  Future<UserModel> register(RegisterRequest request);
}

/// Repository coordinating authentication data operations.
///
/// Contains NO UI logic, NO Riverpod state, and NO navigation.
class AuthRepository implements AuthRepositoryContract {
  final AuthRemoteDataSourceContract _remoteDataSource;

  AuthRepository({
    AuthRemoteDataSourceContract? remoteDataSource,
  }) : _remoteDataSource = remoteDataSource ?? AuthRemoteDataSource();

  @override
  Future<UserModel> login(LoginRequest request) =>
      _remoteDataSource.login(request);

  @override
  Future<UserModel> getCurrentUser() =>
      _remoteDataSource.getCurrentUser();

  @override
  Future<void> logout() => _remoteDataSource.logout();

  @override
  Future<bool> hasSession() => _remoteDataSource.hasSession();

  @override
  Future<bool> requestRegistrationOtp(String phoneNumber) =>
      _remoteDataSource.requestRegistrationOtp(phoneNumber);

  @override
  Future<UserModel> register(RegisterRequest request) =>
      _remoteDataSource.register(request);
}
