import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/responsive/responsive.dart';
import '../../../../core/theme/app_colors.dart';
import '../../../catalog/presentation/pages/catalog_page.dart';
import '../../../orders/presentation/pages/checkout_page.dart';
import '../../domain/models/cart_item.dart';
import '../controllers/cart_controller.dart';
import '../widgets/cart_item_card.dart';

/// Screen displaying the client-side shopping cart in Referral Shop.
///
/// Features:
/// - Connected directly to [cartControllerProvider].
/// - Comprehensive states: Loading, Error with Retry, Empty State with navigation, Loaded with items.
/// - Responsive layout: 1 column on phones, 2 columns on tablets/desktop.
/// - RTL Arabic layout.
/// - Safe financial representation (no double calculation).
/// - Quantity increment/decrement and item removal.
class CartPage extends ConsumerStatefulWidget {
  const CartPage({super.key});

  @override
  ConsumerState<CartPage> createState() => _CartPageState();
}

class _CartPageState extends ConsumerState<CartPage> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (ref.read(cartControllerProvider) is CartInitial) {
        ref.read(cartControllerProvider.notifier).loadCart();
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final state = ref.watch(cartControllerProvider);

    return Scaffold(
      appBar: AppBar(
        title: const Text('سلة التسوق'),
        centerTitle: true,
        actions: [
          IconButton(
            icon: const Icon(Icons.refresh),
            tooltip: 'تحديث السلة',
            onPressed: () {
              ref.read(cartControllerProvider.notifier).loadCart();
            },
          ),
        ],
      ),
      body: Directionality(
        textDirection: TextDirection.rtl,
        child: _buildBody(state),
      ),
    );
  }

  Widget _buildBody(CartState state) {
    switch (state) {
      case CartInitial():
      case CartLoading():
        return const Center(
          child: CircularProgressIndicator(),
        );

      case CartError(message: final message):
        return _buildErrorState(message);

      case CartLoaded(
          items: final items,
          itemCount: final itemCount,
          totalQuantity: final totalQuantity,
        ):
        if (items.isEmpty) {
          return _buildEmptyState();
        }
        return _buildLoadedContent(items, itemCount, totalQuantity);
    }
  }

  Widget _buildErrorState(String message) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24.0),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Icon(
              Icons.error_outline,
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
                ref.read(cartControllerProvider.notifier).loadCart();
              },
            ),
          ],
        ),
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
              Icons.shopping_cart_outlined,
              size: 72,
              color: AppColors.textDisabled,
            ),
            const SizedBox(height: 18),
            Text(
              'سلتك فارغة',
              style: Theme.of(context).textTheme.titleLarge?.copyWith(
                    fontWeight: FontWeight.w700,
                    color: AppColors.textPrimary,
                  ),
            ),
            const SizedBox(height: 8),
            Text(
              'لم تقم بإضافة أي منتجات إلى السلة بعد.',
              textAlign: TextAlign.center,
              style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                    color: AppColors.textSecondary,
                  ),
            ),
            const SizedBox(height: 24),
            FilledButton.icon(
              icon: const Icon(Icons.storefront_outlined),
              label: const Text('تصفح المنتجات'),
              onPressed: () {
                if (Navigator.of(context).canPop()) {
                  Navigator.of(context).pop();
                } else {
                  Navigator.of(context).pushReplacement(
                    MaterialPageRoute(
                      builder: (_) => const CatalogPage(),
                    ),
                  );
                }
              },
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildLoadedContent(
    List<CartItem> items,
    int itemCount,
    int totalQuantity,
  ) {
    final isPhone = Responsive.isPhone(context);

    if (isPhone) {
      return ListView(
        padding: const EdgeInsets.all(16.0),
        children: [
          ...items.map((item) => _buildItemCard(item)),
          const SizedBox(height: 20),
          _buildSummaryCard(itemCount, totalQuantity),
        ],
      );
    }

    // Wide / Tablet / Desktop layout: 2 Columns
    return Padding(
      padding: const EdgeInsets.all(24.0),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // Items Column
          Expanded(
            flex: 3,
            child: ListView.builder(
              itemCount: items.length,
              itemBuilder: (context, index) {
                return _buildItemCard(items[index]);
              },
            ),
          ),
          const SizedBox(width: 24),
          // Summary Column
          Expanded(
            flex: 2,
            child: SingleChildScrollView(
              child: _buildSummaryCard(itemCount, totalQuantity),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildItemCard(CartItem item) {
    final controller = ref.read(cartControllerProvider.notifier);

    return CartItemCard(
      key: ValueKey(item.productId),
      item: item,
      onIncrement: () {
        controller.updateQuantity(item.productId, item.quantity + 1);
      },
      onDecrement: () {
        if (item.quantity > 1) {
          controller.updateQuantity(item.productId, item.quantity - 1);
        } else {
          controller.removeItem(item.productId);
        }
      },
      onRemove: () {
        controller.removeItem(item.productId);
      },
    );
  }

  Widget _buildSummaryCard(int itemCount, int totalQuantity) {
    return Card(
      elevation: 0,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: const BorderSide(color: AppColors.border, width: 1),
      ),
      color: Colors.white,
      child: Padding(
        padding: const EdgeInsets.all(18.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              'ملخص الطلب',
              style: Theme.of(context).textTheme.titleMedium?.copyWith(
                    fontWeight: FontWeight.w700,
                    color: AppColors.textPrimary,
                  ),
            ),
            const SizedBox(height: 16),
            const Divider(color: AppColors.border, height: 1),
            const SizedBox(height: 16),

            // Item Count
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  'عدد المنتجات',
                  style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                        color: AppColors.textSecondary,
                      ),
                ),
                Text(
                  '$itemCount',
                  style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                        fontWeight: FontWeight.w700,
                        color: AppColors.textPrimary,
                      ),
                ),
              ],
            ),
            const SizedBox(height: 10),

            // Total Quantity
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  'إجمالي الكميات',
                  style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                        color: AppColors.textSecondary,
                      ),
                ),
                Text(
                  '$totalQuantity',
                  style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                        fontWeight: FontWeight.w700,
                        color: AppColors.textPrimary,
                      ),
                ),
              ],
            ),
            const SizedBox(height: 18),

            // Notice Container (Safe pricing note)
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: AppColors.primaryLight.withValues(alpha: 0.3),
                borderRadius: BorderRadius.circular(10),
                border: Border.all(
                  color: AppColors.primary.withValues(alpha: 0.15),
                ),
              ),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Icon(
                    Icons.info_outline,
                    size: 18,
                    color: AppColors.primary,
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      'سيتم تأكيد السعر النهائي عند إتمام الطلب.',
                      style: Theme.of(context).textTheme.bodySmall?.copyWith(
                            color: AppColors.textPrimary,
                            fontWeight: FontWeight.w500,
                            height: 1.4,
                          ),
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 20),

            // Checkout button
            SizedBox(
              height: 48,
              child: FilledButton(
                onPressed: itemCount > 0
                    ? () {
                        Navigator.of(context).push(
                          MaterialPageRoute(
                            builder: (_) => const CheckoutPage(),
                          ),
                        );
                      }
                    : null,
                style: FilledButton.styleFrom(
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(12),
                  ),
                ),
                child: const Text(
                  'متابعة الطلب',
                  style: TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
