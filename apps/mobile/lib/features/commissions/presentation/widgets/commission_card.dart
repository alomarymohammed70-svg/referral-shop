import 'package:flutter/material.dart';

import '../../../../core/theme/app_colors.dart';
import '../../data/models/commission_model.dart';
import 'commission_status_badge.dart';

/// Card displaying a single commission record without any local financial math.
///
/// Preserves [CommissionModel.amount], [CommissionModel.rate], and
/// [CommissionModel.eligibleBaseAmount] strictly as server-provided [String]s.
class CommissionCard extends StatelessWidget {
  final CommissionModel commission;

  const CommissionCard({
    super.key,
    required this.commission,
  });

  @override
  Widget build(BuildContext context) {
    return Card(
      elevation: 0,
      margin: EdgeInsets.zero,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(14),
        side: const BorderSide(color: AppColors.border),
      ),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    commission.orderNumber,
                    textDirection: TextDirection.ltr,
                    textAlign: TextAlign.right,
                    style: Theme.of(context).textTheme.titleSmall?.copyWith(
                          fontWeight: FontWeight.w800,
                          color: AppColors.textPrimary,
                        ),
                  ),
                ),
                const SizedBox(width: 8),
                CommissionStatusBadge(status: commission.status),
              ],
            ),
            const SizedBox(height: 12),
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  'مبلغ العمولة',
                  style: Theme.of(context).textTheme.bodySmall?.copyWith(
                        color: AppColors.textSecondary,
                      ),
                ),
                Text(
                  '${commission.amount} ${commission.currency}',
                  textDirection: TextDirection.ltr,
                  style: Theme.of(context).textTheme.titleMedium?.copyWith(
                        fontWeight: FontWeight.w800,
                        color: AppColors.primary,
                      ),
                ),
              ],
            ),
            const Divider(height: 18, color: AppColors.border),
            _infoRow(
              context,
              label: 'المستوى',
              value: 'المستوى ${commission.level}',
            ),
            const SizedBox(height: 6),
            _infoRow(
              context,
              label: 'النسبة',
              value: commission.rate,
              isLtr: true,
            ),
            const SizedBox(height: 6),
            _infoRow(
              context,
              label: 'أساس العمولة',
              value: '${commission.eligibleBaseAmount} ${commission.currency}',
              isLtr: true,
            ),
            const SizedBox(height: 6),
            _infoRow(
              context,
              label: 'تاريخ إتمام الطلب',
              value: _formatDateTime(commission.completedAt),
              isLtr: true,
            ),
            const SizedBox(height: 6),
            _infoRow(
              context,
              label: 'تاريخ الاستحقاق',
              value: _formatDateTime(commission.eligibleAt),
              isLtr: true,
            ),
            if (commission.ledgerCreatedAt != null) ...[
              const SizedBox(height: 6),
              _infoRow(
                context,
                label: 'تاريخ القيد في الدفتر',
                value: _formatDateTime(commission.ledgerCreatedAt!),
                isLtr: true,
              ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _infoRow(
    BuildContext context, {
    required String label,
    required String value,
    bool isLtr = false,
  }) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Flexible(
          child: Text(
            label,
            style: Theme.of(context).textTheme.bodySmall?.copyWith(
                  color: AppColors.textSecondary,
                ),
          ),
        ),
        const SizedBox(width: 8),
        Flexible(
          child: Text(
            value,
            textDirection: isLtr ? TextDirection.ltr : null,
            textAlign: TextAlign.end,
            style: Theme.of(context).textTheme.bodySmall?.copyWith(
                  fontWeight: FontWeight.w600,
                  color: AppColors.textPrimary,
                ),
          ),
        ),
      ],
    );
  }

  static String _formatDateTime(DateTime dateTime) {
    final local = dateTime.toLocal();
    final y = local.year.toString().padLeft(4, '0');
    final m = local.month.toString().padLeft(2, '0');
    final d = local.day.toString().padLeft(2, '0');
    final hh = local.hour.toString().padLeft(2, '0');
    final mm = local.minute.toString().padLeft(2, '0');
    return '$y/$m/$d $hh:$mm';
  }
}
