import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/responsive/responsive.dart';
import '../../../../core/theme/app_colors.dart';
import '../../../auth/presentation/controllers/auth_controller.dart';
import '../../data/models/withdrawal_model.dart';
import '../controllers/withdrawal_controller.dart';
import '../state/withdrawal_state.dart';
import '../widgets/withdrawal_card.dart';
import 'create_withdrawal_page.dart';
import 'withdrawal_details_page.dart';

/// Displays the authenticated user's withdrawal history with pull-to-refresh,
/// status badges, and navigation to withdrawal creation and details.
class WithdrawalsPage extends ConsumerStatefulWidget {
  const WithdrawalsPage({super.key});

  @override
  ConsumerState<WithdrawalsPage> createState() => _WithdrawalsPageState();
}

class _WithdrawalsPageState extends ConsumerState<WithdrawalsPage> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      if (ref.read(withdrawalControllerProvider) is WithdrawalInitial) {
        ref.read(withdrawalControllerProvider.notifier).loadWithdrawals();
      }
    });
  }

  void _openCreateWithdrawal() {
    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => const CreateWithdrawalPage(),
      ),
    );
  }

  void _openWithdrawalDetails(WithdrawalModel withdrawal) {
    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => WithdrawalDetailsPage(
          withdrawalId: withdrawal.id,
          initialWithdrawal: withdrawal,
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final state = ref.watch(withdrawalControllerProvider);

    return Scaffold(
      appBar: AppBar(
        title: const Text('السحوبات'),
        centerTitle: true,
        actions: [
          IconButton(
            tooltip: 'تحديث',
            icon: const Icon(Icons.refresh),
            onPressed: () {
              ref
                  .read(withdrawalControllerProvider.notifier)
                  .refreshWithdrawals();
            },
          ),
        ],
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: _openCreateWithdrawal,
        icon: const Icon(Icons.add),
        label: const Text('طلب سحب'),
      ),
      body: Directionality(
        textDirection: TextDirection.rtl,
        child: _buildBody(context, state),
      ),
    );
  }

  Widget _buildBody(BuildContext context, WithdrawalState state) {
    switch (state) {
      case WithdrawalInitial():
      case WithdrawalLoading(previousWithdrawals: null):
        return const Center(
          child: CircularProgressIndicator(),
        );

      case WithdrawalLoading(previousWithdrawals: final previous!):
        if (previous.isEmpty) {
          return Column(
            children: [
              const LinearProgressIndicator(minHeight: 2),
              Expanded(child: _buildEmptyState(context)),
            ],
          );
        }
        return _buildListContent(
          context,
          withdrawals: previous,
          isRefreshing: true,
        );

      case WithdrawalEmpty():
        return _buildEmptyState(context);

      case WithdrawalLoaded(withdrawals: final withdrawals):
        if (withdrawals.isEmpty) {
          return _buildEmptyState(context);
        }
        return _buildListContent(
          context,
          withdrawals: withdrawals,
          isRefreshing: false,
        );

      case WithdrawalError(
          message: final message,
          errorType: final errorType,
          previousWithdrawals: final previous,
        ):
        if (previous != null && previous.isNotEmpty) {
          return Column(
            children: [
              _buildErrorBanner(context, message, errorType),
              Expanded(
                child: _buildListContent(
                  context,
                  withdrawals: previous,
                  isRefreshing: false,
                ),
              ),
            ],
          );
        }
        return _buildErrorState(context, message, errorType);
    }
  }

  Widget _buildEmptyState(BuildContext context) {
    return RefreshIndicator(
      onRefresh: () =>
          ref.read(withdrawalControllerProvider.notifier).refreshWithdrawals(),
      child: LayoutBuilder(
        builder: (context, constraints) {
          return SingleChildScrollView(
            physics: const AlwaysScrollableScrollPhysics(),
            child: ConstrainedBox(
              constraints: BoxConstraints(minHeight: constraints.maxHeight),
              child: Center(
                child: Padding(
                  padding: const EdgeInsets.all(24),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const Icon(
                        Icons.payments_outlined,
                        size: 64,
                        color: AppColors.textDisabled,
                      ),
                      const SizedBox(height: 16),
                      Text(
                        'لا توجد طلبات سحب حاليًا',
                        textAlign: TextAlign.center,
                        style:
                            Theme.of(context).textTheme.titleMedium?.copyWith(
                                  fontWeight: FontWeight.w700,
                                  color: AppColors.textPrimary,
                                ),
                      ),
                      const SizedBox(height: 8),
                      Text(
                        'يمكنك تقديم طلب سحب جديد عند توفر الرصيد الكافي.',
                        textAlign: TextAlign.center,
                        style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                              color: AppColors.textSecondary,
                            ),
                      ),
                      const SizedBox(height: 20),
                      FilledButton.icon(
                        onPressed: _openCreateWithdrawal,
                        icon: const Icon(Icons.add),
                        label: const Text('طلب سحب'),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          );
        },
      ),
    );
  }

  Widget _buildListContent(
    BuildContext context, {
    required List<WithdrawalModel> withdrawals,
    required bool isRefreshing,
  }) {
    final width = MediaQuery.sizeOf(context).width;
    final isExpanded = width >= AppBreakpoints.medium;

    return Column(
      children: [
        if (isRefreshing) const LinearProgressIndicator(minHeight: 2),
        Expanded(
          child: RefreshIndicator(
            onRefresh: () => ref
                .read(withdrawalControllerProvider.notifier)
                .refreshWithdrawals(),
            child: SingleChildScrollView(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 88),
              child: Center(
                child: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 960),
                  child: isExpanded
                      ? LayoutBuilder(
                          builder: (context, constraints) {
                            const spacing = 12.0;
                            final itemWidth =
                                (constraints.maxWidth - spacing) / 2;
                            return Wrap(
                              spacing: spacing,
                              runSpacing: spacing,
                              children: withdrawals
                                  .map(
                                    (w) => SizedBox(
                                      width: itemWidth,
                                      child: WithdrawalCard(
                                        withdrawal: w,
                                        onTap: () => _openWithdrawalDetails(w),
                                      ),
                                    ),
                                  )
                                  .toList(),
                            );
                          },
                        )
                      : ListView.separated(
                          shrinkWrap: true,
                          physics: const NeverScrollableScrollPhysics(),
                          itemCount: withdrawals.length,
                          separatorBuilder: (_, _) =>
                              const SizedBox(height: 10),
                          itemBuilder: (_, index) {
                            final withdrawal = withdrawals[index];
                            return WithdrawalCard(
                              withdrawal: withdrawal,
                              onTap: () => _openWithdrawalDetails(withdrawal),
                            );
                          },
                        ),
                ),
              ),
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
                ref.read(withdrawalControllerProvider.notifier).retry();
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
                  ref.read(withdrawalControllerProvider.notifier).retry();
                },
              ),
          ],
        ),
      ),
    );
  }
}
