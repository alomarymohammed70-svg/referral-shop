import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/responsive/responsive.dart';
import '../../../../core/theme/app_colors.dart';
import '../../../cart/domain/models/cart_item.dart';
import '../../../cart/presentation/controllers/cart_controller.dart';
import '../../../catalog/presentation/pages/catalog_page.dart';
import '../../../catalog/presentation/widgets/product_image_view.dart';
import '../../data/models/order_model.dart';
import '../controllers/checkout_controller.dart';

/// Screen managing order confirmation and placement (Checkout).
///
/// Features:
/// - Material 3 with Arabic RTL directionality.
/// - Responsive layout (Single column on phones, 2 columns on tablets/desktop).
/// - Displays cart items snapshot (name, image, quantity, price, currency YER).
/// - Shows indicative summary note reminding that final total is server-calculated.
/// - Blocks duplicate submissions while [CheckoutLoading] is active.
/// - Displays categorized error banners with an idempotency-safe Retry button.
/// - Upon success: displays verified server [orderNumber], status PENDING, and [totalAmount].
/// - Clears the local cart strictly and only AFTER successful order creation.
class CheckoutPage extends ConsumerStatefulWidget {
  const CheckoutPage({super.key});

  @override
  ConsumerState<CheckoutPage> createState() => _CheckoutPageState();
}

class _CheckoutPageState extends ConsumerState<CheckoutPage> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      // Ensure cart is loaded if not already initialized
      if (ref.read(cartControllerProvider) is CartInitial) {
        ref.read(cartControllerProvider.notifier).loadCart();
      }
      // If previous order completed, reset controller so a new checkout session starts fresh
      if (ref.read(checkoutControllerProvider) is CheckoutSuccess) {
        ref.read(checkoutControllerProvider.notifier).reset();
      }
    });
  }

  void _submitOrder(List<CartItem> items) {
    ref.read(checkoutControllerProvider.notifier).submitOrder(cartItems: items);
  }

  @override
  Widget build(BuildContext context) {
    // Listen for transition to CheckoutSuccess: clear cart only after server confirmation
    ref.listen<CheckoutState>(checkoutControllerProvider, (previous, next) {
      if (next is CheckoutSuccess && previous is! CheckoutSuccess) {
        ref.read(cartControllerProvider.notifier).clearCart();
      }
    });

    final cartState = ref.watch(cartControllerProvider);
    final checkoutState = ref.watch(checkoutControllerProvider);

    return Scaffold(
      appBar: AppBar(
        title: const Text('تأكيد الطلب'),
        centerTitle: true,
      ),
      body: Directionality(
        textDirection: TextDirection.rtl,
        child: _buildBody(context, cartState, checkoutState),
      ),
    );
  }

  Widget _buildBody(
    BuildContext context,
    CartState cartState,
    CheckoutState checkoutState,
  ) {
    // If order successfully placed, display the server-verified success view
    if (checkoutState is CheckoutSuccess) {
      return _buildSuccessView(context, checkoutState.order);
    }

    final items = cartState.items;

    // Empty cart guard
    if (items.isEmpty) {
      return _buildEmptyCartView(context);
    }

    final isPhone = Responsive.isPhone(context);

    if (isPhone) {
      return ListView(
        padding: const EdgeInsets.all(16.0),
        children: [
          _buildItemsSectionHeader(items.length),
          const SizedBox(height: 12),
          ...items.map((item) => _buildOrderItemCard(item)),
          const SizedBox(height: 16),
          _buildOrderSummaryCard(items),
          if (checkoutState is CheckoutError) ...[
            const SizedBox(height: 16),
            _buildErrorBanner(checkoutState, items),
          ],
          const SizedBox(height: 24),
          _buildSubmitButton(checkoutState, items),
          const SizedBox(height: 16),
        ],
      );
    }

    // Wide / Tablet layout: 2 Columns
    return Padding(
      padding: const EdgeInsets.all(24.0),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // Items Column
          Expanded(
            flex: 3,
            child: ListView(
              children: [
                _buildItemsSectionHeader(items.length),
                const SizedBox(height: 12),
                ...items.map((item) => _buildOrderItemCard(item)),
              ],
            ),
          ),
          const SizedBox(width: 24),
          // Summary and Actions Column
          Expanded(
            flex: 2,
            child: SingleChildScrollView(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  _buildOrderSummaryCard(items),
                  if (checkoutState is CheckoutError) ...[
                    const SizedBox(height: 16),
                    _buildErrorBanner(checkoutState, items),
                  ],
                  const SizedBox(height: 24),
                  _buildSubmitButton(checkoutState, items),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildItemsSectionHeader(int count) {
    return Row(
      children: [
        const Icon(Icons.shopping_bag_outlined, color: AppColors.primary, size: 20),
        const SizedBox(width: 8),
        Text(
          'المنتجات في الطلب ($count)',
          style: Theme.of(context).textTheme.titleMedium?.copyWith(
                fontWeight: FontWeight.w700,
                color: AppColors.textPrimary,
              ),
        ),
      ],
    );
  }

  Widget _buildOrderItemCard(CartItem item) {
    return Card(
      margin: const EdgeInsets.only(bottom: 12.0),
      elevation: 0,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(14),
        side: const BorderSide(color: AppColors.border, width: 1),
      ),
      color: Colors.white,
      child: Padding(
        padding: const EdgeInsets.all(12.0),
        child: Row(
          children: [
            // Product image
            ProductImageView(
              imageUrl: item.product.image,
              width: 64,
              height: 64,
              borderRadius: BorderRadius.circular(10),
            ),
            const SizedBox(width: 14),
            // Details
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    item.product.name,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: Theme.of(context).textTheme.titleSmall?.copyWith(
                          fontWeight: FontWeight.w700,
                          color: AppColors.textPrimary,
                        ),
                  ),
                  const SizedBox(height: 6),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(
                        'الكمية: ${item.quantity}',
                        style: Theme.of(context).textTheme.bodySmall?.copyWith(
                              color: AppColors.textSecondary,
                              fontWeight: FontWeight.w600,
                            ),
                      ),
                      Text(
                        '${item.product.price} ${item.product.currency}',
                        style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                              fontWeight: FontWeight.w700,
                              color: AppColors.primary,
                            ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildOrderSummaryCard(List<CartItem> items) {
    final totalUnits = items.fold<int>(0, (sum, item) => sum + item.quantity);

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
            const SizedBox(height: 14),
            const Divider(color: AppColors.border, height: 1),
            const SizedBox(height: 14),
            _buildSummaryRow('عدد المنتجات المختلفة', '${items.length}'),
            const SizedBox(height: 10),
            _buildSummaryRow('إجمالي الوحدات', '$totalUnits وحدة'),
            const SizedBox(height: 10),
            _buildSummaryRow('العملة المعتمدة', 'YER (ريال يمني)'),
            const SizedBox(height: 16),
            // Server calculation disclosure note
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: AppColors.primaryLight.withValues(alpha: 0.35),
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
                      'يتم احتساب السعر الإجمالي النهائي وتأكيد توفر المخزون مباشرة من الخادم عند تأكيد الطلب.',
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
          ],
        ),
      ),
    );
  }

  Widget _buildSummaryRow(String label, String value) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Expanded(
          child: Text(
            label,
            style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                  color: AppColors.textSecondary,
                ),
          ),
        ),
        const SizedBox(width: 8),
        Text(
          value,
          style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                fontWeight: FontWeight.w700,
                color: AppColors.textPrimary,
              ),
        ),
      ],
    );
  }

  Widget _buildErrorBanner(CheckoutError error, List<CartItem> items) {
    IconData iconData = Icons.error_outline;
    if (error.errorType == CheckoutErrorType.network) {
      iconData = Icons.wifi_off_outlined;
    } else if (error.errorType == CheckoutErrorType.unauthorized) {
      iconData = Icons.lock_outline;
    } else if (error.errorType == CheckoutErrorType.conflict) {
      iconData = Icons.sync_problem_outlined;
    }

    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: AppColors.error.withValues(alpha: 0.08),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(
          color: AppColors.error.withValues(alpha: 0.3),
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Icon(iconData, color: AppColors.error, size: 22),
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  error.message,
                  style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                        color: AppColors.error,
                        fontWeight: FontWeight.w600,
                        height: 1.4,
                      ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Align(
            alignment: Alignment.centerLeft,
            child: TextButton.icon(
              icon: const Icon(Icons.refresh, size: 18),
              label: const Text('إعادة المحاولة'),
              style: TextButton.styleFrom(
                foregroundColor: AppColors.error,
              ),
              onPressed: () => _submitOrder(items),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildSubmitButton(CheckoutState state, List<CartItem> items) {
    final isLoading = state.isLoading;

    return SizedBox(
      height: 52,
      child: FilledButton.icon(
        // Disable button completely while loading to prevent duplicate submissions
        onPressed: isLoading ? null : () => _submitOrder(items),
        icon: isLoading
            ? const SizedBox(
                width: 20,
                height: 20,
                child: CircularProgressIndicator(
                  strokeWidth: 2.5,
                  valueColor: AlwaysStoppedAnimation<Color>(Colors.white),
                ),
              )
            : const Icon(Icons.check_circle_outline),
        label: Text(
          isLoading ? 'جاري إرسال الطلب...' : 'تأكيد الطلب',
          style: const TextStyle(
            fontSize: 16,
            fontWeight: FontWeight.w700,
          ),
        ),
        style: FilledButton.styleFrom(
          backgroundColor: AppColors.primary,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(14),
          ),
        ),
      ),
    );
  }

  Widget _buildSuccessView(BuildContext context, OrderModel order) {
    return Center(
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(24.0),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.center,
          children: [
            // Success Icon
            Container(
              width: 90,
              height: 90,
              decoration: BoxDecoration(
                color: AppColors.success.withValues(alpha: 0.12),
                shape: BoxShape.circle,
              ),
              child: const Icon(
                Icons.check_circle,
                size: 56,
                color: AppColors.success,
              ),
            ),
            const SizedBox(height: 20),
            Text(
              'تم إنشاء الطلب بنجاح!',
              style: Theme.of(context).textTheme.headlineSmall?.copyWith(
                    fontWeight: FontWeight.w800,
                    color: AppColors.textPrimary,
                  ),
            ),
            const SizedBox(height: 8),
            Text(
              'تم استلام طلبك وتأكيد الأسعار رسمياً من الخادم.',
              textAlign: TextAlign.center,
              style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                    color: AppColors.textSecondary,
                  ),
            ),
            const SizedBox(height: 24),

            // Order Confirmation Card
            Card(
              elevation: 0,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(16),
                side: const BorderSide(color: AppColors.border, width: 1),
              ),
              color: Colors.white,
              child: Padding(
                padding: const EdgeInsets.all(20.0),
                child: Column(
                  children: [
                    _buildSuccessInfoRow('رقم الطلب', order.orderNumber, isHighlight: true),
                    const Divider(color: AppColors.border, height: 24),
                    _buildSuccessInfoRow('حالة الطلب', 'قيد الانتظار (${order.status.toBackendString()})'),
                    const Divider(color: AppColors.border, height: 24),
                    _buildSuccessInfoRow(
                      'الإجمالي النهائي (الخادم)',
                      '${order.totalAmount} ${order.currency}',
                      isBold: true,
                    ),
                    const Divider(color: AppColors.border, height: 24),
                    _buildSuccessInfoRow('عدد المنتجات', '${order.items.length} منتج'),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 32),

            // Navigation Button
            SizedBox(
              width: double.infinity,
              height: 50,
              child: FilledButton.icon(
                icon: const Icon(Icons.storefront_outlined),
                label: const Text('العودة لتصفح المنتجات'),
                style: FilledButton.styleFrom(
                  backgroundColor: AppColors.primary,
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(14),
                  ),
                ),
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
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildSuccessInfoRow(String label, String value, {bool isHighlight = false, bool isBold = false}) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Expanded(
          child: Text(
            label,
            style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                  color: AppColors.textSecondary,
                ),
          ),
        ),
        const SizedBox(width: 8),
        Text(
          value,
          style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                fontWeight: isBold || isHighlight ? FontWeight.w800 : FontWeight.w600,
                color: isHighlight
                    ? AppColors.primary
                    : isBold
                        ? AppColors.success
                        : AppColors.textPrimary,
                fontSize: isBold ? 16 : 14,
              ),
        ),
      ],
    );
  }

  Widget _buildEmptyCartView(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24.0),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Icon(
              Icons.remove_shopping_cart_outlined,
              size: 64,
              color: AppColors.textDisabled,
            ),
            const SizedBox(height: 16),
            Text(
              'السلة فارغة',
              style: Theme.of(context).textTheme.titleLarge?.copyWith(
                    fontWeight: FontWeight.w700,
                    color: AppColors.textPrimary,
                  ),
            ),
            const SizedBox(height: 8),
            Text(
              'لا يمكن إتمام الطلب لأن سلة التسوق فارغة.',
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
}
