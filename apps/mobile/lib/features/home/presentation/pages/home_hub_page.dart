import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/responsive/responsive.dart';
import '../../../../core/theme/app_colors.dart';
import '../../../auth/data/models/user_model.dart';
import '../../../auth/presentation/controllers/auth_controller.dart';
import '../../../auth/presentation/controllers/auth_state.dart';
import '../../../catalog/presentation/pages/catalog_page.dart';
import '../../../commissions/presentation/pages/commissions_page.dart';
import '../../../notifications/presentation/controllers/notification_controller.dart';
import '../../../notifications/presentation/pages/notifications_page.dart';
import '../../../orders/presentation/pages/orders_list_page.dart';
import '../../../referrals/presentation/pages/referral_downline_page.dart';
import '../../../wallet/presentation/pages/wallet_page.dart';
import '../../../withdrawals/presentation/pages/withdrawals_page.dart';

/// Authenticated Home & Profile Hub replacing the temporary placeholder screen.
///
/// Displays non-sensitive account details (`phoneNumberE164`, `status`,
/// `referralCode`) and routes to existing feature pages without duplicating
/// business or authentication logic.
class HomeHubPage extends ConsumerWidget {
  final UserModel? user;

  const HomeHubPage({
    super.key,
    this.user,
  });

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final authState = ref.watch(authControllerProvider);
    final unreadCount = ref.watch(notificationControllerProvider).unreadCount;

    final UserModel? resolvedUser = switch (authState) {
      Authenticated(:final user) => user,
      _ => user,
    };

    return Scaffold(
      appBar: AppBar(
        title: const Text('الرئيسية'),
        centerTitle: true,
        actions: [
          if (resolvedUser != null)
            IconButton(
              tooltip: 'الإشعارات',
              icon: unreadCount > 0
                  ? Badge.count(
                      count: unreadCount,
                      child: const Icon(Icons.notifications_outlined),
                    )
                  : const Icon(Icons.notifications_outlined),
              onPressed: () {
                Navigator.of(context).push(
                  MaterialPageRoute(
                    builder: (_) => const NotificationsPage(),
                  ),
                );
              },
            ),
          if (resolvedUser != null)
            IconButton(
              tooltip: 'تحديث البيانات',
              icon: const Icon(Icons.refresh),
              onPressed: () {
                ref.read(authControllerProvider.notifier).getCurrentUser();
              },
            ),
          IconButton(
            tooltip: 'تسجيل الخروج',
            icon: const Icon(Icons.logout),
            onPressed: () {
              ref.read(authControllerProvider.notifier).logout();
            },
          ),
        ],
      ),
      body: Directionality(
        textDirection: TextDirection.rtl,
        child: _buildBody(context, ref, authState, resolvedUser),
      ),
    );
  }

  Widget _buildBody(
    BuildContext context,
    WidgetRef ref,
    AuthState authState,
    UserModel? resolvedUser,
  ) {
    if (resolvedUser == null) {
      return switch (authState) {
        AuthError(:final message) => _buildErrorState(context, ref, message),
        _ => const Center(child: CircularProgressIndicator()),
      };
    }

    if (authState is AuthError) {
      return Column(
        children: [
          _buildErrorBanner(context, ref, authState.message),
          Expanded(child: _buildHubContent(context, ref, resolvedUser)),
        ],
      );
    }

    return _buildHubContent(context, ref, resolvedUser);
  }

  Widget _buildHubContent(
    BuildContext context,
    WidgetRef ref,
    UserModel account,
  ) {
    final unreadCount = ref.watch(notificationControllerProvider).unreadCount;
    final navItems = <_HubDestination>[
      _HubDestination(
        title: 'المنتجات',
        subtitle: 'تصفح الكتالوج وإضافة الطلبات',
        icon: Icons.storefront_outlined,
        color: AppColors.primary,
        pageBuilder: () => const CatalogPage(),
      ),
      _HubDestination(
        title: 'طلباتي',
        subtitle: 'متابعة حالة طلباتك السابقة',
        icon: Icons.receipt_long_outlined,
        color: AppColors.info,
        pageBuilder: () => const OrdersListPage(),
      ),
      _HubDestination(
        title: 'المحفظة',
        subtitle: 'الرصيد المتاح وسجل الحركات',
        icon: Icons.account_balance_wallet_outlined,
        color: AppColors.success,
        pageBuilder: () => const WalletPage(),
      ),
      _HubDestination(
        title: 'العمولات',
        subtitle: 'متابعة عمولات الإحالة وحالتها',
        icon: Icons.monetization_on_outlined,
        color: AppColors.warning,
        pageBuilder: () => const CommissionsPage(),
      ),
      _HubDestination(
        title: 'السحوبات',
        subtitle: 'طلبات السحب وإنشاء طلب جديد',
        icon: Icons.payments_outlined,
        color: AppColors.primaryDark,
        pageBuilder: () => const WithdrawalsPage(),
      ),
      _HubDestination(
        title: 'شبكة الإحالات',
        subtitle: 'فريقك عبر 3 مستويات',
        icon: Icons.groups_outlined,
        color: AppColors.info,
        pageBuilder: () => const ReferralDownlinePage(),
      ),
      _HubDestination(
        title: 'الإشعارات',
        subtitle: 'تنبيهات الطلبات والعمولات والسحوبات',
        icon: Icons.notifications_outlined,
        color: AppColors.primary,
        badgeCount: unreadCount > 0 ? unreadCount : null,
        pageBuilder: () => const NotificationsPage(),
      ),
    ];

    final width = MediaQuery.sizeOf(context).width;
    final int columns;
    if (width >= AppBreakpoints.expanded) {
      columns = 3;
    } else if (width >= AppBreakpoints.compact) {
      columns = 2;
    } else {
      columns = 1;
    }

    return RefreshIndicator(
      onRefresh: () =>
          ref.read(authControllerProvider.notifier).getCurrentUser(),
      child: SingleChildScrollView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: EdgeInsets.all(width >= AppBreakpoints.medium ? 24 : 16),
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 1040),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                _buildAccountHeaderCard(context, account),
                const SizedBox(height: 20),
                Text(
                  'الأقسام الرئيسية',
                  style: Theme.of(context).textTheme.titleMedium?.copyWith(
                        fontWeight: FontWeight.w700,
                        color: AppColors.textPrimary,
                      ),
                ),
                const SizedBox(height: 12),
                LayoutBuilder(
                  builder: (context, constraints) {
                    const spacing = 12.0;
                    final itemWidth = columns == 1
                        ? constraints.maxWidth
                        : (constraints.maxWidth - spacing * (columns - 1)) /
                            columns;

                    return Wrap(
                      spacing: spacing,
                      runSpacing: spacing,
                      children: navItems
                          .map(
                            (item) => SizedBox(
                              width: itemWidth,
                              child: _HubNavigationCard(
                                destination: item,
                                onTap: () {
                                  Navigator.of(context).push(
                                    MaterialPageRoute(
                                      builder: (_) => item.pageBuilder(),
                                    ),
                                  );
                                },
                              ),
                            ),
                          )
                          .toList(),
                    );
                  },
                ),
                const SizedBox(height: 24),
                OutlinedButton.icon(
                  icon: const Icon(Icons.logout),
                  label: const Text('تسجيل الخروج'),
                  style: OutlinedButton.styleFrom(
                    foregroundColor: AppColors.error,
                    side: const BorderSide(color: AppColors.error),
                    minimumSize: const Size.fromHeight(48),
                  ),
                  onPressed: () {
                    ref.read(authControllerProvider.notifier).logout();
                  },
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildAccountHeaderCard(BuildContext context, UserModel account) {
    final (statusLabel, statusColor) = _statusPresentation(account.status);

    return Card(
      elevation: 0,
      margin: EdgeInsets.zero,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(18),
        side: const BorderSide(color: AppColors.border),
      ),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                Container(
                  width: 48,
                  height: 48,
                  decoration: BoxDecoration(
                    color: AppColors.primaryLight,
                    borderRadius: BorderRadius.circular(14),
                  ),
                  child: const Icon(
                    Icons.person_outline,
                    color: AppColors.primary,
                    size: 26,
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'حسابي',
                        style: Theme.of(context).textTheme.titleMedium?.copyWith(
                              fontWeight: FontWeight.w700,
                              color: AppColors.textPrimary,
                            ),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        account.phoneNumberE164,
                        textDirection: TextDirection.ltr,
                        style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                              color: AppColors.textSecondary,
                              fontWeight: FontWeight.w600,
                            ),
                      ),
                    ],
                  ),
                ),
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 10,
                    vertical: 5,
                  ),
                  decoration: BoxDecoration(
                    color: statusColor.withValues(alpha: 0.12),
                    borderRadius: BorderRadius.circular(20),
                    border: Border.all(
                      color: statusColor.withValues(alpha: 0.35),
                    ),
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
            const SizedBox(height: 14),
            const Divider(height: 1),
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
              decoration: BoxDecoration(
                color: AppColors.background,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: AppColors.border),
              ),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'كود الإحالة الخاص بك',
                          style:
                              Theme.of(context).textTheme.bodySmall?.copyWith(
                                    color: AppColors.textSecondary,
                                  ),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          account.referralCode,
                          textDirection: TextDirection.ltr,
                          style:
                              Theme.of(context).textTheme.titleMedium?.copyWith(
                                    fontWeight: FontWeight.w800,
                                    color: AppColors.primaryDark,
                                    letterSpacing: 0.8,
                                  ),
                        ),
                      ],
                    ),
                  ),
                  FilledButton.tonalIcon(
                    key: const ValueKey('copy_referral_code_button'),
                    icon: const Icon(Icons.copy_outlined, size: 18),
                    label: const Text('نسخ'),
                    style: FilledButton.styleFrom(
                      minimumSize: const Size(0, 40),
                    ),
                    onPressed: () async {
                      await Clipboard.setData(
                        ClipboardData(text: account.referralCode),
                      );
                      if (!context.mounted) return;
                      ScaffoldMessenger.of(context).showSnackBar(
                        const SnackBar(
                          content: Text('تم نسخ كود الإحالة'),
                          backgroundColor: AppColors.success,
                        ),
                      );
                    },
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  (String, Color) _statusPresentation(String status) {
    return switch (status.trim().toLowerCase()) {
      'active' => ('نشط', AppColors.success),
      'suspended' => ('موقوف', AppColors.error),
      'pending' => ('قيد التفعيل', AppColors.warning),
      _ => (status, AppColors.textSecondary),
    };
  }

  Widget _buildErrorBanner(
    BuildContext context,
    WidgetRef ref,
    String message,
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
              ref.read(authControllerProvider.notifier).getCurrentUser();
            },
            child: const Text('إعادة المحاولة'),
          ),
        ],
      ),
    );
  }

  Widget _buildErrorState(
    BuildContext context,
    WidgetRef ref,
    String message,
  ) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Icon(
              Icons.cloud_off_outlined,
              size: 64,
              color: AppColors.error,
            ),
            const SizedBox(height: 16),
            Text(
              message,
              textAlign: TextAlign.center,
              style: Theme.of(context).textTheme.bodyLarge?.copyWith(
                    color: AppColors.textPrimary,
                  ),
            ),
            const SizedBox(height: 24),
            FilledButton.icon(
              icon: const Icon(Icons.refresh),
              label: const Text('إعادة المحاولة'),
              onPressed: () {
                ref.read(authControllerProvider.notifier).bootstrap();
              },
            ),
            const SizedBox(height: 10),
            TextButton(
              onPressed: () {
                ref.read(authControllerProvider.notifier).logout();
              },
              child: const Text('الذهاب لتسجيل الدخول'),
            ),
          ],
        ),
      ),
    );
  }
}

class _HubDestination {
  final String title;
  final String subtitle;
  final IconData icon;
  final Color color;
  final int? badgeCount;
  final Widget Function() pageBuilder;

  const _HubDestination({
    required this.title,
    required this.subtitle,
    required this.icon,
    required this.color,
    this.badgeCount,
    required this.pageBuilder,
  });
}

class _HubNavigationCard extends StatelessWidget {
  final _HubDestination destination;
  final VoidCallback onTap;

  const _HubNavigationCard({
    required this.destination,
    required this.onTap,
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
      child: InkWell(
        borderRadius: BorderRadius.circular(14),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Row(
            children: [
              Container(
                width: 44,
                height: 44,
                decoration: BoxDecoration(
                  color: destination.color.withValues(alpha: 0.12),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Icon(
                  destination.icon,
                  color: destination.color,
                  size: 22,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      destination.title,
                      style: Theme.of(context).textTheme.titleSmall?.copyWith(
                            fontWeight: FontWeight.w700,
                            color: AppColors.textPrimary,
                          ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      destination.subtitle,
                      style: Theme.of(context).textTheme.bodySmall?.copyWith(
                            color: AppColors.textSecondary,
                          ),
                    ),
                  ],
                ),
              ),
              if (destination.badgeCount != null &&
                  destination.badgeCount! > 0) ...[
                Container(
                  padding:
                      const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                  decoration: BoxDecoration(
                    color: AppColors.primary,
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Text(
                    '${destination.badgeCount}',
                    style: const TextStyle(
                      color: Colors.white,
                      fontSize: 12,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
                const SizedBox(width: 6),
              ],
              const Icon(
                Icons.chevron_right,
                color: AppColors.textSecondary,
              ),
            ],
          ),
        ),
      ),
    );
  }
}
