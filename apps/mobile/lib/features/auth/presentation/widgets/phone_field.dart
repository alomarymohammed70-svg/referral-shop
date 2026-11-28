import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../../../core/theme/app_colors.dart';

class PhoneField extends StatelessWidget {
  const PhoneField({
    super.key,
    this.controller,
    this.validator,
    this.onChanged,
    this.onFieldSubmitted,
    this.focusNode,
    this.enabled = true,
    this.autofocus = false,
    this.initialValue,
  });

  static const String countryDialCode = '+967';

  final TextEditingController? controller;
  final String? Function(String?)? validator;
  final void Function(String)? onChanged;
  final void Function(String)? onFieldSubmitted;
  final FocusNode? focusNode;
  final bool enabled;
  final bool autofocus;
  final String? initialValue;

  static String toE164(String localNumber) {
    final cleaned = localNumber.trim().replaceAll(RegExp(r'[\s-]'), '');
    return '$countryDialCode$cleaned';
  }

  static String? defaultValidator(String? value) {
    if (value == null || value.trim().isEmpty) {
      return 'يرجى إدخال رقم الهاتف';
    }
    final cleaned = value.trim().replaceAll(RegExp(r'[\s-]'), '');
    if (cleaned.contains('+') ||
        cleaned.startsWith('967') ||
        cleaned.startsWith('00967')) {
      return 'أدخل الرقم المحلي فقط بدون رمز الدولة (+967)';
    }
    final localYemenRegex = RegExp(r'^[1-9]\d{7,8}$');
    if (!localYemenRegex.hasMatch(cleaned)) {
      return 'يرجى إدخال رقم هاتف يمني محلي صالح (مثال: 700000001)';
    }
    return null;
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          'رقم الهاتف',
          style: Theme.of(context).textTheme.titleMedium?.copyWith(
                fontWeight: FontWeight.w600,
                color: AppColors.textPrimary,
              ),
        ),
        const SizedBox(height: 8),
        Directionality(
          textDirection: TextDirection.ltr,
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                height: 56,
                padding: const EdgeInsets.symmetric(horizontal: 14),
                decoration: BoxDecoration(
                  color: AppColors.surface,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: AppColors.border),
                ),
                alignment: Alignment.center,
                child: const Text(
                  countryDialCode,
                  textDirection: TextDirection.ltr,
                  style: TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w700,
                    color: AppColors.textPrimary,
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: TextFormField(
                  controller: controller,
                  initialValue: initialValue,
                  focusNode: focusNode,
                  enabled: enabled,
                  autofocus: autofocus,
                  keyboardType: TextInputType.number,
                  textDirection: TextDirection.ltr,
                  textAlign: TextAlign.start,
                  autofillHints: const [AutofillHints.telephoneNumberNational],
                  inputFormatters: [
                    FilteringTextInputFormatter.digitsOnly,
                    LengthLimitingTextInputFormatter(9),
                  ],
                  decoration: const InputDecoration(
                    hintText: '700000001',
                    hintTextDirection: TextDirection.ltr,
                    prefixIcon: Icon(Icons.phone_outlined),
                  ),
                  validator: validator ?? defaultValidator,
                  onChanged: onChanged,
                  onFieldSubmitted: onFieldSubmitted,
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }
}
