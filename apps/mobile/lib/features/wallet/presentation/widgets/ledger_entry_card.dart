import 'package:flutter/material.dart';

import '../../../../core/theme/app_colors.dart';
import '../../data/models/ledger_entry_model.dart';

/// Card displaying a single immutable ledger transaction entry.
///
/// Preserves [LedgerEntryModel.amount] strictly as a [String] from the server.
class LedgerEntryCard extends StatelessWidget {
  final LedgerEntryModel entry;

  const LedgerEntryCard({
    super.key,
    required this.entry,
  });

  @override
  Widget build(BuildContext context) {
    final typeLabel = switch (entry.entryType) {
      LedgerEntryType.commission => 'عمولة',
      LedgerEntryType.withdrawal => 'سحب',
      LedgerEntryType.adjustment => 'تعديل إداري',
      LedgerEntryType.unknown => 'حركة مالية',
    };

    final (directionLabel, directionIcon, directionColor, amountPrefix) =
        switch (entry.direction) {
      LedgerDirection.credit => (
          'إضافة (دائن)',
          Icons.arrow_downward_rounded,
          AppColors.success,
          '+',
        ),
      LedgerDirection.debit => (
          'خصم (مدين)',
          Icons.arrow_upward_rounded,
          AppColors.error,
          '-',
        ),
      LedgerDirection.unknown => (
          'غير محدد',
          Icons.swap_horiz_rounded,
          AppColors.textSecondary,
          '',
        ),
    };

    return Card(
      elevation: 0,
      margin: EdgeInsets.zero,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(14),
        side: const BorderSide(color: AppColors.border),
      ),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Container(
              width: 40,
              height: 40,
              decoration: BoxDecoration(
                color: directionColor.withValues(alpha: 0.1),
                borderRadius: BorderRadius.circular(10),
              ),
              child: Icon(
                directionIcon,
                color: directionColor,
                size: 20,
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          typeLabel,
                          style:
                              Theme.of(context).textTheme.titleSmall?.copyWith(
                                    fontWeight: FontWeight.w700,
                                    color: AppColors.textPrimary,
                                  ),
                        ),
                      ),
                      Text(
                        '$amountPrefix${entry.amount} ${entry.currency}',
                        textDirection: TextDirection.ltr,
                        style: Theme.of(context).textTheme.titleSmall?.copyWith(
                              fontWeight: FontWeight.w800,
                              color: directionColor,
                            ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 4),
                  Text(
                    directionLabel,
                    style: Theme.of(context).textTheme.bodySmall?.copyWith(
                          color: directionColor,
                          fontWeight: FontWeight.w600,
                        ),
                  ),
                  if (entry.description.isNotEmpty) ...[
                    const SizedBox(height: 4),
                    Text(
                      entry.description,
                      style: Theme.of(context).textTheme.bodySmall?.copyWith(
                            color: AppColors.textSecondary,
                          ),
                    ),
                  ],
                  const SizedBox(height: 6),
                  Text(
                    _formatDateTime(entry.createdAt),
                    style: Theme.of(context).textTheme.labelSmall?.copyWith(
                          color: AppColors.textDisabled,
                        ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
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
