import 'package:flutter/material.dart';

import '../../../../core/theme/app_colors.dart';

/// A widget that safely displays a product image or an elegant fallback placeholder.
///
/// Handles:
/// - Null or empty storage keys/URLs.
/// - Network images with loading and error states.
/// - Hostile/offline/test environments without crashing.
class ProductImageView extends StatelessWidget {
  final String? imageUrl;
  final double? width;
  final double? height;
  final BoxFit fit;
  final BorderRadius? borderRadius;
  final IconData placeholderIcon;

  const ProductImageView({
    super.key,
    required this.imageUrl,
    this.width,
    this.height,
    this.fit = BoxFit.cover,
    this.borderRadius,
    this.placeholderIcon = Icons.shopping_bag_outlined,
  });

  @override
  Widget build(BuildContext context) {
    final effectiveBorderRadius = borderRadius ?? BorderRadius.circular(12);

    final url = imageUrl?.trim();
    final bool isNetworkUrl =
        url != null && (url.startsWith('http://') || url.startsWith('https://'));

    Widget content;

    if (isNetworkUrl) {
      content = Image.network(
        url,
        width: width,
        height: height,
        fit: fit,
        loadingBuilder: (context, child, loadingProgress) {
          if (loadingProgress == null) return child;
          return _buildLoadingPlaceholder();
        },
        errorBuilder: (context, error, stackTrace) {
          return _buildFallbackPlaceholder();
        },
      );
    } else {
      content = _buildFallbackPlaceholder();
    }

    return ClipRRect(
      borderRadius: effectiveBorderRadius,
      child: content,
    );
  }

  Widget _buildLoadingPlaceholder() {
    return Container(
      width: width,
      height: height,
      color: AppColors.background,
      child: const Center(
        child: SizedBox(
          width: 24,
          height: 24,
          child: CircularProgressIndicator(strokeWidth: 2),
        ),
      ),
    );
  }

  Widget _buildFallbackPlaceholder() {
    return Container(
      width: width,
      height: height,
      color: AppColors.background,
      child: Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(
              placeholderIcon,
              size: (height != null && height! < 100) ? 28 : 40,
              color: AppColors.textDisabled,
            ),
          ],
        ),
      ),
    );
  }
}
