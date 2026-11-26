import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/network/api_exceptions.dart';
import '../../data/models/register_request.dart';
import '../../data/repositories/auth_repository.dart';
import '../state/registration_state.dart';
import 'auth_controller.dart';

/// Provider exposing the [RegistrationController].
final registrationControllerProvider =
    NotifierProvider<RegistrationController, RegistrationState>(
  RegistrationController.new,
);

/// Controller managing the registration and OTP request flow.
///
/// Security:
/// - Strictly relies on [AuthRepository] and never touches HTTP/ApiClient directly.
/// - Never directly manipulates session tokens (session persistence is handled by data layer).
/// - Never logs or stores passwords or OTPs in persistent storage or resulting state.
class RegistrationController extends Notifier<RegistrationState> {
  late final AuthRepositoryContract _authRepository;
  final AuthRepositoryContract? _injectedRepository;
  final AuthController? _injectedAuthController;

  RegistrationController({
    AuthRepositoryContract? authRepository,
    AuthController? authController,
  })  : _injectedRepository = authRepository,
        _injectedAuthController = authController;

  @override
  RegistrationState build() {
    _authRepository = _injectedRepository ?? ref.watch(authRepositoryProvider);
    return const RegistrationState.initial();
  }

  /// Requests a registration OTP for [phoneNumber].
  ///
  /// Prevents duplicate requests while a request is actively in-flight.
  Future<bool> requestOtp(String phoneNumber) async {
    // 1. Prevent duplicate submission if currently loading
    if (state.isLoading) return false;

    final trimmedPhone = phoneNumber.trim();

    // 2. Local validation
    if (trimmedPhone.isEmpty) {
      state = RegistrationState.error(
        message: 'يرجى إدخال رقم الهاتف.',
        phoneNumber: trimmedPhone,
        referralCode: state.referralCode,
        isOtpSent: state.isOtpSent,
      );
      return false;
    }

    // 3. Set loading state
    state = RegistrationState.loading(
      phoneNumber: trimmedPhone,
      referralCode: state.referralCode,
      isOtpSent: state.isOtpSent,
    );

    // 4. Invoke repository
    try {
      final accepted = await _authRepository.requestRegistrationOtp(trimmedPhone);
      if (accepted) {
        state = RegistrationState.otpSent(
          phoneNumber: trimmedPhone,
          referralCode: state.referralCode,
        );
        return true;
      } else {
        state = RegistrationState.error(
          message: 'تعذر إرسال رمز التحقق. يرجى المحاولة لاحقًا.',
          phoneNumber: trimmedPhone,
          referralCode: state.referralCode,
          isOtpSent: false,
        );
        return false;
      }
    } on ApiException catch (e) {
      state = RegistrationState.error(
        message: e.message,
        phoneNumber: trimmedPhone,
        referralCode: state.referralCode,
        isOtpSent: false,
      );
      return false;
    } catch (_) {
      state = RegistrationState.error(
        message: 'حدث خطأ غير متوقع أثناء طلب رمز التحقق.',
        phoneNumber: trimmedPhone,
        referralCode: state.referralCode,
        isOtpSent: false,
      );
      return false;
    }
  }

  /// Completes the registration with [phoneNumber], [password], [otp], and optional [referralCode].
  ///
  /// Prevents duplicate submissions while loading.
  /// On success:
  /// - Sets registration state to success (password and OTP are strictly omitted).
  /// - Automatically updates [AuthController] with the newly authenticated user.
  Future<bool> register({
    required String phoneNumber,
    required String password,
    required String otp,
    String? referralCode,
  }) async {
    // 1. Prevent duplicate submission if currently loading
    if (state.isLoading) return false;

    final trimmedPhone = phoneNumber.trim();
    final trimmedOtp = otp.trim();
    final trimmedReferral = referralCode?.trim();

    // 2. Local validation
    if (trimmedPhone.isEmpty) {
      state = RegistrationState.error(
        message: 'يرجى إدخال رقم الهاتف.',
        phoneNumber: trimmedPhone,
        referralCode: trimmedReferral,
        isOtpSent: state.isOtpSent,
      );
      return false;
    }

    if (password.isEmpty) {
      state = RegistrationState.error(
        message: 'يرجى إدخال كلمة المرور.',
        phoneNumber: trimmedPhone,
        referralCode: trimmedReferral,
        isOtpSent: state.isOtpSent,
      );
      return false;
    }

    if (trimmedOtp.isEmpty) {
      state = RegistrationState.error(
        message: 'يرجى إدخال رمز التحقق.',
        phoneNumber: trimmedPhone,
        referralCode: trimmedReferral,
        isOtpSent: state.isOtpSent,
      );
      return false;
    }

    // 3. Set loading state
    state = RegistrationState.loading(
      phoneNumber: trimmedPhone,
      referralCode: trimmedReferral,
      isOtpSent: state.isOtpSent,
    );

    // 4. Construct request payload
    final request = RegisterRequest(
      phoneNumber: trimmedPhone,
      password: password,
      otp: trimmedOtp,
      referralCode: (trimmedReferral != null && trimmedReferral.isNotEmpty)
          ? trimmedReferral
          : null,
    );

    // 5. Invoke repository
    try {
      final user = await _authRepository.register(request);

      // 6. Record success in local state (password and OTP remain null)
      state = RegistrationState.success(
        phoneNumber: trimmedPhone,
        referralCode: trimmedReferral,
      );

      // 7. Transition AuthController to Authenticated so the app responds immediately
      final authController = _injectedAuthController;
      if (authController != null) {
        authController.setAuthenticated(user);
      } else {
        ref.read(authControllerProvider.notifier).setAuthenticated(user);
      }

      return true;
    } on ApiException catch (e) {
      state = RegistrationState.error(
        message: e.message,
        phoneNumber: trimmedPhone,
        referralCode: trimmedReferral,
        isOtpSent: state.isOtpSent,
      );
      return false;
    } catch (_) {
      state = RegistrationState.error(
        message: 'تعذر إتمام عملية التسجيل. يرجى المحاولة لاحقًا.',
        phoneNumber: trimmedPhone,
        referralCode: trimmedReferral,
        isOtpSent: state.isOtpSent,
      );
      return false;
    }
  }

  /// Resets the controller back to initial state.
  void reset() {
    state = const RegistrationState.initial();
  }
}
