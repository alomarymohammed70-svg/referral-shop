import 'package:flutter/material.dart';

import '../../../../core/theme/app_colors.dart';
import '../../data/models/commission_model.dart';

/// Visual badge distinguishing [CommissionStatus] with icon, color, and Arabic label.
class CommissionStatusBadge extends StatelessWidget {
  final CommissionStatus status;

  const CommissionStatusBadge({
    super.key,
    required this.status,
  });

  @override
  Widget build(BuildContext context) {
    final config = switch (status) {
      CommissionStatus.held => (
          label: 'قيد الاحتجاز',
          icon: Icons.lock_clock_outlined,
          color: AppColors.warning,
        ),
      CommissionStatus.eligible => (
          label: 'مستحقة',
          icon: Icons.verified_outlined,
          color: AppColors.success,
        ),
      CommissionStatus.reversed => (
          label: 'ملغاة',
          icon: Icons.undo_outlined,
          color: AppColors.error,
        ),
      CommissionStatus.unknown => (
          label: 'حالة غير معروفة',
          icon: Icons.help_outline,
          color: AppColors.textSecondary,
        ),
    };

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: config.color.withValues(alpha: 0.1),
        borderRadius: BorderRadius.circular(20),
        border: Border.all(
          color: config.color.withValues(alpha: 0.3),
        ),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(config.icon, size: 14, color: config.color),
          const SizedBox(width: 4),
          Text(
            config.label,
            style: TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w700,
              color: config.color,
            ),
          ),
        ],
      ),
    );
  }
}
