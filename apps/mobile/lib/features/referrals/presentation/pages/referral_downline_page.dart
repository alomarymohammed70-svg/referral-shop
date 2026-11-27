import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/responsive/responsive.dart';
import '../../../../core/theme/app_colors.dart';
import '../../../auth/presentation/controllers/auth_controller.dart';
import '../../data/models/downline_model.dart';
import '../controllers/referral_controller.dart';
import '../state/referral_state.dart';

/// Displays the authenticated user's referral downline across levels 1..3
/// with summary counts, level filters, masked phone numbers, and pagination.
class ReferralDownlinePage extends ConsumerStatefulWidget {
  const ReferralDownlinePage({super.key});

  @override
  ConsumerState<ReferralDownlinePage> createState() =>
      _ReferralDownlinePageState();
}

class _ReferralDownlinePageState extends ConsumerState<ReferralDownlinePage> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      if (ref.read(referralControllerProvider) is ReferralInitial) {
        ref.read(referralControllerProvider.notifier).loadDownline();
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final state = ref.watch(referralControllerProvider);

    return Scaffold(
      appBar: AppBar(
        title: const Text('شبكة الإحالات'),
        centerTitle: true,
        actions: [
          IconButton(
            tooltip: 'تحديث',
            icon: const Icon(Icons.refresh),
            onPressed: () {
              ref.read(referralControllerProvider.notifier).refreshDownline();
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

  Widget _buildBody(BuildContext context, ReferralState state) {
    switch (state) {
      case ReferralInitial():
      case ReferralLoading(previousSummary: null):
        return const Center(child: CircularProgressIndicator());

      case ReferralLoading(
          previousSummary: final summary!,
          previousItems: final previousItems,
          previousHasMore: final previousHasMore,
          selectedLevel: final selectedLevel,
        ):
        return _buildContent(
          context,
          summary: summary,
          items: previousItems ?? const [],
          selectedLevel: selectedLevel,
          hasMore: previousHasMore ?? false,
          isRefreshing: true,
          isLoadingMore: false,
          errorBannerMessage: null,
          errorBannerType: null,
          paginationErrorMessage: null,
        );

      case ReferralEmpty(:final summary, :final selectedLevel):
        return _buildContent(
          context,
          summary: summary,
          items: const [],
          selectedLevel: selectedLevel,
          hasMore: false,
          isRefreshing: false,
          isLoadingMore: false,
          errorBannerMessage: null,
          errorBannerType: null,
          paginationErrorMessage: null,
        );

      case ReferralLoaded(
          :final summary,
          :final items,
          :final selectedLevel,
          :final hasMore,
          :final isLoadingMore,
          :final paginationErrorMessage,
        ):
        return _buildContent(
          context,
          summary: summary,
          items: items,
          selectedLevel: selectedLevel,
          hasMore: hasMore,
          isRefreshing: false,
          isLoadingMore: isLoadingMore,
          errorBannerMessage: null,
          errorBannerType: null,
          paginationErrorMessage: paginationErrorMessage,
        );

      case ReferralError(
          :final message,
          :final errorType,
          :final previousSummary,
          :final previousItems,
          :final previousHasMore,
          :final selectedLevel,
        ):
        if (previousSummary != null) {
          return _buildContent(
            context,
            summary: previousSummary,
            items: previousItems ?? const [],
            selectedLevel: selectedLevel,
            hasMore: previousHasMore ?? false,
            isRefreshing: false,
            isLoadingMore: false,
            errorBannerMessage: message,
            errorBannerType: errorType,
            paginationErrorMessage: null,
          );
        }
        return _buildErrorState(context, message, errorType);
    }
  }

  Widget _buildContent(
    BuildContext context, {
    required DownlineSummaryModel summary,
    required List<DownlineItemModel> items,
    required int? selectedLevel,
    required bool hasMore,
    required bool isRefreshing,
    required bool isLoadingMore,
    required String? errorBannerMessage,
    required ReferralErrorType? errorBannerType,
    required String? paginationErrorMessage,
  }) {
    final width = MediaQuery.sizeOf(context).width;
    final padding = width >= AppBreakpoints.medium ? 24.0 : 16.0;

    return RefreshIndicator(
      onRefresh: () =>
          ref.read(referralControllerProvider.notifier).refreshDownline(),
      child: CustomScrollView(
        physics: const AlwaysScrollableScrollPhysics(),
        slivers: [
          if (isRefreshing)
            const SliverToBoxAdapter(
              child: LinearProgressIndicator(minHeight: 2),
            ),
          if (errorBannerMessage != null)
            SliverToBoxAdapter(
              child: _buildErrorBanner(
                errorBannerMessage,
                errorBannerType ?? ReferralErrorType.unknown,
              ),
            ),
          SliverPadding(
            padding: EdgeInsets.fromLTRB(padding, padding, padding, 12),
            sliver: SliverToBoxAdapter(
              child: Center(
                child: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 840),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      _SummaryCard(summary: summary),
                      const SizedBox(height: 14),
                      _LevelFilterBar(
                        selectedLevel: selectedLevel,
                        onSelect: (level) {
                          ref
                              .read(referralControllerProvider.notifier)
                              .setLevel(level);
                        },
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
          if (items.isEmpty)
            SliverPadding(
              padding: EdgeInsets.symmetric(horizontal: padding, vertical: 32),
              sliver: SliverToBoxAdapter(
                child: _buildEmptySection(context, selectedLevel),
              ),
            )
          else
            SliverPadding(
              padding: EdgeInsets.symmetric(horizontal: padding),
              sliver: SliverList.separated(
                itemCount: items.length,
                separatorBuilder: (_, _) => const SizedBox(height: 10),
                itemBuilder: (context, index) {
                  return Center(
                    child: ConstrainedBox(
                      constraints: const BoxConstraints(maxWidth: 840),
                      child: _DownlineMemberCard(item: items[index]),
                    ),
                  );
                },
              ),
            ),
          SliverPadding(
            padding: EdgeInsets.fromLTRB(padding, 16, padding, 24),
            sliver: SliverToBoxAdapter(
              child: Center(
                child: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 840),
                  child: _buildPaginationFooter(
                    hasMore: hasMore,
                    isLoadingMore: isLoadingMore,
                    paginationErrorMessage: paginationErrorMessage,
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildEmptySection(BuildContext context, int? selectedLevel) {
    final text = selectedLevel == null
        ? 'لا يوجد أعضاء في شبكة الإحالة حتى الآن'
        : 'لا يوجد أعضاء في المستوى $selectedLevel';

    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        const Icon(
          Icons.groups_outlined,
          size: 56,
          color: AppColors.textSecondary,
        ),
        const SizedBox(height: 12),
        Text(
          text,
          textAlign: TextAlign.center,
          style: Theme.of(context).textTheme.titleMedium?.copyWith(
                fontWeight: FontWeight.w700,
                color: AppColors.textPrimary,
              ),
        ),
        const SizedBox(height: 6),
        Text(
          'شارك رمز الإحالة الخاص بك لدعوة أعضاء جدد إلى شبكتك.',
          textAlign: TextAlign.center,
          style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                color: AppColors.textSecondary,
              ),
        ),
      ],
    );
  }

  Widget _buildPaginationFooter({
    required bool hasMore,
    required bool isLoadingMore,
    required String? paginationErrorMessage,
  }) {
    if (paginationErrorMessage != null) {
      return Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: AppColors.error.withValues(alpha: 0.08),
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: AppColors.error.withValues(alpha: 0.3)),
        ),
        child: Row(
          children: [
            const Icon(Icons.error_outline, color: AppColors.error, size: 18),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                paginationErrorMessage,
                style: const TextStyle(color: AppColors.error, fontSize: 13),
              ),
            ),
            TextButton(
              onPressed: () {
                ref.read(referralControllerProvider.notifier).retry();
              },
              child: const Text('إعادة المحاولة'),
            ),
          ],
        ),
      );
    }

    if (isLoadingMore) {
      return const Padding(
        padding: EdgeInsets.symmetric(vertical: 8),
        child: Center(child: CircularProgressIndicator()),
      );
    }

    if (!hasMore) {
      return const SizedBox.shrink();
    }

    return OutlinedButton.icon(
      onPressed: () {
        ref.read(referralControllerProvider.notifier).loadNextPage();
      },
      icon: const Icon(Icons.expand_more),
      label: const Text('عرض المزيد'),
    );
  }

  Widget _buildErrorBanner(String message, ReferralErrorType errorType) {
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
              if (errorType == ReferralErrorType.unauthorized) {
                ref.read(authControllerProvider.notifier).logout();
              } else {
                ref.read(referralControllerProvider.notifier).retry();
              }
            },
            child: Text(
              errorType == ReferralErrorType.unauthorized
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
    ReferralErrorType errorType,
  ) {
    final icon = switch (errorType) {
      ReferralErrorType.unauthorized => Icons.lock_outline,
      ReferralErrorType.network => Icons.wifi_off_outlined,
      ReferralErrorType.server => Icons.cloud_off_outlined,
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
            if (errorType == ReferralErrorType.unauthorized)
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
                  ref.read(referralControllerProvider.notifier).retry();
                },
              ),
          ],
        ),
      ),
    );
  }
}

class _SummaryCard extends StatelessWidget {
  final DownlineSummaryModel summary;

  const _SummaryCard({required this.summary});

  @override
  Widget build(BuildContext context) {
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
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  'ملخص شبكة الإحالات',
                  style: Theme.of(context).textTheme.titleMedium?.copyWith(
                        fontWeight: FontWeight.w700,
                        color: AppColors.textPrimary,
                      ),
                ),
                Container(
                  padding:
                      const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                  decoration: BoxDecoration(
                    color: AppColors.primary.withValues(alpha: 0.12),
                    borderRadius: BorderRadius.circular(14),
                  ),
                  child: Text(
                    'الإجمالي: ${summary.totalCount}',
                    style: const TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w700,
                      color: AppColors.primary,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            Row(
              children: [
                Expanded(
                  child: _LevelMetricTile(
                    label: 'L1',
                    subtitle: 'المستوى 1',
                    count: summary.level1Count,
                    color: AppColors.primary,
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: _LevelMetricTile(
                    label: 'L2',
                    subtitle: 'المستوى 2',
                    count: summary.level2Count,
                    color: AppColors.info,
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: _LevelMetricTile(
                    label: 'L3',
                    subtitle: 'المستوى 3',
                    count: summary.level3Count,
                    color: AppColors.success,
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _LevelMetricTile extends StatelessWidget {
  final String label;
  final String subtitle;
  final int count;
  final Color color;

  const _LevelMetricTile({
    required this.label,
    required this.subtitle,
    required this.count,
    required this.color,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 8),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.08),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: color.withValues(alpha: 0.25)),
      ),
      child: Column(
        children: [
          Text(
            '$count',
            style: Theme.of(context).textTheme.titleLarge?.copyWith(
                  fontWeight: FontWeight.w800,
                  color: color,
                ),
          ),
          const SizedBox(height: 2),
          Text(
            '$subtitle ($label)',
            textAlign: TextAlign.center,
            style: Theme.of(context).textTheme.bodySmall?.copyWith(
                  color: AppColors.textSecondary,
                  fontWeight: FontWeight.w600,
                ),
          ),
        ],
      ),
    );
  }
}

class _LevelFilterBar extends StatelessWidget {
  final int? selectedLevel;
  final ValueChanged<int?> onSelect;

  const _LevelFilterBar({
    required this.selectedLevel,
    required this.onSelect,
  });

  @override
  Widget build(BuildContext context) {
    const options = <(int?, String)>[
      (null, 'الكل'),
      (1, 'المستوى 1'),
      (2, 'المستوى 2'),
      (3, 'المستوى 3'),
    ];

    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      child: Row(
        children: options.map((option) {
          final (level, label) = option;
          final selected = selectedLevel == level;
          return Padding(
            padding: const EdgeInsets.only(left: 8),
            child: ChoiceChip(
              label: Text(label),
              selected: selected,
              onSelected: (_) => onSelect(level),
            ),
          );
        }).toList(),
      ),
    );
  }
}

class _DownlineMemberCard extends StatelessWidget {
  final DownlineItemModel item;

  const _DownlineMemberCard({required this.item});

  @override
  Widget build(BuildContext context) {
    final isActive = item.status.toUpperCase() == 'ACTIVE';
    final statusColor = isActive ? AppColors.success : AppColors.textSecondary;
    final statusLabel = isActive ? 'نشط' : item.status;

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
          children: [
            Container(
              width: 44,
              height: 44,
              decoration: BoxDecoration(
                color: AppColors.primary.withValues(alpha: 0.1),
                borderRadius: BorderRadius.circular(12),
              ),
              alignment: Alignment.center,
              child: Text(
                'L${item.level}',
                style: const TextStyle(
                  fontWeight: FontWeight.w800,
                  color: AppColors.primary,
                ),
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    item.maskedPhone,
                    textDirection: TextDirection.ltr,
                    style: Theme.of(context).textTheme.titleSmall?.copyWith(
                          fontWeight: FontWeight.w700,
                          color: AppColors.textPrimary,
                        ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    'رمز الإحالة: ${item.referralCode}',
                    style: Theme.of(context).textTheme.bodySmall?.copyWith(
                          color: AppColors.textSecondary,
                        ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    _formatDate(item.joinedAt),
                    textDirection: TextDirection.ltr,
                    style: Theme.of(context).textTheme.bodySmall?.copyWith(
                          color: AppColors.textSecondary,
                        ),
                  ),
                ],
              ),
            ),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
              decoration: BoxDecoration(
                color: statusColor.withValues(alpha: 0.12),
                borderRadius: BorderRadius.circular(14),
              ),
              child: Text(
                statusLabel,
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w700,
                  color: statusColor,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  String _formatDate(DateTime dt) {
    final local = dt.toLocal();
    final y = local.year.toString().padLeft(4, '0');
    final m = local.month.toString().padLeft(2, '0');
    final d = local.day.toString().padLeft(2, '0');
    return '$y-$m-$d';
  }
}
