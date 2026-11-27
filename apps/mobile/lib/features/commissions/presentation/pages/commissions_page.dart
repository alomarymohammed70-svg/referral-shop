import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/responsive/responsive.dart';
import '../../../../core/theme/app_colors.dart';
import '../../../auth/presentation/controllers/auth_controller.dart';
import '../../data/models/commission_model.dart';
import '../controllers/commissions_controller.dart';
import '../state/commissions_state.dart';
import '../widgets/commission_card.dart';

/// Screen displaying the authenticated user's referral commissions.
class CommissionsPage extends ConsumerStatefulWidget {
  const CommissionsPage({super.key});

  @override
  ConsumerState<CommissionsPage> createState() => _CommissionsPageState();
}

class _CommissionsPageState extends ConsumerState<CommissionsPage> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      if (ref.read(commissionsControllerProvider) is CommissionsInitial) {
        ref.read(commissionsControllerProvider.notifier).loadCommissions();
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final state = ref.watch(commissionsControllerProvider);

    return Scaffold(
      appBar: AppBar(
        title: const Text('العمولات'),
        centerTitle: true,
        actions: [
          IconButton(
            tooltip: 'تحديث',
            icon: const Icon(Icons.refresh),
            onPressed: () {
              ref.read(commissionsControllerProvider.notifier).refresh();
            },
          ),
        ],
      ),
      body: Directionality(
        textDirection: TextDirection.rtl,
        child: _buildBody(context, state),
      ),
    );
  }

  Widget _buildBody(BuildContext context, CommissionsState state) {
    switch (state) {
      case CommissionsInitial():
      case CommissionsLoading(isRefreshing: false):
        return const Center(
          child: CircularProgressIndicator(),
        );

      case CommissionsError(
          message: final message,
          errorType: final errorType,
          previousCommissions: final previousCommissions,
        ):
        if (previousCommissions != null && previousCommissions.isNotEmpty) {
          return Column(
            children: [
              _buildErrorBanner(message, errorType),
              Expanded(
                child: _buildList(
                  context,
                  previousCommissions,
                  isRefreshing: false,
                ),
              ),
            ],
          );
        }
        return _buildErrorState(message, errorType);

      case CommissionsEmpty():
        return _buildEmptyState();

      case CommissionsLoaded(commissions: final commissions):
        if (commissions.isEmpty) {
          return _buildEmptyState();
        }
        return _buildList(context, commissions, isRefreshing: false);

      case CommissionsLoading(
          isRefreshing: true,
          previousCommissions: final previousCommissions,
        ):
        if (previousCommissions != null && previousCommissions.isNotEmpty) {
          return _buildList(
            context,
            previousCommissions,
            isRefreshing: true,
          );
        }
        return const Center(
          child: CircularProgressIndicator(),
        );
    }
  }

  Widget _buildList(
    BuildContext context,
    List<CommissionModel> commissions, {
    required bool isRefreshing,
  }) {
    final width = MediaQuery.sizeOf(context).width;
    final crossAxisCount = width >= AppBreakpoints.medium
        ? 3
        : (width >= AppBreakpoints.compact ? 2 : 1);

    return Column(
      children: [
        if (isRefreshing) const LinearProgressIndicator(minHeight: 2),
        Expanded(
          child: RefreshIndicator(
            onRefresh: () =>
                ref.read(commissionsControllerProvider.notifier).refresh(),
            child: crossAxisCount == 1
                ? ListView.separated(
                    physics: const AlwaysScrollableScrollPhysics(),
                    padding: const EdgeInsets.all(16),
                    itemCount: commissions.length,
                    separatorBuilder: (_, _) => const SizedBox(height: 12),
                    itemBuilder: (_, index) =>
                        CommissionCard(commission: commissions[index]),
                  )
                : SingleChildScrollView(
                    physics: const AlwaysScrollableScrollPhysics(),
                    padding: const EdgeInsets.all(20),
                    child: LayoutBuilder(
                      builder: (context, constraints) {
                        const spacing = 14.0;
                        final itemWidth = (constraints.maxWidth -
                                (crossAxisCount - 1) * spacing) /
                            crossAxisCount;
                        return Wrap(
                          spacing: spacing,
                          runSpacing: spacing,
                          children: commissions
                              .map(
                                (c) => SizedBox(
                                  width: itemWidth,
                                  child: CommissionCard(commission: c),
                                ),
                              )
                              .toList(),
                        );
                      },
                    ),
                  ),
          ),
        ),
      ],
    );
  }

  Widget _buildEmptyState() {
    return RefreshIndicator(
      onRefresh: () =>
          ref.read(commissionsControllerProvider.notifier).refresh(),
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        children: [
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 96, horizontal: 24),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Icon(
                  Icons.monetization_on_outlined,
                  size: 64,
                  color: AppColors.textDisabled,
                ),
                const SizedBox(height: 16),
                Text(
                  'لا توجد عمولات مسجلة بعد',
                  textAlign: TextAlign.center,
                  style: Theme.of(context).textTheme.titleMedium?.copyWith(
                        color: AppColors.textSecondary,
                        fontWeight: FontWeight.w700,
                      ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildErrorBanner(String message, CommissionsErrorType errorType) {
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
              if (errorType == CommissionsErrorType.unauthorized) {
                ref.read(authControllerProvider.notifier).logout();
              } else {
                ref.read(commissionsControllerProvider.notifier).retry();
              }
            },
            child: Text(
              errorType == CommissionsErrorType.unauthorized
                  ? 'تسجيل الدخول'
                  : 'إعادة المحاولة',
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildErrorState(String message, CommissionsErrorType errorType) {
    final icon = switch (errorType) {
      CommissionsErrorType.unauthorized => Icons.lock_outline,
      CommissionsErrorType.network => Icons.wifi_off_outlined,
      CommissionsErrorType.server => Icons.cloud_off_outlined,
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
            if (errorType == CommissionsErrorType.unauthorized)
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
                  ref.read(commissionsControllerProvider.notifier).retry();
                },
              ),
          ],
        ),
      ),
    );
  }
}
