import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/network/api_exceptions.dart';
import '../../data/models/login_request.dart';
import '../../data/models/user_model.dart';
import '../../data/repositories/auth_repository.dart';
import 'auth_state.dart';

/// Provider exposing the [AuthRepositoryContract] instance.
final authRepositoryProvider = Provider<AuthRepositoryContract>((ref) {
  return AuthRepository();
});

/// Provider managing authentication state across the application.
final authControllerProvider =
    NotifierProvider<AuthController, AuthState>(AuthController.new);

class AuthController extends Notifier<AuthState> {
  late final AuthRepositoryContract _authRepository;
  final AuthRepositoryContract? _injectedRepository;

  AuthController({AuthRepositoryContract? authRepository})
      : _injectedRepository = authRepository;

  @override
  AuthState build() {
    _authRepository = _injectedRepository ?? ref.watch(authRepositoryProvider);
    return const AuthInitial();
  }

  /// Verifies local session and validates with the backend on app startup.
  Future<void> bootstrap() async {
    state = const AuthLoading();

    try {
      final hasLocalSession = await _authRepository.hasSession();
      if (!hasLocalSession) {
        state = const Unauthenticated();
        return;
      }

      final user = await _authRepository.getCurrentUser();
      state = Authenticated(user);
    } on UnauthorizedException {
      // 401: Stored session is invalid or expired -> Unauthenticated
      state = const Unauthenticated();
    } on NetworkException catch (e) {
      // Transient network failure: do NOT delete session blindly
      state = AuthError(e.message);
    } catch (_) {
      state = const AuthError('تعذر التحقق من حالة الجلسة. يرجى المحاولة لاحقًا.');
    }
  }

  /// Attempts user login with phone number and password.
  Future<void> login(String phoneNumber, String password) async {
    state = const AuthLoading();

    try {
      final request = LoginRequest(
        phoneNumber: phoneNumber.trim(),
        password: password,
      );

      final user = await _authRepository.login(request);
      state = Authenticated(user);
    } on UnauthorizedException catch (e) {
      state = AuthError(e.message);
    } on ValidationException catch (e) {
      state = AuthError(e.message);
    } on NetworkException catch (e) {
      state = AuthError(e.message);
    } catch (_) {
      state = const AuthError('تعذر تسجيل الدخول. يرجى التحقق من اتصالك والمحاولة لاحقًا.');
    }
  }

  /// Refreshes current user details if session is active.
  Future<void> getCurrentUser() async {
    try {
      final user = await _authRepository.getCurrentUser();
      state = Authenticated(user);
    } on UnauthorizedException {
      state = const Unauthenticated();
    } on NetworkException catch (e) {
      state = AuthError(e.message);
    } catch (_) {
      state = const AuthError('تعذر تحديث بيانات المستخدم.');
    }
  }

  /// Sets the authenticated user state directly.
  ///
  /// Used by [RegistrationController] upon successful registration where
  /// the backend session has already been established by the data layer.
  void setAuthenticated(UserModel user) {
    state = Authenticated(user);
  }

  /// Terminates the current session and returns state to Unauthenticated.
  Future<void> logout() async {
    state = const AuthLoading();
    try {
      await _authRepository.logout();
    } catch (_) {
      // Proceed to unauthenticated even if remote call fails
    } finally {
      state = const Unauthenticated();
    }
  }
}
