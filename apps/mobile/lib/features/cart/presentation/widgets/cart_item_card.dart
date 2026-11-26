import 'package:flutter/material.dart';

import '../../../../core/theme/app_colors.dart';
import '../../../catalog/presentation/widgets/availability_badge.dart';
import '../../../catalog/presentation/widgets/product_image_view.dart';
import '../../domain/models/cart_item.dart';

/// Card widget displaying a single [CartItem] with product snapshot, price, and quantity controls.
///
/// Features:
/// - RTL layout with clean typography.
/// - Thumbnail display via [ProductImageView] with graceful fallback.
/// - Clear availability status indicator.
/// - Quantity controls (+ / −) with semantic labels.
/// - Dedicated delete button with tooltip and Arabic label.
/// - Prevents increasing quantity for unavailable products.
class CartItemCard extends StatelessWidget {
  final CartItem item;
  final VoidCallback? onIncrement;
  final VoidCallback? onDecrement;
  final VoidCallback? onRemove;

  const CartItemCard({
    super.key,
    required this.item,
    this.onIncrement,
    this.onDecrement,
    this.onRemove,
  });

  @override
  Widget build(BuildContext context) {
    final currencyDisplay = item.currency == 'YER' ? 'ر.ي' : item.currency;
    final priceDisplay = '${item.price} $currencyDisplay';

    return Card(
      elevation: 0,
      margin: const EdgeInsets.symmetric(vertical: 6, horizontal: 0),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: const BorderSide(color: AppColors.border, width: 1),
      ),
      color: Colors.white,
      child: Padding(
        padding: const EdgeInsets.all(12.0),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // 1. Product Image Thumbnail
            ClipRRect(
              borderRadius: BorderRadius.circular(12),
              child: SizedBox(
                width: 84,
                height: 84,
                child: ProductImageView(
                  imageUrl: item.image,
                  fit: BoxFit.cover,
                  borderRadius: BorderRadius.circular(12),
                ),
              ),
            ),
            const SizedBox(width: 14),

            // 2. Product Details & Controls
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  // Title and Remove button
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Expanded(
                        child: Text(
                          item.name,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: Theme.of(context).textTheme.titleSmall?.copyWith(
                                fontWeight: FontWeight.w700,
                                color: AppColors.textPrimary,
                                height: 1.3,
                              ),
                        ),
                      ),
                      IconButton(
                        icon: const Icon(
                          Icons.delete_outline,
                          size: 20,
                          color: AppColors.error,
                        ),
                        tooltip: 'حذف المنتج من السلة',
                        onPressed: onRemove,
                        visualDensity: VisualDensity.compact,
                        padding: EdgeInsets.zero,
                        constraints: const BoxConstraints(minWidth: 32, minHeight: 32),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),

                  // Availability Badge
                  AvailabilityBadge(
                    isAvailable: item.isAvailable,
                    isCompact: true,
                  ),

                  if (!item.isAvailable) ...[
                    const SizedBox(height: 4),
                    Text(
                      'هذا المنتج غير متوفر حالياً',
                      style: Theme.of(context).textTheme.bodySmall?.copyWith(
                            color: AppColors.error,
                            fontSize: 11,
                            fontWeight: FontWeight.w600,
                          ),
                    ),
                  ],

                  const SizedBox(height: 10),

                  // Price and Quantity Controls
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      // Exact price string (no floating-point double conversion)
                      Text(
                        priceDisplay,
                        style: const TextStyle(
                          fontSize: 15,
                          fontWeight: FontWeight.w800,
                          color: AppColors.primary,
                        ),
                      ),

                      // Quantity Controls
                      _buildQuantityControls(context),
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

  Widget _buildQuantityControls(BuildContext context) {
    return Container(
      decoration: BoxDecoration(
        color: AppColors.background,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: AppColors.border, width: 1),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          // Decrement / Delete button
          IconButton(
            icon: Icon(
              item.quantity == 1 ? Icons.delete_outline : Icons.remove,
              size: 16,
              color: item.quantity == 1 ? AppColors.error : AppColors.textPrimary,
            ),
            tooltip: item.quantity == 1 ? 'حذف من السلة' : 'تقليل الكمية',
            onPressed: onDecrement,
            visualDensity: VisualDensity.compact,
            padding: const EdgeInsets.all(6),
            constraints: const BoxConstraints(minWidth: 32, minHeight: 32),
          ),

          // Quantity Display
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 8),
            child: Text(
              '${item.quantity}',
              style: const TextStyle(
                fontSize: 14,
                fontWeight: FontWeight.w700,
                color: AppColors.textPrimary,
              ),
            ),
          ),

          // Increment button (disabled if product is unavailable)
          IconButton(
            icon: const Icon(
              Icons.add,
              size: 16,
              color: AppColors.textPrimary,
            ),
            tooltip: item.isAvailable ? 'زيادة الكمية' : 'المنتج غير متاح للزيادة',
            onPressed: item.isAvailable ? onIncrement : null,
            visualDensity: VisualDensity.compact,
            padding: const EdgeInsets.all(6),
            constraints: const BoxConstraints(minWidth: 32, minHeight: 32),
          ),
        ],
      ),
    );
  }
}
