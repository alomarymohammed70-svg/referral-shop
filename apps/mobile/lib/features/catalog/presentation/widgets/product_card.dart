import 'package:flutter/material.dart';

import '../../../../core/theme/app_colors.dart';
import '../../data/models/product_model.dart';
import 'availability_badge.dart';
import 'product_image_view.dart';

/// Card displaying product preview in the catalog grid.
///
/// Complies with Referral Shop design language and displays:
/// - Primary image (or fallback icon)
/// - Product name
/// - Current price and currency (safely handling null prices)
/// - Availability status badge
class ProductCard extends StatelessWidget {
  final ProductModel product;
  final VoidCallback? onTap;
  final VoidCallback? onAddToCart;

  const ProductCard({
    super.key,
    required this.product,
    this.onTap,
    this.onAddToCart,
  });

  @override
  Widget build(BuildContext context) {
    final primaryImg = product.primaryImage;
    final price = product.currentPrice;

    final String priceText;
    final bool hasPrice = price != null;
    if (hasPrice) {
      final currencyDisplay = price.currency == 'YER' ? 'ر.ي' : price.currency;
      priceText = '${price.amount} $currencyDisplay';
    } else {
      priceText = 'السعر غير محدد';
    }

    return Card(
      elevation: 0,
      clipBehavior: Clip.antiAlias,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: const BorderSide(color: AppColors.border, width: 1),
      ),
      color: Colors.white,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            // 1. Primary Image with availability badge overlay
            Expanded(
              flex: 5,
              child: Stack(
                fit: StackFit.expand,
                children: [
                  ProductImageView(
                    imageUrl: primaryImg?.resolvedImageUrl,
                    fit: BoxFit.cover,
                    borderRadius: const BorderRadius.vertical(top: Radius.circular(16)),
                  ),
                  Positioned(
                    top: 8,
                    left: 8,
                    child: AvailabilityBadge(
                      isAvailable: product.isAvailable,
                      isCompact: true,
                    ),
                  ),
                ],
              ),
            ),

            // 2. Details section
            Expanded(
              flex: 4,
              child: Padding(
                padding: const EdgeInsets.all(12.0),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    // Product Name
                    Text(
                      product.name,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: Theme.of(context).textTheme.titleMedium?.copyWith(
                            fontWeight: FontWeight.w700,
                            color: AppColors.textPrimary,
                            height: 1.25,
                          ),
                    ),

                    // Price & Currency & Add to Cart
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      crossAxisAlignment: CrossAxisAlignment.center,
                      children: [
                        Flexible(
                          child: Text(
                            priceText,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              fontSize: hasPrice ? 14 : 12,
                              fontWeight: FontWeight.w700,
                              color: hasPrice ? AppColors.primary : AppColors.textSecondary,
                            ),
                          ),
                        ),
                        IconButton(
                          icon: const Icon(Icons.add_shopping_cart, size: 20),
                          tooltip: product.isAvailable ? 'إضافة إلى السلة' : 'المنتج غير متوفر',
                          onPressed: product.isAvailable ? onAddToCart : null,
                          visualDensity: VisualDensity.compact,
                          padding: EdgeInsets.zero,
                          constraints: const BoxConstraints(minWidth: 32, minHeight: 32),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
