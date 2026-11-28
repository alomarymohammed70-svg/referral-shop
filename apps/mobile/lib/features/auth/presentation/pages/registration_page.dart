import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/responsive/responsive.dart';
import '../../../../core/theme/app_colors.dart';
import '../controllers/auth_controller.dart';
import '../controllers/auth_state.dart';
import '../controllers/registration_controller.dart';
import '../state/registration_state.dart';
import '../widgets/password_field.dart';
import '../widgets/phone_field.dart';

/// Steps of the registration process.
enum RegistrationStep {
  phone,
  otp,
  credentials,
}

class RegistrationPage extends ConsumerStatefulWidget {
  const RegistrationPage({super.key});

  @override
  ConsumerState<RegistrationPage> createState() => _RegistrationPageState();
}

class _RegistrationPageState extends ConsumerState<RegistrationPage> {
  RegistrationStep _currentStep = RegistrationStep.phone;

  final _phoneFormKey = GlobalKey<FormState>();
  final _otpFormKey = GlobalKey<FormState>();
  final _credentialsFormKey = GlobalKey<FormState>();

  late final TextEditingController _phoneController;
  late final TextEditingController _otpController;
  late final TextEditingController _passwordController;
  late final TextEditingController _confirmPasswordController;
  late final TextEditingController _referralCodeController;

  @override
  void initState() {
    super.initState();
    _phoneController = TextEditingController();
    _otpController = TextEditingController();
    _passwordController = TextEditingController();
    _confirmPasswordController = TextEditingController();
    _referralCodeController = TextEditingController();
  }

  @override
  void dispose() {
    _phoneController.dispose();
    _otpController.dispose();
    _passwordController.dispose();
    _confirmPasswordController.dispose();
    _referralCodeController.dispose();
    super.dispose();
  }

  void _handleBackNavigation() {
    if (_currentStep == RegistrationStep.credentials) {
      setState(() => _currentStep = RegistrationStep.otp);
    } else if (_currentStep == RegistrationStep.otp) {
      setState(() => _currentStep = RegistrationStep.phone);
    } else {
      Navigator.of(context).pop();
    }
  }

  Future<void> _handleRequestOtp() async {
    final registrationState = ref.read(registrationControllerProvider);
    if (registrationState.isLoading) return;

    if (_phoneFormKey.currentState?.validate() != true) return;

    final phone = PhoneField.toE164(_phoneController.text);
    final success = await ref
        .read(registrationControllerProvider.notifier)
        .requestOtp(phone);

    if (success && mounted) {
      setState(() => _currentStep = RegistrationStep.otp);
    }
  }

  void _handleContinueToCredentials() {
    if (_otpFormKey.currentState?.validate() != true) return;

    setState(() => _currentStep = RegistrationStep.credentials);
  }

  Future<void> _handleRegister() async {
    final registrationState = ref.read(registrationControllerProvider);
    if (registrationState.isLoading) return;

    if (_credentialsFormKey.currentState?.validate() != true) return;

    final phone = PhoneField.toE164(_phoneController.text);
    final otp = _otpController.text.trim();
    final password = _passwordController.text;
    final referralCode = _referralCodeController.text.trim();

    await ref.read(registrationControllerProvider.notifier).register(
          phoneNumber: phone,
          password: password,
          otp: otp,
          referralCode: referralCode.isNotEmpty ? referralCode : null,
        );
  }

  @override
  Widget build(BuildContext context) {
    // Listen for authentication changes (transitions to Authenticated screen upon success)
    ref.listen<AuthState>(authControllerProvider, (previous, next) {
      if (next is Authenticated) {
        Navigator.of(context).popUntil((route) => route.isFirst);
      }
    });

    // Listen for registration errors to display clear Arabic feedback
    ref.listen<RegistrationState>(registrationControllerProvider, (previous, next) {
      if (next.status == RegistrationStatus.error && next.errorMessage != null) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(next.errorMessage!),
            backgroundColor: AppColors.error,
            behavior: SnackBarBehavior.floating,
          ),
        );
      }
    });

    final registrationState = ref.watch(registrationControllerProvider);
    final isPhone = Responsive.isPhone(context);
    final horizontalPadding = isPhone ? 24.0 : 36.0;
    final verticalPadding = isPhone ? 24.0 : 40.0;

    return PopScope(
      canPop: _currentStep == RegistrationStep.phone,
      onPopInvokedWithResult: (didPop, _) {
        if (didPop) return;
        _handleBackNavigation();
      },
      child: Scaffold(
        appBar: AppBar(
          backgroundColor: Colors.transparent,
          elevation: 0,
          leading: IconButton(
            icon: const Icon(Icons.arrow_back),
            onPressed: _handleBackNavigation,
          ),
        ),
        body: SafeArea(
          child: Center(
            child: SingleChildScrollView(
              physics: const ClampingScrollPhysics(),
              padding: EdgeInsets.symmetric(
                horizontal: horizontalPadding,
                vertical: verticalPadding,
              ),
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 440),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    // Brand Badge
                    Center(
                      child: Container(
                        width: 64,
                        height: 64,
                        decoration: BoxDecoration(
                          color: AppColors.primaryLight,
                          borderRadius: BorderRadius.circular(18),
                        ),
                        child: const Icon(
                          Icons.person_add_alt_1_outlined,
                          size: 32,
                          color: AppColors.primary,
                        ),
                      ),
                    ),
                    const SizedBox(height: 16),

                    // Brand Title
                    Center(
                      child: Text(
                        'Referral Shop',
                        style: Theme.of(context).textTheme.titleSmall?.copyWith(
                              color: AppColors.primary,
                              fontWeight: FontWeight.w700,
                              letterSpacing: 0.5,
                            ),
                      ),
                    ),
                    const SizedBox(height: 24),

                    // Render Step Content
                    switch (_currentStep) {
                      RegistrationStep.phone => _buildPhoneStep(registrationState),
                      RegistrationStep.otp => _buildOtpStep(registrationState),
                      RegistrationStep.credentials => _buildCredentialsStep(registrationState),
                    },
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildPhoneStep(RegistrationState state) {
    return Form(
      key: _phoneFormKey,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            'إنشاء حساب جديد',
            style: Theme.of(context).textTheme.headlineSmall?.copyWith(
                  fontWeight: FontWeight.w700,
                  color: AppColors.textPrimary,
                ),
          ),
          const SizedBox(height: 8),
          Text(
            'أدخل رقم هاتفك لتلقي رمز التحقق عبر رسالة نصية وتفعيل حسابك.',
            style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                  color: AppColors.textSecondary,
                  height: 1.5,
                ),
          ),
          const SizedBox(height: 32),
          PhoneField(
            controller: _phoneController,
            onFieldSubmitted: (_) => _handleRequestOtp(),
          ),
          const SizedBox(height: 28),
          FilledButton(
            onPressed: state.isLoading ? null : _handleRequestOtp,
            child: state.isLoading
                ? const SizedBox(
                    height: 20,
                    width: 20,
                    child: CircularProgressIndicator(
                      strokeWidth: 2,
                      color: Colors.white,
                    ),
                  )
                : const Text(
                    'إرسال رمز التحقق',
                    style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600),
                  ),
          ),
          const SizedBox(height: 24),
          Wrap(
            alignment: WrapAlignment.center,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              Text(
                'لديك حساب بالفعل؟',
                style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                      color: AppColors.textSecondary,
                    ),
              ),
              TextButton(
                onPressed: () => Navigator.of(context).pop(),
                child: const Text(
                  'تسجيل الدخول',
                  style: TextStyle(
                    fontWeight: FontWeight.w700,
                    color: AppColors.primary,
                  ),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildOtpStep(RegistrationState state) {
    return Form(
      key: _otpFormKey,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            'رمز التحقق',
            style: Theme.of(context).textTheme.headlineSmall?.copyWith(
                  fontWeight: FontWeight.w700,
                  color: AppColors.textPrimary,
                ),
          ),
          const SizedBox(height: 8),
          Text(
            'أدخل رمز التحقق المكون من 6 أرقام المرسل إلى:',
            style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                  color: AppColors.textSecondary,
                ),
          ),
          const SizedBox(height: 12),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
            decoration: BoxDecoration(
              color: AppColors.surface,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: AppColors.border),
            ),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Expanded(
                  child: Text(
                    PhoneField.toE164(_phoneController.text),
                    textDirection: TextDirection.ltr,
                    style: const TextStyle(
                      fontWeight: FontWeight.w700,
                      fontSize: 16,
                      color: AppColors.textPrimary,
                    ),
                  ),
                ),
                TextButton(
                  onPressed: () => setState(() => _currentStep = RegistrationStep.phone),
                  child: const Text(
                    'تعديل',
                    style: TextStyle(color: AppColors.primary, fontWeight: FontWeight.w600),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 28),
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'رمز التحقق (OTP)',
                style: Theme.of(context).textTheme.titleMedium?.copyWith(
                      fontWeight: FontWeight.w600,
                      color: AppColors.textPrimary,
                    ),
              ),
              const SizedBox(height: 8),
              TextFormField(
                key: const Key('registration_otp_field'),
                controller: _otpController,
                keyboardType: TextInputType.number,
                maxLength: 6,
                textAlign: TextAlign.center,
                textDirection: TextDirection.ltr,
                style: const TextStyle(
                  fontSize: 22,
                  fontWeight: FontWeight.bold,
                  letterSpacing: 6,
                ),
                decoration: const InputDecoration(
                  hintText: '000000',
                  counterText: '',
                ),
                validator: (value) {
                  if (value == null || value.trim().isEmpty) {
                    return 'يرجى إدخال رمز التحقق';
                  }
                  if (!RegExp(r'^\d{6}$').hasMatch(value.trim())) {
                    return 'يجب أن يتكون رمز التحقق من 6 أرقام';
                  }
                  return null;
                },
              ),
            ],
          ),
          const SizedBox(height: 24),
          FilledButton(
            onPressed: _handleContinueToCredentials,
            child: const Text(
              'متابعة التسجيل',
              style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600),
            ),
          ),
          const SizedBox(height: 16),
          Wrap(
            alignment: WrapAlignment.center,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              const Text('لم يصلك الرمز؟'),
              TextButton(
                onPressed: state.isLoading ? null : _handleRequestOtp,
                child: const Text('إعادة إرسال الرمز'),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildCredentialsStep(RegistrationState state) {
    return Form(
      key: _credentialsFormKey,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            'تعيين كلمة المرور',
            style: Theme.of(context).textTheme.headlineSmall?.copyWith(
                  fontWeight: FontWeight.w700,
                  color: AppColors.textPrimary,
                ),
          ),
          const SizedBox(height: 8),
          Text(
            'عيّن كلمة مرور قوية لحسابك وأدخل كود الإحالة إن وُجد.',
            style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                  color: AppColors.textSecondary,
                  height: 1.5,
                ),
          ),
          const SizedBox(height: 24),
          PasswordField(
            controller: _passwordController,
            label: 'كلمة المرور',
            validator: (value) {
              if (value == null || value.isEmpty) {
                return 'يرجى إدخال كلمة المرور';
              }
              if (value.length < 12) {
                return 'كلمة المرور يجب أن لا تقل عن 12 حرفًا';
              }
              return null;
            },
          ),
          const SizedBox(height: 20),
          PasswordField(
            controller: _confirmPasswordController,
            label: 'تأكيد كلمة المرور',
            validator: (value) {
              if (value == null || value.isEmpty) {
                return 'يرجى تأكيد كلمة المرور';
              }
              if (value != _passwordController.text) {
                return 'كلمتا المرور غير متطابقتين';
              }
              return null;
            },
          ),
          const SizedBox(height: 20),
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Text(
                    'رمز الإحالة',
                    style: Theme.of(context).textTheme.titleMedium?.copyWith(
                          fontWeight: FontWeight.w600,
                          color: AppColors.textPrimary,
                        ),
                  ),
                  const SizedBox(width: 8),
                  Text(
                    '(اختياري)',
                    style: Theme.of(context).textTheme.bodySmall?.copyWith(
                          color: AppColors.textSecondary,
                        ),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              TextFormField(
                key: const Key('registration_referral_code_field'),
                controller: _referralCodeController,
                textDirection: TextDirection.ltr,
                textCapitalization: TextCapitalization.characters,
                decoration: const InputDecoration(
                  hintText: 'مثال: REF12345',
                  helperText: 'يمكنك إكمال التسجيل دون إدخال رمز إحالة',
                ),
              ),
            ],
          ),
          const SizedBox(height: 28),
          FilledButton(
            onPressed: state.isLoading ? null : _handleRegister,
            child: state.isLoading
                ? const SizedBox(
                    height: 20,
                    width: 20,
                    child: CircularProgressIndicator(
                      strokeWidth: 2,
                      color: Colors.white,
                    ),
                  )
                : const Text(
                    'إنشاء الحساب',
                    style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600),
                  ),
          ),
          const SizedBox(height: 16),
          TextButton(
            onPressed: () => setState(() => _currentStep = RegistrationStep.otp),
            child: const Text('الرجوع لتعديل رمز التحقق'),
          ),
        ],
      ),
    );
  }
}
