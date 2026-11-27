import 'package:flutter/material.dart';

import '../../data/models/withdrawal_model.dart';
import 'withdrawal_formatters.dart';

/// Displays a Material 3 status badge for a [WithdrawalStatus] with a safe
/// Arabic fallback for unknown values.
class WithdrawalStatusBadge extends StatelessWidget {
  final WithdrawalStatus status;

  const WithdrawalStatusBadge({
    super.key,
    required this.status,
  });

  @override
  Widget build(BuildContext context) {
    final (label, color, icon) = WithdrawalFormatters.statusStyle(status);

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: color.withValues(alpha: 0.35)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 14, color: color),
          const SizedBox(width: 5),
          Text(
            label,
            style: TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w600,
              color: color,
            ),
          ),
        ],
      ),
    );
  }
}
