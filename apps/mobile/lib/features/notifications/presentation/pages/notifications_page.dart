import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/responsive/responsive.dart';
import '../../../../core/theme/app_colors.dart';
import '../../../auth/presentation/controllers/auth_controller.dart';
import '../../data/models/notification_model.dart';
import '../controllers/notification_controller.dart';
import '../state/notification_state.dart';

/// Displays the authenticated user's notifications with unread badge/summary,
/// read/unread visual distinction, mark-as-read actions, pagination, and pull-to-refresh.
class NotificationsPage extends ConsumerStatefulWidget {
  const NotificationsPage({super.key});

  @override
  ConsumerState<NotificationsPage> createState() => _NotificationsPageState();
}

class _NotificationsPageState extends ConsumerState<NotificationsPage> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      if (ref.read(notificationControllerProvider) is NotificationInitial) {
        ref.read(notificationControllerProvider.notifier).loadNotifications();
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final state = ref.watch(notificationControllerProvider);
    final canMarkAll = state is NotificationLoaded &&
        !state.isMutating &&
        (state.unreadCount > 0 || state.items.any((item) => !item.isRead));

    return Scaffold(
      appBar: AppBar(
        title: const Text('الإشعارات'),
        centerTitle: true,
        actions: [
          if (canMarkAll)
            TextButton(
              onPressed: () {
                ref
                    .read(notificationControllerProvider.notifier)
                    .markAllNotificationsRead();
              },
              child: const Text('قراءة الكل'),
            ),
          IconButton(
            tooltip: 'تحديث',
            icon: const Icon(Icons.refresh),
            onPressed: () {
              ref
                  .read(notificationControllerProvider.notifier)
                  .refreshNotifications();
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

  Widget _buildBody(BuildContext context, NotificationState state) {
    switch (state) {
      case NotificationInitial():
      case NotificationLoading(previousItems: null):
        return const Center(child: CircularProgressIndicator());

      case NotificationLoading(previousItems: final previous!):
        if (previous.isEmpty) {
          return Column(
            children: [
              const LinearProgressIndicator(minHeight: 2),
              Expanded(child: _buildEmptyState(context, state.unreadCount)),
            ],
          );
        }
        return _buildListContent(
          context,
          items: previous,
          unreadCount: state.unreadCount,
          hasMore: state.hasMore,
          isRefreshing: true,
          isMutating: false,
          isLoadingMore: false,
          errorBannerMessage: null,
          errorBannerType: null,
          paginationErrorMessage: null,
        );

      case NotificationEmpty(:final unreadCount, :final mutationErrorMessage, :final mutationErrorType):
        return Column(
          children: [
            if (mutationErrorMessage != null)
              _buildErrorBanner(
                mutationErrorMessage,
                mutationErrorType ?? NotificationErrorType.unknown,
              ),
            Expanded(child: _buildEmptyState(context, unreadCount)),
          ],
        );

      case NotificationLoaded(
          :final items,
          :final unreadCount,
          :final hasMore,
          :final isMutating,
          :final isLoadingMore,
          :final mutationErrorMessage,
          :final mutationErrorType,
          :final paginationErrorMessage,
        ):
        if (items.isEmpty) {
          return _buildEmptyState(context, unreadCount);
        }
        return _buildListContent(
          context,
          items: items,
          unreadCount: unreadCount,
          hasMore: hasMore,
          isRefreshing: false,
          isMutating: isMutating,
          isLoadingMore: isLoadingMore,
          errorBannerMessage: mutationErrorMessage,
          errorBannerType: mutationErrorType,
          paginationErrorMessage: paginationErrorMessage,
        );

      case NotificationError(
          :final message,
          :final errorType,
          :final previousItems,
          :final previousHasMore,
          :final previousUnreadCount,
        ):
        if (previousItems != null && previousItems.isNotEmpty) {
          return Column(
            children: [
              _buildErrorBanner(message, errorType),
              Expanded(
                child: _buildListContent(
                  context,
                  items: previousItems,
                  unreadCount: previousUnreadCount ?? 0,
                  hasMore: previousHasMore ?? false,
                  isRefreshing: false,
                  isMutating: false,
                  isLoadingMore: false,
                  errorBannerMessage: null,
                  errorBannerType: null,
                  paginationErrorMessage: null,
                ),
              ),
            ],
          );
        }
        return _buildErrorState(context, message, errorType);
    }
  }

  Widget _buildListContent(
    BuildContext context, {
    required List<NotificationModel> items,
    required int unreadCount,
    required bool hasMore,
    required bool isRefreshing,
    required bool isMutating,
    required bool isLoadingMore,
    required String? errorBannerMessage,
    required NotificationErrorType? errorBannerType,
    required String? paginationErrorMessage,
  }) {
    final width = MediaQuery.sizeOf(context).width;
    final padding = width >= AppBreakpoints.medium ? 24.0 : 16.0;

    return RefreshIndicator(
      onRefresh: () => ref
          .read(notificationControllerProvider.notifier)
          .refreshNotifications(),
      child: CustomScrollView(
        physics: const AlwaysScrollableScrollPhysics(),
        slivers: [
          if (isRefreshing || isMutating)
            const SliverToBoxAdapter(
              child: LinearProgressIndicator(minHeight: 2),
            ),
          if (errorBannerMessage != null)
            SliverToBoxAdapter(
              child: _buildErrorBanner(
                errorBannerMessage,
                errorBannerType ?? NotificationErrorType.unknown,
              ),
            ),
          SliverPadding(
            padding: EdgeInsets.fromLTRB(padding, padding, padding, 8),
            sliver: SliverToBoxAdapter(
              child: Center(
                child: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 840),
                  child: _buildUnreadSummaryHeader(context, unreadCount),
                ),
              ),
            ),
          ),
          SliverPadding(
            padding: EdgeInsets.symmetric(horizontal: padding),
            sliver: SliverList.separated(
              itemCount: items.length,
              separatorBuilder: (_, _) => const SizedBox(height: 10),
              itemBuilder: (context, index) {
                final item = items[index];
                return Center(
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(maxWidth: 840),
                    child: _NotificationCard(
                      notification: item,
                      isMutating: isMutating,
                      onMarkRead: item.isRead
                          ? null
                          : () {
                              ref
                                  .read(notificationControllerProvider.notifier)
                                  .markNotificationRead(item.id);
                            },
                    ),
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

  Widget _buildUnreadSummaryHeader(BuildContext context, int unreadCount) {
    final hasUnread = unreadCount > 0;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
      decoration: BoxDecoration(
        color: hasUnread
            ? AppColors.primary.withValues(alpha: 0.08)
            : AppColors.surface,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(
          color: hasUnread
              ? AppColors.primary.withValues(alpha: 0.3)
              : AppColors.border,
        ),
      ),
      child: Row(
        children: [
          Icon(
            hasUnread
                ? Icons.notifications_active_outlined
                : Icons.mark_email_read_outlined,
            size: 20,
            color: hasUnread ? AppColors.primary : AppColors.textSecondary,
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              hasUnread
                  ? 'غير المقروءة: $unreadCount'
                  : 'جميع الإشعارات مقروءة',
              style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                    fontWeight: FontWeight.w700,
                    color:
                        hasUnread ? AppColors.primary : AppColors.textSecondary,
                  ),
            ),
          ),
        ],
      ),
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
                ref.read(notificationControllerProvider.notifier).retry();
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
        ref.read(notificationControllerProvider.notifier).loadNextPage();
      },
      icon: const Icon(Icons.expand_more),
      label: const Text('عرض المزيد'),
    );
  }

  Widget _buildEmptyState(BuildContext context, int unreadCount) {
    return RefreshIndicator(
      onRefresh: () => ref
          .read(notificationControllerProvider.notifier)
          .refreshNotifications(),
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.all(24),
        children: [
          const SizedBox(height: 60),
          const Icon(
            Icons.notifications_none_outlined,
            size: 64,
            color: AppColors.textSecondary,
          ),
          const SizedBox(height: 16),
          Text(
            'لا توجد إشعارات حاليًا',
            textAlign: TextAlign.center,
            style: Theme.of(context).textTheme.titleMedium?.copyWith(
                  fontWeight: FontWeight.w700,
                  color: AppColors.textPrimary,
                ),
          ),
          const SizedBox(height: 8),
          Text(
            'ستظهر هنا تنبيهات الطلبات والعمولات والسحوبات فور توفرها.',
            textAlign: TextAlign.center,
            style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                  color: AppColors.textSecondary,
                ),
          ),
          const SizedBox(height: 20),
          Center(
            child: OutlinedButton.icon(
              onPressed: () {
                ref
                    .read(notificationControllerProvider.notifier)
                    .refreshNotifications();
              },
              icon: const Icon(Icons.refresh),
              label: const Text('تحديث'),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildErrorBanner(String message, NotificationErrorType errorType) {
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
              if (errorType == NotificationErrorType.unauthorized) {
                ref.read(authControllerProvider.notifier).logout();
              } else {
                ref.read(notificationControllerProvider.notifier).retry();
              }
            },
            child: Text(
              errorType == NotificationErrorType.unauthorized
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
    NotificationErrorType errorType,
  ) {
    final icon = switch (errorType) {
      NotificationErrorType.unauthorized => Icons.lock_outline,
      NotificationErrorType.network => Icons.wifi_off_outlined,
      NotificationErrorType.server => Icons.cloud_off_outlined,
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
            if (errorType == NotificationErrorType.unauthorized)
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
                  ref.read(notificationControllerProvider.notifier).retry();
                },
              ),
          ],
        ),
      ),
    );
  }
}

class _NotificationCard extends StatelessWidget {
  final NotificationModel notification;
  final bool isMutating;
  final VoidCallback? onMarkRead;

  const _NotificationCard({
    required this.notification,
    required this.isMutating,
    this.onMarkRead,
  });

  @override
  Widget build(BuildContext context) {
    final isUnread = !notification.isRead;
    final dateText = _formatDateTime(notification.createdAt);

    return Card(
      elevation: 0,
      margin: EdgeInsets.zero,
      color: isUnread
          ? AppColors.primary.withValues(alpha: 0.05)
          : AppColors.surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(14),
        side: BorderSide(
          color: isUnread
              ? AppColors.primary.withValues(alpha: 0.4)
              : AppColors.border,
          width: isUnread ? 1.4 : 1,
        ),
      ),
      child: InkWell(
        borderRadius: BorderRadius.circular(14),
        onTap: isMutating ? null : onMarkRead,
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Container(
                    width: 10,
                    height: 10,
                    margin: const EdgeInsets.only(top: 6),
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      color: isUnread
                          ? AppColors.primary
                          : AppColors.textSecondary.withValues(alpha: 0.3),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Text(
                      notification.title,
                      style: Theme.of(context).textTheme.titleSmall?.copyWith(
                            fontWeight:
                                isUnread ? FontWeight.w800 : FontWeight.w600,
                            color: AppColors.textPrimary,
                          ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Container(
                    padding:
                        const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                    decoration: BoxDecoration(
                      color: isUnread
                          ? AppColors.primary.withValues(alpha: 0.12)
                          : AppColors.border.withValues(alpha: 0.5),
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Text(
                      isUnread ? 'جديد' : 'مقروء',
                      style: TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w700,
                        color: isUnread
                            ? AppColors.primary
                            : AppColors.textSecondary,
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              Padding(
                padding: const EdgeInsets.only(right: 20),
                child: Text(
                  notification.body,
                  style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                        color: AppColors.textSecondary,
                      ),
                ),
              ),
              const SizedBox(height: 10),
              Padding(
                padding: const EdgeInsets.only(right: 20),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(
                      dateText,
                      textDirection: TextDirection.ltr,
                      style: Theme.of(context).textTheme.bodySmall?.copyWith(
                            color: AppColors.textSecondary,
                          ),
                    ),
                    if (isUnread && onMarkRead != null)
                      TextButton.icon(
                        onPressed: isMutating ? null : onMarkRead,
                        icon: const Icon(Icons.done, size: 16),
                        label: const Text('تحديد كمقروء'),
                        style: TextButton.styleFrom(
                          visualDensity: VisualDensity.compact,
                        ),
                      ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  String _formatDateTime(DateTime dt) {
    final local = dt.toLocal();
    final y = local.year.toString().padLeft(4, '0');
    final m = local.month.toString().padLeft(2, '0');
    final d = local.day.toString().padLeft(2, '0');
    final hh = local.hour.toString().padLeft(2, '0');
    final mm = local.minute.toString().padLeft(2, '0');
    return '$y-$m-$d $hh:$mm';
  }
}
