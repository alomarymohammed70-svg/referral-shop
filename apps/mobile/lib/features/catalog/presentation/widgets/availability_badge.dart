import 'package:flutter/material.dart';

import '../../../../core/theme/app_colors.dart';

/// A badge displaying product availability status in Arabic.
class AvailabilityBadge extends StatelessWidget {
  final bool isAvailable;
  final bool isCompact;

  const AvailabilityBadge({
    super.key,
    required this.isAvailable,
    this.isCompact = false,
  });

  @override
  Widget build(BuildContext context) {
    final color = isAvailable ? AppColors.success : AppColors.textDisabled;
    final backgroundColor = isAvailable
        ? AppColors.success.withValues(alpha: 0.1)
        : AppColors.border.withValues(alpha: 0.5);
    final borderColor = isAvailable
        ? AppColors.success.withValues(alpha: 0.3)
        : AppColors.border;

    return Container(
      padding: EdgeInsets.symmetric(
        horizontal: isCompact ? 8 : 10,
        vertical: isCompact ? 3 : 5,
      ),
      decoration: BoxDecoration(
        color: backgroundColor,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: borderColor, width: 1),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(
            isAvailable ? Icons.check_circle_outline : Icons.remove_circle_outline,
            size: isCompact ? 13 : 15,
            color: color,
          ),
          const SizedBox(width: 4),
          Text(
            isAvailable ? 'متوفر' : 'غير متوفر',
            style: TextStyle(
              fontSize: isCompact ? 11 : 12,
              fontWeight: FontWeight.w600,
              color: color,
            ),
          ),
        ],
      ),
    );
  }
}
