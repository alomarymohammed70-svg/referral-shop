import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/theme/app_colors.dart';
import '../../../auth/presentation/controllers/auth_controller.dart';
import '../../data/models/withdrawal_model.dart';
import '../controllers/withdrawal_controller.dart';
import '../state/withdrawal_state.dart';
import '../widgets/withdrawal_formatters.dart';
import '../widgets/withdrawal_status_badge.dart';

/// Displays server-authoritative details of a single withdrawal request.
///
/// Never recalculates financial values (`amount`, `fee`, `netAmount`).
class WithdrawalDetailsPage extends ConsumerStatefulWidget {
  final String withdrawalId;
  final WithdrawalModel? initialWithdrawal;

  const WithdrawalDetailsPage({
    super.key,
    required this.withdrawalId,
    this.initialWithdrawal,
  });

  @override
  ConsumerState<WithdrawalDetailsPage> createState() =>
      _WithdrawalDetailsPageState();
}

class _WithdrawalDetailsPageState extends ConsumerState<WithdrawalDetailsPage> {
  @override
  void initState() {
    super.initState();
    if (widget.initialWithdrawal == null) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!mounted) return;
        ref
            .read(withdrawalControllerProvider.notifier)
            .loadWithdrawalDetails(widget.withdrawalId);
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = ref.watch(withdrawalControllerProvider);
    final selected = state.selectedWithdrawal;
    final withdrawal = (selected != null && selected.id == widget.withdrawalId)
        ? selected
        : widget.initialWithdrawal;

    return Scaffold(
      appBar: AppBar(
        title: const Text('تفاصيل السحب'),
        centerTitle: true,
        actions: [
          IconButton(
            tooltip: 'تحديث',
            icon: const Icon(Icons.refresh),
            onPressed: () {
              ref
                  .read(withdrawalControllerProvider.notifier)
                  .loadWithdrawalDetails(widget.withdrawalId);
            },
          ),
        ],
      ),
      body: Directionality(
        textDirection: TextDirection.rtl,
        child: _buildBody(context, state, withdrawal),
      ),
    );
  }

  Widget _buildBody(
    BuildContext context,
    WithdrawalState state,
    WithdrawalModel? withdrawal,
  ) {
    if (withdrawal == null) {
      if (state is WithdrawalError) {
        return _buildErrorState(context, state.message, state.errorType);
      }
      return const Center(child: CircularProgressIndicator());
    }

    final isRefreshing = state is WithdrawalLoading;

    return Column(
      children: [
        if (isRefreshing) const LinearProgressIndicator(minHeight: 2),
        if (state is WithdrawalError)
          _buildErrorBanner(context, state.message, state.errorType),
        Expanded(
          child: RefreshIndicator(
            onRefresh: () => ref
                .read(withdrawalControllerProvider.notifier)
                .loadWithdrawalDetails(widget.withdrawalId),
            child: SingleChildScrollView(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: const EdgeInsets.all(16),
              child: Center(
                child: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 640),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      _buildHeaderCard(context, withdrawal),
                      const SizedBox(height: 14),
                      _buildFinancialSummaryCard(context, withdrawal),
                      const SizedBox(height: 14),
                      _buildTimelineCard(context, withdrawal),
                      if (_hasStatusDetails(withdrawal)) ...[
                        const SizedBox(height: 14),
                        _buildStatusNotesCard(context, withdrawal),
                      ],
                      const SizedBox(height: 14),
                      _buildPayoutSnapshotCard(context, withdrawal),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildHeaderCard(BuildContext context, WithdrawalModel withdrawal) {
    return Card(
      elevation: 0,
      margin: EdgeInsets.zero,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: const BorderSide(color: AppColors.border),
      ),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'رقم طلب السحب',
                        style: Theme.of(context).textTheme.bodySmall?.copyWith(
                              color: AppColors.textSecondary,
                            ),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        withdrawal.withdrawalNumber,
                        style: Theme.of(context).textTheme.titleMedium?.copyWith(
                              fontWeight: FontWeight.w700,
                              color: AppColors.textPrimary,
                            ),
                      ),
                    ],
                  ),
                ),
                WithdrawalStatusBadge(status: withdrawal.status),
              ],
            ),
            const SizedBox(height: 12),
            const Divider(height: 1),
            const SizedBox(height: 12),
            _buildInfoRow(
              context,
              label: 'طريقة السحب',
              value: WithdrawalFormatters.methodLabel(withdrawal.method),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildFinancialSummaryCard(
    BuildContext context,
    WithdrawalModel withdrawal,
  ) {
    return Card(
      elevation: 0,
      margin: EdgeInsets.zero,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: const BorderSide(color: AppColors.border),
      ),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'الملخص المالي',
              style: Theme.of(context).textTheme.titleSmall?.copyWith(
                    fontWeight: FontWeight.w700,
                    color: AppColors.textPrimary,
                  ),
            ),
            const SizedBox(height: 12),
            _buildInfoRow(
              context,
              label: 'المبلغ المطلوب',
              value: '${withdrawal.amount} ${withdrawal.currency}',
              isLtr: true,
            ),
            const SizedBox(height: 8),
            _buildInfoRow(
              context,
              label: 'الرسوم',
              value: '${withdrawal.fee} ${withdrawal.currency}',
              isLtr: true,
            ),
            const SizedBox(height: 8),
            const Divider(height: 1),
            const SizedBox(height: 8),
            _buildInfoRow(
              context,
              label: 'صافي المبلغ',
              value: '${withdrawal.netAmount} ${withdrawal.currency}',
              isLtr: true,
              emphasize: true,
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildTimelineCard(BuildContext context, WithdrawalModel withdrawal) {
    return Card(
      elevation: 0,
      margin: EdgeInsets.zero,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: const BorderSide(color: AppColors.border),
      ),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'التواريخ',
              style: Theme.of(context).textTheme.titleSmall?.copyWith(
                    fontWeight: FontWeight.w700,
                    color: AppColors.textPrimary,
                  ),
            ),
            const SizedBox(height: 12),
            _buildInfoRow(
              context,
              label: 'تاريخ الطلب',
              value: WithdrawalFormatters.formatDateTime(withdrawal.requestedAt),
              isLtr: true,
            ),
            if (withdrawal.approvedAt != null) ...[
              const SizedBox(height: 8),
              _buildInfoRow(
                context,
                label: 'تاريخ الموافقة',
                value:
                    WithdrawalFormatters.formatDateTime(withdrawal.approvedAt!),
                isLtr: true,
              ),
            ],
            if (withdrawal.transferredAt != null) ...[
              const SizedBox(height: 8),
              _buildInfoRow(
                context,
                label: 'تاريخ التحويل',
                value: WithdrawalFormatters.formatDateTime(
                  withdrawal.transferredAt!,
                ),
                isLtr: true,
              ),
            ],
            if (withdrawal.rejectedAt != null) ...[
              const SizedBox(height: 8),
              _buildInfoRow(
                context,
                label: 'تاريخ الرفض',
                value:
                    WithdrawalFormatters.formatDateTime(withdrawal.rejectedAt!),
                isLtr: true,
              ),
            ],
            if (withdrawal.failedAt != null) ...[
              const SizedBox(height: 8),
              _buildInfoRow(
                context,
                label: 'تاريخ الفشل',
                value:
                    WithdrawalFormatters.formatDateTime(withdrawal.failedAt!),
                isLtr: true,
              ),
            ],
          ],
        ),
      ),
    );
  }

  bool _hasStatusDetails(WithdrawalModel withdrawal) {
    return (withdrawal.transferReference?.trim().isNotEmpty ?? false) ||
        (withdrawal.rejectionReason?.trim().isNotEmpty ?? false) ||
        (withdrawal.failureReason?.trim().isNotEmpty ?? false);
  }

  Widget _buildStatusNotesCard(
    BuildContext context,
    WithdrawalModel withdrawal,
  ) {
    return Card(
      elevation: 0,
      margin: EdgeInsets.zero,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: const BorderSide(color: AppColors.border),
      ),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'ملاحظات التنفيذ',
              style: Theme.of(context).textTheme.titleSmall?.copyWith(
                    fontWeight: FontWeight.w700,
                    color: AppColors.textPrimary,
                  ),
            ),
            const SizedBox(height: 12),
            if (withdrawal.transferReference?.trim().isNotEmpty ?? false)
              _buildInfoRow(
                context,
                label: 'مرجع التحويل',
                value: withdrawal.transferReference!,
                isLtr: true,
              ),
            if (withdrawal.rejectionReason?.trim().isNotEmpty ?? false) ...[
              if (withdrawal.transferReference?.trim().isNotEmpty ?? false)
                const SizedBox(height: 8),
              _buildInfoRow(
                context,
                label: 'سبب الرفض',
                value: withdrawal.rejectionReason!,
                valueColor: AppColors.error,
              ),
            ],
            if (withdrawal.failureReason?.trim().isNotEmpty ?? false) ...[
              if ((withdrawal.transferReference?.trim().isNotEmpty ?? false) ||
                  (withdrawal.rejectionReason?.trim().isNotEmpty ?? false))
                const SizedBox(height: 8),
              _buildInfoRow(
                context,
                label: 'سبب الفشل',
                value: withdrawal.failureReason!,
                valueColor: AppColors.error,
              ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _buildPayoutSnapshotCard(
    BuildContext context,
    WithdrawalModel withdrawal,
  ) {
    final entries = withdrawal.payoutDetailsSnapshot.entries.toList();

    return Card(
      elevation: 0,
      margin: EdgeInsets.zero,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: const BorderSide(color: AppColors.border),
      ),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'بيانات جهة الصرف',
              style: Theme.of(context).textTheme.titleSmall?.copyWith(
                    fontWeight: FontWeight.w700,
                    color: AppColors.textPrimary,
                  ),
            ),
            const SizedBox(height: 12),
            if (entries.isEmpty)
              Text(
                'لا توجد بيانات متاحة',
                style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                      color: AppColors.textSecondary,
                    ),
              )
            else
              ...entries.map((entry) {
                final displayValue = entry.value?.toString().trim();
                return Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: _buildInfoRow(
                    context,
                    label: WithdrawalFormatters.payoutFieldLabel(entry.key),
                    value: (displayValue == null || displayValue.isEmpty)
                        ? '—'
                        : displayValue,
                  ),
                );
              }),
          ],
        ),
      ),
    );
  }

  Widget _buildInfoRow(
    BuildContext context, {
    required String label,
    required String value,
    bool isLtr = false,
    bool emphasize = false,
    Color? valueColor,
  }) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Expanded(
          flex: 2,
          child: Text(
            label,
            style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                  color: AppColors.textSecondary,
                ),
          ),
        ),
        const SizedBox(width: 12),
        Expanded(
          flex: 3,
          child: Text(
            value,
            textAlign: TextAlign.end,
            textDirection: isLtr ? TextDirection.ltr : null,
            style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                  fontWeight: emphasize ? FontWeight.w800 : FontWeight.w600,
                  color: valueColor ??
                      (emphasize ? AppColors.primaryDark : AppColors.textPrimary),
                ),
          ),
        ),
      ],
    );
  }

  Widget _buildErrorBanner(
    BuildContext context,
    String message,
    WithdrawalErrorType errorType,
  ) {
    return Container(
      width: double.infinity,
      color: AppColors.error.withValues(alpha: 0.1),
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
      child: Row(
        children: [
          const Icon(Icons.error_outline, size: 18, color: AppColors.error),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              message,
              style: const TextStyle(
                fontSize: 13,
                color: AppColors.error,
                fontWeight: FontWeight.w600,
              ),
            ),
          ),
          TextButton(
            onPressed: () {
              if (errorType == WithdrawalErrorType.unauthorized) {
                ref.read(authControllerProvider.notifier).logout();
              } else {
                ref
                    .read(withdrawalControllerProvider.notifier)
                    .loadWithdrawalDetails(widget.withdrawalId);
              }
            },
            child: Text(
              errorType == WithdrawalErrorType.unauthorized
                  ? 'تسجيل الدخول'
                  : 'إعادة المحاولة',
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildErrorState(
    BuildContext context,
    String message,
    WithdrawalErrorType errorType,
  ) {
    final icon = switch (errorType) {
      WithdrawalErrorType.unauthorized => Icons.lock_outline,
      WithdrawalErrorType.network => Icons.wifi_off_outlined,
      WithdrawalErrorType.server => Icons.cloud_off_outlined,
      _ => Icons.error_outline,
    };

    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 64, color: AppColors.error),
            const SizedBox(height: 16),
            Text(
              message,
              textAlign: TextAlign.center,
              style: Theme.of(context).textTheme.bodyLarge?.copyWith(
                    color: AppColors.textPrimary,
                  ),
            ),
            const SizedBox(height: 24),
            if (errorType == WithdrawalErrorType.unauthorized)
              FilledButton.icon(
                icon: const Icon(Icons.login),
                label: const Text('تسجيل الدخول'),
                onPressed: () {
                  ref.read(authControllerProvider.notifier).logout();
                },
              )
            else
              FilledButton.icon(
                icon: const Icon(Icons.refresh),
                label: const Text('إعادة المحاولة'),
                onPressed: () {
                  ref
                      .read(withdrawalControllerProvider.notifier)
                      .loadWithdrawalDetails(widget.withdrawalId);
                },
              ),
          ],
        ),
      ),
    );
  }
}
