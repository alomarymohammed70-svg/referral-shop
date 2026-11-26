import 'package:flutter/material.dart';

import '../../../../core/theme/app_colors.dart';
import '../../data/models/order_model.dart';

/// A chip/badge widget that visually represents the [OrderStatus] in Arabic.
///
/// Ensures accessibility by combining distinct icons, background tints, and text
/// labels rather than relying on color alone.
class OrderStatusBadge extends StatelessWidget {
  final OrderStatus status;

  const OrderStatusBadge({
    super.key,
    required this.status,
  });

  @override
  Widget build(BuildContext context) {
    final config = switch (status) {
      OrderStatus.pending => (
          label: 'قيد الانتظار',
          icon: Icons.hourglass_top_outlined,
          color: AppColors.warning,
        ),
      OrderStatus.approved => (
          label: 'تمت الموافقة',
          icon: Icons.check_circle_outline,
          color: AppColors.info,
        ),
      OrderStatus.completed => (
          label: 'مكتمل',
          icon: Icons.verified_outlined,
          color: AppColors.success,
        ),
      OrderStatus.rejected => (
          label: 'مرفوض',
          icon: Icons.cancel_outlined,
          color: AppColors.error,
        ),
      OrderStatus.cancelled => (
          label: 'ملغي',
          icon: Icons.block_outlined,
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
          width: 1,
        ),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(
            config.icon,
            size: 14,
            color: config.color,
          ),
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
