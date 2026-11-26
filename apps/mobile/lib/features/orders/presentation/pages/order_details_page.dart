import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/responsive/responsive.dart';
import '../../../../core/theme/app_colors.dart';
import '../../data/models/order_item_model.dart';
import '../../data/models/order_model.dart';
import '../controllers/order_details_controller.dart';
import '../state/order_details_state.dart';
import '../widgets/order_status_badge.dart';

/// Screen displaying the comprehensive details of an individual order.
///
/// Features:
/// - Connected directly to [orderDetailsControllerProvider].
/// - Displays historical snapshots strictly from [OrderModel] (e.g. [customerNameSnapshot], [productNameSnapshot]).
/// - Zero financial recalculation or binary double conversions.
/// - Full Material 3 and RTL Arabic support.
/// - Responsive single-column (phone) and two-column (tablet/desktop) layouts.
/// - Graceful handling of Loading, Not Found (404), Error, and Success states.
class OrderDetailsPage extends ConsumerStatefulWidget {
  final String orderId;

  const OrderDetailsPage({
    super.key,
    required this.orderId,
  });

  @override
  ConsumerState<OrderDetailsPage> createState() => _OrderDetailsPageState();
}

class _OrderDetailsPageState extends ConsumerState<OrderDetailsPage> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      ref
          .read(orderDetailsControllerProvider.notifier)
          .loadOrder(widget.orderId);
    });
  }

  @override
  void didUpdateWidget(covariant OrderDetailsPage oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.orderId != widget.orderId) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        ref
            .read(orderDetailsControllerProvider.notifier)
            .loadOrder(widget.orderId);
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = ref.watch(orderDetailsControllerProvider);

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(
        title: const Text('تفاصيل الطلب'),
        centerTitle: true,
        actions: [
          IconButton(
            tooltip: 'تحديث',
            icon: const Icon(Icons.refresh),
            onPressed: () {
              ref.read(orderDetailsControllerProvider.notifier).refresh();
            },
          ),
        ],
      ),
      body: switch (state) {
        OrderDetailsInitial() => const Center(
            child: CircularProgressIndicator(),
          ),
        OrderDetailsLoading() => const Center(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                CircularProgressIndicator(),
                SizedBox(height: 16),
                Text(
                  'جاري تحميل تفاصيل الطلب...',
                  style: TextStyle(
                    color: AppColors.textSecondary,
                    fontSize: 14,
                  ),
                ),
              ],
            ),
          ),
        OrderDetailsNotFound(:final message) => _buildNotFoundView(message),
        OrderDetailsError(:final message, :final errorType) =>
          _buildErrorView(message, errorType),
        OrderDetailsSuccess(:final order) => _buildSuccessView(order),
      },
    );
  }

  // ---------------------------------------------------------------------------
  // Not Found (404) View
  // ---------------------------------------------------------------------------

  Widget _buildNotFoundView(String message) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24.0),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Icon(
              Icons.search_off_outlined,
              size: 64,
              color: AppColors.textDisabled,
            ),
            const SizedBox(height: 16),
            Text(
              'الطلب غير موجود',
              style: Theme.of(context).textTheme.titleLarge?.copyWith(
                    fontWeight: FontWeight.w700,
                    color: AppColors.textPrimary,
                  ),
            ),
            const SizedBox(height: 8),
            Text(
              message.isNotEmpty ? message : 'الطلب غير موجود أو لم يعد متاحاً.',
              textAlign: TextAlign.center,
              style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                    color: AppColors.textSecondary,
                  ),
            ),
            const SizedBox(height: 24),
            OutlinedButton.icon(
              icon: const Icon(Icons.arrow_back),
              label: const Text('العودة'),
              style: OutlinedButton.styleFrom(
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(12),
                ),
              ),
              onPressed: () => Navigator.of(context).maybePop(),
            ),
          ],
        ),
      ),
    );
  }

  // ---------------------------------------------------------------------------
  // Error View
  // ---------------------------------------------------------------------------

  Widget _buildErrorView(String message, OrderDetailsErrorType errorType) {
    final (icon, defaultTitle) = switch (errorType) {
      OrderDetailsErrorType.unauthorized => (
          Icons.lock_outline,
          'انتهت الجلسة أو يلزم تسجيل الدخول لعرض تفاصيل الطلب.',
        ),
      OrderDetailsErrorType.network => (
          Icons.wifi_off_outlined,
          'تعذر الاتصال بالخادم. يرجى التحقق من اتصالك بالإنترنت.',
        ),
      OrderDetailsErrorType.server => (
          Icons.cloud_off_outlined,
          'حدث خطأ في الخادم. يرجى المحاولة لاحقاً.',
        ),
      OrderDetailsErrorType.validation => (
          Icons.error_outline,
          'بيانات الطلب غير صالحة.',
        ),
      OrderDetailsErrorType.conflict => (
          Icons.warning_amber_outlined,
          'حدث تعارض أثناء معالجة الطلب.',
        ),
      OrderDetailsErrorType.unknown => (
          Icons.error_outline,
          'حدث خطأ غير متوقع أثناء استرجاع تفاصيل الطلب.',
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
                ref.read(orderDetailsControllerProvider.notifier).retry();
              },
            ),
          ],
        ),
      ),
    );
  }

  // ---------------------------------------------------------------------------
  // Success View (Responsive)
  // ---------------------------------------------------------------------------

  Widget _buildSuccessView(OrderModel order) {
    final isPhone = Responsive.isPhone(context);

    if (isPhone) {
      return ListView(
        padding: const EdgeInsets.all(16.0),
        children: [
          _buildHeaderCard(order),
          if (_hasRejectionReason(order)) ...[
            const SizedBox(height: 12),
            _buildRejectionCard(order),
          ],
          if (_hasCancellationReason(order)) ...[
            const SizedBox(height: 12),
            _buildCancellationCard(order),
          ],
          if (_hasCustomerSnapshot(order)) ...[
            const SizedBox(height: 12),
            _buildCustomerSnapshotCard(order),
          ],
          const SizedBox(height: 16),
          _buildItemsSection(order),
          const SizedBox(height: 16),
          _buildFinancialSummaryCard(order),
        ],
      );
    }

    // Tablet / Desktop layout: 2 columns
    return Center(
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 1200),
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24.0),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Main Column: Order Items
              Expanded(
                flex: 3,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    _buildItemsSection(order),
                  ],
                ),
              ),
              const SizedBox(width: 24),
              // Side Column: Order Info, Customer Snapshot, Reasons, Financial Summary
              Expanded(
                flex: 2,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    _buildHeaderCard(order),
                    if (_hasRejectionReason(order)) ...[
                      const SizedBox(height: 12),
                      _buildRejectionCard(order),
                    ],
                    if (_hasCancellationReason(order)) ...[
                      const SizedBox(height: 12),
                      _buildCancellationCard(order),
                    ],
                    if (_hasCustomerSnapshot(order)) ...[
                      const SizedBox(height: 12),
                      _buildCustomerSnapshotCard(order),
                    ],
                    const SizedBox(height: 16),
                    _buildFinancialSummaryCard(order),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  // ---------------------------------------------------------------------------
  // Component Builders
  // ---------------------------------------------------------------------------

  Widget _buildHeaderCard(OrderModel order) {
    return Card(
      elevation: 0,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: const BorderSide(color: AppColors.border, width: 1),
      ),
      color: Colors.white,
      child: Padding(
        padding: const EdgeInsets.all(16.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    order.orderNumber,
                    style: Theme.of(context).textTheme.titleLarge?.copyWith(
                          fontWeight: FontWeight.w800,
                          color: AppColors.textPrimary,
                        ),
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
                const SizedBox(width: 8),
                OrderStatusBadge(status: order.status),
              ],
            ),
            const SizedBox(height: 12),
            const Divider(color: AppColors.border, height: 1),
            const SizedBox(height: 12),
            Row(
              children: [
                const Icon(
                  Icons.calendar_today_outlined,
                  size: 16,
                  color: AppColors.textSecondary,
                ),
                const SizedBox(width: 6),
                Expanded(
                  child: Text(
                    'تاريخ الطلب: ${_formatDate(order.createdAt)}',
                    style: Theme.of(context).textTheme.bodySmall?.copyWith(
                          color: AppColors.textSecondary,
                        ),
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildRejectionCard(OrderModel order) {
    return Card(
      elevation: 0,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: BorderSide(
          color: AppColors.error.withValues(alpha: 0.3),
          width: 1,
        ),
      ),
      color: AppColors.error.withValues(alpha: 0.06),
      child: Padding(
        padding: const EdgeInsets.all(16.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                const Icon(
                  Icons.cancel_outlined,
                  color: AppColors.error,
                  size: 20,
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'سبب الرفض:',
                    style: Theme.of(context).textTheme.titleSmall?.copyWith(
                          fontWeight: FontWeight.w700,
                          color: AppColors.error,
                        ),
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 8),
            Text(
              order.rejectionReason!,
              style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                    color: AppColors.textPrimary,
                    height: 1.4,
                  ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildCancellationCard(OrderModel order) {
    return Card(
      elevation: 0,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: BorderSide(
          color: AppColors.warning.withValues(alpha: 0.4),
          width: 1,
        ),
      ),
      color: AppColors.warning.withValues(alpha: 0.08),
      child: Padding(
        padding: const EdgeInsets.all(16.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                const Icon(
                  Icons.block_outlined,
                  color: AppColors.warning,
                  size: 20,
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'سبب الإلغاء:',
                    style: Theme.of(context).textTheme.titleSmall?.copyWith(
                          fontWeight: FontWeight.w700,
                          color: AppColors.warning,
                        ),
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 8),
            Text(
              order.cancellationReason!,
              style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                    color: AppColors.textPrimary,
                    height: 1.4,
                  ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildCustomerSnapshotCard(OrderModel order) {
    return Card(
      elevation: 0,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: const BorderSide(color: AppColors.border, width: 1),
      ),
      color: Colors.white,
      child: Padding(
        padding: const EdgeInsets.all(16.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                const Icon(
                  Icons.badge_outlined,
                  size: 20,
                  color: AppColors.primary,
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'بيانات العميل وقت إنشاء الطلب',
                    style: Theme.of(context).textTheme.titleSmall?.copyWith(
                          fontWeight: FontWeight.w700,
                          color: AppColors.textPrimary,
                        ),
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            const Divider(color: AppColors.border, height: 1),
            const SizedBox(height: 12),
            if (order.customerNameSnapshot != null &&
                order.customerNameSnapshot!.trim().isNotEmpty) ...[
              _buildInfoRow(
                icon: Icons.person_outline,
                label: 'الاسم:',
                value: order.customerNameSnapshot!,
              ),
              const SizedBox(height: 8),
            ],
            if (order.customerPhoneSnapshot != null &&
                order.customerPhoneSnapshot!.trim().isNotEmpty) ...[
              _buildInfoRow(
                icon: Icons.phone_outlined,
                label: 'رقم الهاتف:',
                value: order.customerPhoneSnapshot!,
              ),
              const SizedBox(height: 8),
            ],
            if (order.customerAddressSnapshot != null &&
                order.customerAddressSnapshot!.trim().isNotEmpty) ...[
              _buildInfoRow(
                icon: Icons.location_on_outlined,
                label: 'العنوان:',
                value: order.customerAddressSnapshot!,
              ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _buildInfoRow({
    required IconData icon,
    required String label,
    required String value,
  }) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Icon(icon, size: 16, color: AppColors.textSecondary),
        const SizedBox(width: 6),
        Text(
          label,
          style: Theme.of(context).textTheme.bodySmall?.copyWith(
                fontWeight: FontWeight.w600,
                color: AppColors.textSecondary,
              ),
        ),
        const SizedBox(width: 6),
        Expanded(
          child: Text(
            value,
            style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                  color: AppColors.textPrimary,
                ),
          ),
        ),
      ],
    );
  }

  Widget _buildItemsSection(OrderModel order) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            const Icon(
              Icons.shopping_bag_outlined,
              size: 20,
              color: AppColors.primary,
            ),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                'عناصر الطلب (${order.items.length})',
                style: Theme.of(context).textTheme.titleMedium?.copyWith(
                      fontWeight: FontWeight.w700,
                      color: AppColors.textPrimary,
                    ),
                overflow: TextOverflow.ellipsis,
              ),
            ),
          ],
        ),
        const SizedBox(height: 12),
        ...order.items.map((item) => Padding(
              padding: const EdgeInsets.only(bottom: 12.0),
              child: _buildOrderItemCard(item, order.currency),
            )),
      ],
    );
  }

  Widget _buildOrderItemCard(OrderItemModel item, String currency) {
    return Card(
      elevation: 0,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: const BorderSide(color: AppColors.border, width: 1),
      ),
      color: Colors.white,
      child: Padding(
        padding: const EdgeInsets.all(16.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            // Product Name (historical snapshot)
            Text(
              item.productNameSnapshot,
              style: Theme.of(context).textTheme.titleSmall?.copyWith(
                    fontWeight: FontWeight.w700,
                    color: AppColors.textPrimary,
                  ),
            ),
            const SizedBox(height: 10),
            const Divider(color: AppColors.border, height: 1),
            const SizedBox(height: 10),

            // Metadata: Quantity & Unit Price
            Wrap(
              alignment: WrapAlignment.spaceBetween,
              crossAxisAlignment: WrapCrossAlignment.center,
              spacing: 8,
              runSpacing: 4,
              children: [
                Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const Icon(
                      Icons.numbers,
                      size: 14,
                      color: AppColors.textSecondary,
                    ),
                    const SizedBox(width: 4),
                    Text(
                      'الكمية: ${item.quantity}',
                      style: Theme.of(context).textTheme.bodySmall?.copyWith(
                            color: AppColors.textSecondary,
                          ),
                    ),
                  ],
                ),
                Text(
                  'سعر الوحدة: ${item.unitPriceSnapshot} $currency',
                  style: Theme.of(context).textTheme.bodySmall?.copyWith(
                        color: AppColors.textSecondary,
                      ),
                ),
              ],
            ),
            const SizedBox(height: 8),

            // Line Total
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Expanded(
                  child: Text(
                    'إجمالي العنصر:',
                    style: Theme.of(context).textTheme.bodySmall?.copyWith(
                          fontWeight: FontWeight.w600,
                          color: AppColors.textPrimary,
                        ),
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
                const SizedBox(width: 8),
                Flexible(
                  child: Text(
                    '${item.lineTotal} $currency',
                    style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                          fontWeight: FontWeight.w700,
                          color: AppColors.primary,
                        ),
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildFinancialSummaryCard(OrderModel order) {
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
            Row(
              children: [
                const Icon(
                  Icons.receipt_outlined,
                  size: 20,
                  color: AppColors.primary,
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'الملخص المالي',
                    style: Theme.of(context).textTheme.titleMedium?.copyWith(
                          fontWeight: FontWeight.w700,
                          color: AppColors.textPrimary,
                        ),
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 14),
            const Divider(color: AppColors.border, height: 1),
            const SizedBox(height: 12),

            // Subtotal
            _buildFinancialRow(
              label: 'المجموع الفرعي:',
              value: '${order.subtotal} ${order.currency}',
            ),
            const SizedBox(height: 10),

            // Discount
            _buildFinancialRow(
              label: 'الخصم:',
              value: '${order.discountAmount} ${order.currency}',
              valueColor: AppColors.success,
            ),
            const SizedBox(height: 10),

            // Shipping
            _buildFinancialRow(
              label: 'تكلفة الشحن:',
              value: '${order.shippingAmount} ${order.currency}',
            ),
            const SizedBox(height: 14),
            const Divider(color: AppColors.border, height: 1),
            const SizedBox(height: 14),

            // Total Amount
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Expanded(
                  child: Text(
                    'الإجمالي النهائي:',
                    style: Theme.of(context).textTheme.titleSmall?.copyWith(
                          fontWeight: FontWeight.w800,
                          color: AppColors.textPrimary,
                        ),
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
                Flexible(
                  child: Text(
                    '${order.totalAmount} ${order.currency}',
                    style: Theme.of(context).textTheme.titleLarge?.copyWith(
                          fontWeight: FontWeight.w900,
                          color: AppColors.primary,
                        ),
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildFinancialRow({
    required String label,
    required String value,
    Color? valueColor,
  }) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Text(
          label,
          style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                color: AppColors.textSecondary,
              ),
        ),
        const SizedBox(width: 8),
        Flexible(
          child: Text(
            value,
            style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                  fontWeight: FontWeight.w600,
                  color: valueColor ?? AppColors.textPrimary,
                ),
            overflow: TextOverflow.ellipsis,
          ),
        ),
      ],
    );
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  bool _hasRejectionReason(OrderModel order) {
    return order.status == OrderStatus.rejected &&
        order.rejectionReason != null &&
        order.rejectionReason!.trim().isNotEmpty;
  }

  bool _hasCancellationReason(OrderModel order) {
    return order.status == OrderStatus.cancelled &&
        order.cancellationReason != null &&
        order.cancellationReason!.trim().isNotEmpty;
  }

  bool _hasCustomerSnapshot(OrderModel order) {
    return (order.customerNameSnapshot != null &&
            order.customerNameSnapshot!.trim().isNotEmpty) ||
        (order.customerPhoneSnapshot != null &&
            order.customerPhoneSnapshot!.trim().isNotEmpty) ||
        (order.customerAddressSnapshot != null &&
            order.customerAddressSnapshot!.trim().isNotEmpty);
  }

  String _formatDate(DateTime date) {
    final year = date.year;
    final month = date.month.toString().padLeft(2, '0');
    final day = date.day.toString().padLeft(2, '0');
    final hour = date.hour.toString().padLeft(2, '0');
    final minute = date.minute.toString().padLeft(2, '0');
    return '$year/$month/$day $hour:$minute';
  }
}
