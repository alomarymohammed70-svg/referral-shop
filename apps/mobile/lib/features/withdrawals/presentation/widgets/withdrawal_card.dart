import 'package:flutter/material.dart';

import '../../../../core/theme/app_colors.dart';
import '../../data/models/withdrawal_model.dart';
import 'withdrawal_formatters.dart';
import 'withdrawal_status_badge.dart';

/// Summary card for a single withdrawal record in the list view.
class WithdrawalCard extends StatelessWidget {
  final WithdrawalModel withdrawal;
  final VoidCallback onTap;

  const WithdrawalCard({
    super.key,
    required this.withdrawal,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final methodLabel = WithdrawalFormatters.methodLabel(withdrawal.method);
    final methodIcon = WithdrawalFormatters.methodIcon(withdrawal.method);

    return Card(
      elevation: 0,
      margin: EdgeInsets.zero,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(14),
        side: const BorderSide(color: AppColors.border),
      ),
      child: InkWell(
        borderRadius: BorderRadius.circular(14),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text(
                      withdrawal.withdrawalNumber,
                      style: Theme.of(context).textTheme.titleSmall?.copyWith(
                            fontWeight: FontWeight.w700,
                            color: AppColors.textPrimary,
                          ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  WithdrawalStatusBadge(status: withdrawal.status),
                ],
              ),
              const SizedBox(height: 10),
              Text(
                '${withdrawal.amount} ${withdrawal.currency}',
                textDirection: TextDirection.ltr,
                style: Theme.of(context).textTheme.titleMedium?.copyWith(
                      fontWeight: FontWeight.w800,
                      color: AppColors.primaryDark,
                    ),
              ),
              const SizedBox(height: 10),
              Row(
                children: [
                  Icon(methodIcon, size: 16, color: AppColors.textSecondary),
                  const SizedBox(width: 6),
                  Expanded(
                    child: Text(
                      methodLabel,
                      style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                            color: AppColors.textSecondary,
                          ),
                    ),
                  ),
                  const Icon(
                    Icons.schedule,
                    size: 14,
                    color: AppColors.textSecondary,
                  ),
                  const SizedBox(width: 4),
                  Text(
                    WithdrawalFormatters.formatDateTime(
                      withdrawal.requestedAt,
                    ),
                    textDirection: TextDirection.ltr,
                    style: Theme.of(context).textTheme.bodySmall?.copyWith(
                          color: AppColors.textSecondary,
                        ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}
