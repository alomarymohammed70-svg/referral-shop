import 'package:flutter/material.dart';

import '../../../../core/theme/app_colors.dart';
import '../../data/models/withdrawal_model.dart';

/// Presentation-only formatting and label helpers for withdrawals.
///
/// Financial values remain strictly uncomputed server strings.
abstract final class WithdrawalFormatters {
  /// Minimum withdrawal amount in minor units (10,000.00 YER = 1,000,000).
  static const int minimumAmountMinorUnits = 1000000;

  /// Parses a decimal string with up to 2 fractional digits into minor units
  /// without using floating-point arithmetic. Returns `null` if invalid.
  static int? parseDecimalToMinorUnits(String raw) {
    final trimmed = raw.trim();
    final match = RegExp(r'^(\d+)(?:\.(\d{1,2}))?$').firstMatch(trimmed);
    if (match == null) return null;

    final whole = int.tryParse(match.group(1)!);
    if (whole == null) return null;

    final fracRaw = match.group(2) ?? '';
    final fracPadded = fracRaw.padRight(2, '0');
    final frac = int.tryParse(fracPadded);
    if (frac == null) return null;

    return whole * 100 + frac;
  }

  /// Validates the minimum withdrawal amount (`10,000.00 YER`) using exact
  /// integer minor units. Returns an Arabic validation error or `null` if valid.
  static String? validateAmount(String? raw) {
    final trimmed = raw?.trim() ?? '';
    if (trimmed.isEmpty) {
      return 'يرجى إدخال مبلغ السحب.';
    }
    final minorUnits = parseDecimalToMinorUnits(trimmed);
    if (minorUnits == null) {
      return 'يرجى إدخال مبلغ عشري صالح (مثال: 10000 أو 10000.50).';
    }
    if (minorUnits < minimumAmountMinorUnits) {
      return 'الحد الأدنى للسحب هو 10,000.00 YER.';
    }
    return null;
  }

  static String methodLabel(WithdrawalMethod method) {
    return switch (method) {
      WithdrawalMethod.bankTransfer => 'تحويل بنكي',
      WithdrawalMethod.exchange => 'شركة صرافة',
      WithdrawalMethod.eWallet => 'محفظة إلكترونية',
      WithdrawalMethod.unknown => 'طريقة غير معروفة',
    };
  }

  static IconData methodIcon(WithdrawalMethod method) {
    return switch (method) {
      WithdrawalMethod.bankTransfer => Icons.account_balance_outlined,
      WithdrawalMethod.exchange => Icons.currency_exchange_outlined,
      WithdrawalMethod.eWallet => Icons.account_balance_wallet_outlined,
      WithdrawalMethod.unknown => Icons.help_outline,
    };
  }

  static (String label, Color color, IconData icon) statusStyle(
    WithdrawalStatus status,
  ) {
    return switch (status) {
      WithdrawalStatus.pending => (
          'قيد المراجعة',
          AppColors.warning,
          Icons.schedule_outlined,
        ),
      WithdrawalStatus.approved => (
          'تمت الموافقة',
          AppColors.info,
          Icons.verified_outlined,
        ),
      WithdrawalStatus.rejected => (
          'مرفوض',
          AppColors.error,
          Icons.cancel_outlined,
        ),
      WithdrawalStatus.transferred => (
          'تم التحويل',
          AppColors.success,
          Icons.check_circle_outline,
        ),
      WithdrawalStatus.failed => (
          'فشل التحويل',
          AppColors.error,
          Icons.error_outline,
        ),
      WithdrawalStatus.unknown => (
          'حالة غير معروفة',
          AppColors.textSecondary,
          Icons.help_outline,
        ),
    };
  }

  static String formatDateTime(DateTime dateTime) {
    final local = dateTime.toLocal();
    final year = local.year.toString().padLeft(4, '0');
    final month = local.month.toString().padLeft(2, '0');
    final day = local.day.toString().padLeft(2, '0');
    final hour = local.hour.toString().padLeft(2, '0');
    final minute = local.minute.toString().padLeft(2, '0');
    return '$year-$month-$day $hour:$minute';
  }

  static String payoutFieldLabel(String key) {
    return switch (key) {
      'bankName' => 'اسم البنك',
      'accountHolderName' => 'اسم صاحب الحساب',
      'accountNumber' => 'رقم الحساب',
      'providerName' => 'اسم شركة الصرافة',
      'recipientName' => 'اسم المستلم',
      'recipientPhoneOrReference' => 'رقم هاتف المستلم أو المرجع',
      'walletProvider' => 'مزود المحفظة الإلكترونية',
      _ => key,
    };
  }
}
