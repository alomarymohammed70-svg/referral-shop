import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/responsive/responsive.dart';
import '../../../../core/theme/app_colors.dart';
import '../../../catalog/presentation/pages/catalog_page.dart';
import '../../data/models/order_model.dart';
import '../controllers/orders_list_controller.dart';
import '../state/orders_list_state.dart';
import '../widgets/order_card.dart';
import 'order_details_page.dart';

/// Screen displaying the user's order history ("طلباتي") in Referral Shop.
///
/// Features:
/// - Connected directly to [ordersListControllerProvider].
/// - Comprehensive states: Loading, Error with Retry, Empty State with navigation, Loaded with items.
/// - RTL Arabic layout.
/// - Responsive grid/list (1 column on phone, 2-3 columns on tablet/desktop).
/// - Safe financial representation: displays `totalAmount` directly from [OrderModel].
/// - Pull-to-refresh preserving previous items during reload.
/// - Testable [onOrderTap] callback allowing navigation abstraction to Order Details.
class OrdersListPage extends ConsumerStatefulWidget {
  final void Function(OrderModel order)? onOrderTap;

  const OrdersListPage({
    super.key,
    this.onOrderTap,
  });

  @override
  ConsumerState<OrdersListPage> createState() => _OrdersListPageState();
}

class _OrdersListPageState extends ConsumerState<OrdersListPage> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (ref.read(ordersListControllerProvider) is OrdersListInitial) {
        ref.read(ordersListControllerProvider.notifier).loadOrders();
      }
    });
  }

  void _handleOrderTap(OrderModel order) {
    if (widget.onOrderTap != null) {
      widget.onOrderTap!(order);
    } else {
      Navigator.of(context).push(
        MaterialPageRoute(
          builder: (_) => OrderDetailsPage(orderId: order.id),
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = ref.watch(ordersListControllerProvider);

    return Scaffold(
      appBar: AppBar(
        title: const Text('طلباتي'),
        centerTitle: true,
        actions: [
          IconButton(
            tooltip: 'تحديث',
            icon: const Icon(Icons.refresh),
            onPressed: () {
              ref.read(ordersListControllerProvider.notifier).refresh();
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

  Widget _buildBody(BuildContext context, OrdersListState state) {
    switch (state) {
      case OrdersListInitial():
      case OrdersListLoading(isRefreshing: false):
        return const Center(
          child: CircularProgressIndicator(),
        );

      case OrdersListError(
          message: final message,
          errorType: final errorType,
          previousOrders: final previousOrders,
        ):
        if (previousOrders != null && previousOrders.isNotEmpty) {
          return Column(
            children: [
              _buildErrorBanner(message, errorType),
              Expanded(child: _buildOrdersList(context, previousOrders)),
            ],
          );
        }
        return _buildErrorState(message, errorType);

      case OrdersListEmpty():
        return _buildEmptyState();

      case OrdersListLoaded(orders: final orders):
        if (orders.isEmpty) {
          return _buildEmptyState();
        }
        return _buildOrdersList(context, orders);

      case OrdersListLoading(
          isRefreshing: true,
          previousOrders: final previousOrders,
        ):
        if (previousOrders != null && previousOrders.isNotEmpty) {
          return _buildOrdersList(context, previousOrders);
        }
        return const Center(
          child: CircularProgressIndicator(),
        );
    }
  }

  Widget _buildErrorState(String message, OrdersListErrorType errorType) {
    final (icon, defaultTitle) = switch (errorType) {
      OrdersListErrorType.unauthorized => (
          Icons.lock_outline,
          'انتهت الجلسة أو يلزم تسجيل الدخول لعرض الطلبات.',
        ),
      OrdersListErrorType.network => (
          Icons.wifi_off_outlined,
          'تعذر الاتصال بالخادم. يرجى التحقق من اتصالك بالإنترنت.',
        ),
      OrdersListErrorType.server => (
          Icons.cloud_off_outlined,
          'حدث خطأ في الخادم. يرجى المحاولة لاحقاً.',
        ),
      OrdersListErrorType.notFound => (
          Icons.search_off_outlined,
          'لم يتم العثور على أي طلبات.',
        ),
      _ => (
          Icons.error_outline,
          'حدث خطأ غير متوقع. يرجى المحاولة لاحقاً.',
        ),
    };

    final displayMessage = message.isNotEmpty ? message : defaultTitle;

    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24.0),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(
              icon,
              size: 64,
              color: AppColors.error,
            ),
            const SizedBox(height: 16),
            Text(
              displayMessage,
              textAlign: TextAlign.center,
              style: Theme.of(context).textTheme.bodyLarge?.copyWith(
                    color: AppColors.textPrimary,
                  ),
            ),
            const SizedBox(height: 24),
            FilledButton.icon(
              icon: const Icon(Icons.refresh),
              label: const Text('إعادة المحاولة'),
              style: FilledButton.styleFrom(
                backgroundColor: AppColors.primary,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(12),
                ),
              ),
              onPressed: () {
                ref.read(ordersListControllerProvider.notifier).retry();
              },
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildErrorBanner(String message, OrdersListErrorType errorType) {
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
              ref.read(ordersListControllerProvider.notifier).retry();
            },
            child: const Text('إعادة المحاولة'),
          ),
        ],
      ),
    );
  }

  Widget _buildEmptyState() {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24.0),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Icon(
              Icons.receipt_long_outlined,
              size: 64,
              color: AppColors.textDisabled,
            ),
            const SizedBox(height: 16),
            Text(
              'لا توجد طلبات سابقة',
              style: Theme.of(context).textTheme.titleLarge?.copyWith(
                    fontWeight: FontWeight.w700,
                    color: AppColors.textPrimary,
                  ),
            ),
            const SizedBox(height: 8),
            Text(
              'لم تقم بإنشاء أي طلبات حتى الآن. تصفح المنتجات وأضف ما يعجبك إلى السلة!',
              textAlign: TextAlign.center,
              style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                    color: AppColors.textSecondary,
                  ),
            ),
            const SizedBox(height: 24),
            FilledButton.icon(
              icon: const Icon(Icons.storefront_outlined),
              label: const Text('تصفح المنتجات'),
              style: FilledButton.styleFrom(
                backgroundColor: AppColors.primary,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(12),
                ),
              ),
              onPressed: () {
                Navigator.of(context).push(
                  MaterialPageRoute(
                    builder: (_) => const CatalogPage(),
                  ),
                );
              },
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildOrdersList(BuildContext context, List<OrderModel> orders) {
    final isPhone = Responsive.isPhone(context);
    final isDesktop = Responsive.isDesktop(context);

    return RefreshIndicator(
      onRefresh: () => ref.read(ordersListControllerProvider.notifier).refresh(),
      child: isPhone
          ? ListView.separated(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: const EdgeInsets.all(16.0),
              itemCount: orders.length,
              separatorBuilder: (context, index) => const SizedBox(height: 12),
              itemBuilder: (context, index) {
                final order = orders[index];
                return OrderCard(
                  order: order,
                  onTap: () => _handleOrderTap(order),
                );
              },
            )
          : Center(
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 1200),
                child: GridView.builder(
                  physics: const AlwaysScrollableScrollPhysics(),
                  padding: const EdgeInsets.all(24.0),
                  gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                    crossAxisCount: isDesktop ? 3 : 2,
                    crossAxisSpacing: 16,
                    mainAxisSpacing: 16,
                    mainAxisExtent: 165,
                  ),
                  itemCount: orders.length,
                  itemBuilder: (context, index) {
                    final order = orders[index];
                    return OrderCard(
                      order: order,
                      onTap: () => _handleOrderTap(order),
                    );
                  },
                ),
              ),
            ),
    );
  }
}
