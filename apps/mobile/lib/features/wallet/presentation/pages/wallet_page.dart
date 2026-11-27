import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/responsive/responsive.dart';
import '../../../../core/theme/app_colors.dart';
import '../../../auth/presentation/controllers/auth_controller.dart';
import '../../../commissions/presentation/pages/commissions_page.dart';
import '../../data/models/ledger_entry_model.dart';
import '../../data/models/wallet_balance_model.dart';
import '../controllers/wallet_controller.dart';
import '../state/wallet_state.dart';
import '../widgets/ledger_entry_card.dart';

/// Wallet & Ledger screen displaying server-authoritative balances and transactions.
class WalletPage extends ConsumerStatefulWidget {
  const WalletPage({super.key});

  @override
  ConsumerState<WalletPage> createState() => _WalletPageState();
}

class _WalletPageState extends ConsumerState<WalletPage> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      if (ref.read(walletControllerProvider) is WalletInitial) {
        ref.read(walletControllerProvider.notifier).loadWallet();
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final state = ref.watch(walletControllerProvider);

    return Scaffold(
      appBar: AppBar(
        title: const Text('المحفظة'),
        centerTitle: true,
        actions: [
          IconButton(
            tooltip: 'تحديث',
            icon: const Icon(Icons.refresh),
            onPressed: () {
              ref.read(walletControllerProvider.notifier).refresh();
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

  Widget _buildBody(BuildContext context, WalletState state) {
    switch (state) {
      case WalletInitial():
      case WalletLoading(isRefreshing: false):
        return const Center(
          child: CircularProgressIndicator(),
        );

      case WalletError(
          message: final message,
          errorType: final errorType,
          previousWallet: final previousWallet,
          previousTransactions: final previousTransactions,
        ):
        if (previousWallet != null) {
          return Column(
            children: [
              _buildErrorBanner(message, errorType),
              Expanded(
                child: _buildContent(
                  context,
                  wallet: previousWallet,
                  transactions: previousTransactions ?? const [],
                  isRefreshing: false,
                ),
              ),
            ],
          );
        }
        return _buildErrorState(message, errorType);

      case WalletEmpty(wallet: final wallet):
        return _buildContent(
          context,
          wallet: wallet,
          transactions: const [],
          isRefreshing: false,
        );

      case WalletLoaded(wallet: final wallet, transactions: final transactions):
        return _buildContent(
          context,
          wallet: wallet,
          transactions: transactions,
          isRefreshing: false,
        );

      case WalletLoading(
          isRefreshing: true,
          previousWallet: final previousWallet,
          previousTransactions: final previousTransactions,
        ):
        if (previousWallet != null) {
          return _buildContent(
            context,
            wallet: previousWallet,
            transactions: previousTransactions ?? const [],
            isRefreshing: true,
          );
        }
        return const Center(
          child: CircularProgressIndicator(),
        );
    }
  }

  Widget _buildContent(
    BuildContext context, {
    required WalletBalanceModel wallet,
    required List<LedgerEntryModel> transactions,
    required bool isRefreshing,
  }) {
    final width = MediaQuery.sizeOf(context).width;
    final isExpanded = width >= AppBreakpoints.medium;

    return Column(
      children: [
        if (isRefreshing) const LinearProgressIndicator(minHeight: 2),
        Expanded(
          child: RefreshIndicator(
            onRefresh: () =>
                ref.read(walletControllerProvider.notifier).refresh(),
            child: isExpanded
                ? SingleChildScrollView(
                    physics: const AlwaysScrollableScrollPhysics(),
                    padding: const EdgeInsets.all(24),
                    child: Center(
                      child: ConstrainedBox(
                        constraints: const BoxConstraints(maxWidth: 1120),
                        child: Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Expanded(
                              flex: 4,
                              child: _buildBalanceSection(context, wallet),
                            ),
                            const SizedBox(width: 24),
                            Expanded(
                              flex: 6,
                              child: _buildTransactionsSection(
                                context,
                                transactions,
                                isTwoColumn: false,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  )
                : SingleChildScrollView(
                    physics: const AlwaysScrollableScrollPhysics(),
                    padding: const EdgeInsets.all(16),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        _buildBalanceSection(context, wallet),
                        const SizedBox(height: 20),
                        _buildTransactionsSection(
                          context,
                          transactions,
                          isTwoColumn: width >= AppBreakpoints.compact,
                        ),
                      ],
                    ),
                  ),
          ),
        ),
      ],
    );
  }

  Widget _buildBalanceSection(
    BuildContext context,
    WalletBalanceModel wallet,
  ) {
    final reconciledColor =
        wallet.reconciled ? AppColors.success : AppColors.warning;
    final reconciledLabel = wallet.reconciled ? 'متطابق' : 'غير متطابق';

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Card(
          elevation: 0,
          margin: EdgeInsets.zero,
          color: AppColors.primary,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(18),
          ),
          child: Padding(
            padding: const EdgeInsets.all(20),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'الرصيد المتاح',
                  style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                        color: Colors.white.withValues(alpha: 0.85),
                        fontWeight: FontWeight.w600,
                      ),
                ),
                const SizedBox(height: 8),
                Text(
                  '${wallet.availableBalance} ${wallet.currency}',
                  textDirection: TextDirection.ltr,
                  style: Theme.of(context).textTheme.headlineMedium?.copyWith(
                        color: Colors.white,
                        fontWeight: FontWeight.w800,
                      ),
                ),
                const SizedBox(height: 16),
                SizedBox(
                  width: double.infinity,
                  child: OutlinedButton.icon(
                    icon: const Icon(Icons.monetization_on_outlined),
                    label: const Text('سجل العمولات'),
                    style: OutlinedButton.styleFrom(
                      foregroundColor: Colors.white,
                      side: BorderSide(
                        color: Colors.white.withValues(alpha: 0.5),
                      ),
                    ),
                    onPressed: () {
                      Navigator.of(context).push(
                        MaterialPageRoute(
                          builder: (_) => const CommissionsPage(),
                        ),
                      );
                    },
                  ),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 12),
        Card(
          elevation: 0,
          margin: EdgeInsets.zero,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(14),
            side: const BorderSide(color: AppColors.border),
          ),
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        'معلومات المطابقة',
                        style: Theme.of(context).textTheme.titleSmall?.copyWith(
                              fontWeight: FontWeight.w700,
                              color: AppColors.textPrimary,
                            ),
                      ),
                    ),
                    TextButton.icon(
                      key: const ValueKey('wallet_reconcile_button'),
                      icon: const Icon(Icons.sync_outlined, size: 16),
                      label: const Text('مطابقة الرصيد'),
                      style: TextButton.styleFrom(
                        minimumSize: const Size(0, 36),
                        padding: const EdgeInsets.symmetric(horizontal: 8),
                      ),
                      onPressed: () {
                        ref.read(walletControllerProvider.notifier).reconcile();
                      },
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(
                      'الرصيد المشتق من الدفتر',
                      style: Theme.of(context).textTheme.bodySmall?.copyWith(
                            color: AppColors.textSecondary,
                          ),
                    ),
                    Text(
                      '${wallet.ledgerDerivedBalance} ${wallet.currency}',
                      textDirection: TextDirection.ltr,
                      style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                            fontWeight: FontWeight.w700,
                            color: AppColors.textPrimary,
                          ),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(
                      'حالة المطابقة',
                      style: Theme.of(context).textTheme.bodySmall?.copyWith(
                            color: AppColors.textSecondary,
                          ),
                    ),
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 10,
                        vertical: 4,
                      ),
                      decoration: BoxDecoration(
                        color: reconciledColor.withValues(alpha: 0.1),
                        borderRadius: BorderRadius.circular(20),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(
                            wallet.reconciled
                                ? Icons.verified_outlined
                                : Icons.warning_amber_rounded,
                            size: 14,
                            color: reconciledColor,
                          ),
                          const SizedBox(width: 4),
                          Text(
                            reconciledLabel,
                            style: TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w700,
                              color: reconciledColor,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildTransactionsSection(
    BuildContext context,
    List<LedgerEntryModel> transactions, {
    required bool isTwoColumn,
  }) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          'سجل الحركات المالية',
          style: Theme.of(context).textTheme.titleMedium?.copyWith(
                fontWeight: FontWeight.w700,
                color: AppColors.textPrimary,
              ),
        ),
        const SizedBox(height: 12),
        if (transactions.isEmpty)
          Card(
            elevation: 0,
            margin: EdgeInsets.zero,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(14),
              side: const BorderSide(color: AppColors.border),
            ),
            child: Padding(
              padding: const EdgeInsets.symmetric(vertical: 32, horizontal: 16),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Icon(
                    Icons.receipt_long_outlined,
                    size: 48,
                    color: AppColors.textDisabled,
                  ),
                  const SizedBox(height: 12),
                  Text(
                    'لا توجد حركات مالية حتى الآن',
                    textAlign: TextAlign.center,
                    style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                          color: AppColors.textSecondary,
                          fontWeight: FontWeight.w600,
                        ),
                  ),
                ],
              ),
            ),
          )
        else if (isTwoColumn)
          LayoutBuilder(
            builder: (context, constraints) {
              const spacing = 12.0;
              final itemWidth = (constraints.maxWidth - spacing) / 2;
              return Wrap(
                spacing: spacing,
                runSpacing: spacing,
                children: transactions
                    .map(
                      (entry) => SizedBox(
                        width: itemWidth,
                        child: LedgerEntryCard(entry: entry),
                      ),
                    )
                    .toList(),
              );
            },
          )
        else
          ListView.separated(
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            itemCount: transactions.length,
            separatorBuilder: (_, _) => const SizedBox(height: 10),
            itemBuilder: (_, index) =>
                LedgerEntryCard(entry: transactions[index]),
          ),
      ],
    );
  }

  Widget _buildErrorBanner(String message, WalletErrorType errorType) {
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
              if (errorType == WalletErrorType.unauthorized) {
                ref.read(authControllerProvider.notifier).logout();
              } else {
                ref.read(walletControllerProvider.notifier).retry();
              }
            },
            child: Text(
              errorType == WalletErrorType.unauthorized
                  ? 'تسجيل الدخول'
                  : 'إعادة المحاولة',
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildErrorState(String message, WalletErrorType errorType) {
    final icon = switch (errorType) {
      WalletErrorType.unauthorized => Icons.lock_outline,
      WalletErrorType.network => Icons.wifi_off_outlined,
      WalletErrorType.server => Icons.cloud_off_outlined,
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
            if (errorType == WalletErrorType.unauthorized)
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
                  ref.read(walletControllerProvider.notifier).retry();
                },
              ),
          ],
        ),
      ),
    );
  }
}
