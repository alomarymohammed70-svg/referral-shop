import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/responsive/responsive.dart';
import '../../../../core/theme/app_colors.dart';
import '../../../cart/presentation/controllers/cart_controller.dart';
import '../../../cart/presentation/pages/cart_page.dart';
import '../../data/models/product_model.dart';
import '../controllers/product_details_controller.dart';
import '../state/product_details_state.dart';
import '../widgets/availability_badge.dart';
import '../widgets/product_image_view.dart';

/// Screen displaying comprehensive details of a single product.
///
/// Fetches the fresh product details from `GET /api/products/:id` via [ProductDetailsController].
/// Safely handles missing images, null prices, and missing descriptions.
class ProductDetailsPage extends ConsumerStatefulWidget {
  final String productId;
  final ProductModel? initialProduct;

  const ProductDetailsPage({
    super.key,
    required this.productId,
    this.initialProduct,
  });

  @override
  ConsumerState<ProductDetailsPage> createState() => _ProductDetailsPageState();
}

class _ProductDetailsPageState extends ConsumerState<ProductDetailsPage> {
  int _selectedImageIndex = 0;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      ref
          .read(productDetailsControllerProvider.notifier)
          .loadProduct(widget.productId);
    });
  }

  @override
  Widget build(BuildContext context) {
    final state = ref.watch(productDetailsControllerProvider);
    final cartState = ref.watch(cartControllerProvider);

    return Scaffold(
      appBar: AppBar(
        title: const Text('تفاصيل المنتج'),
        centerTitle: true,
        actions: [
          IconButton(
            tooltip: 'السلة',
            icon: Badge(
              isLabelVisible: cartState.hasItems,
              label: Text('${cartState.totalQuantity}'),
              child: const Icon(Icons.shopping_cart_outlined),
            ),
            onPressed: () {
              Navigator.of(context).push(
                MaterialPageRoute(
                  builder: (_) => const CartPage(),
                ),
              );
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

  Widget _buildBody(ProductDetailsState state) {
    switch (state) {
      case ProductDetailsInitial():
      case ProductDetailsLoading():
        // If initial product was provided (e.g. from catalog card), show it immediately
        if (widget.initialProduct != null) {
          return _buildProductContent(widget.initialProduct!);
        }
        return const Center(
          child: CircularProgressIndicator(),
        );

      case ProductDetailsError(message: final message):
        return _buildErrorView(message);

      case ProductDetailsSuccess(product: final product):
        return _buildProductContent(product);
    }
  }

  Widget _buildErrorView(String message) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24.0),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Icon(
              Icons.error_outline,
              size: 56,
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
                ref
                    .read(productDetailsControllerProvider.notifier)
                    .loadProduct(widget.productId);
              },
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildProductContent(ProductModel product) {
    final isTabletOrDesktop = !Responsive.isPhone(context);

    final images = product.images;
    final selectedImage = images.isNotEmpty && _selectedImageIndex < images.length
        ? images[_selectedImageIndex]
        : product.primaryImage;

    final price = product.currentPrice;
    final String priceText;
    final bool hasPrice = price != null;
    if (hasPrice) {
      final currency = price.currency == 'YER' ? 'ر.ي' : price.currency;
      priceText = '${price.amount} $currency';
    } else {
      priceText = 'السعر غير محدد';
    }

    return LayoutBuilder(
      builder: (context, constraints) {
        final content = SingleChildScrollView(
          padding: const EdgeInsets.all(20.0),
          child: isTabletOrDesktop
              ? _buildWideLayout(
                  context,
                  product,
                  selectedImage?.resolvedImageUrl,
                  priceText,
                  hasPrice,
                )
              : _buildNarrowLayout(
                  context,
                  product,
                  selectedImage?.resolvedImageUrl,
                  priceText,
                  hasPrice,
                ),
        );

        return Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 1000),
            child: content,
          ),
        );
      },
    );
  }

  Widget _buildNarrowLayout(
    BuildContext context,
    ProductModel product,
    String? currentImageKey,
    String priceText,
    bool hasPrice,
  ) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        // Main Image
        Container(
          height: 280,
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(20),
            border: Border.all(color: AppColors.border),
          ),
          child: ProductImageView(
            imageUrl: currentImageKey,
            fit: BoxFit.contain,
            borderRadius: BorderRadius.circular(20),
          ),
        ),

        // Thumbnails if multiple images
        if (product.images.length > 1) ...[
          const SizedBox(height: 12),
          _buildThumbnails(product.images),
        ],

        const SizedBox(height: 20),

        // Title and Availability Badge
        Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Expanded(
              child: Text(
                product.name,
                style: Theme.of(context).textTheme.headlineSmall?.copyWith(
                      fontWeight: FontWeight.w700,
                      color: AppColors.textPrimary,
                    ),
              ),
            ),
            const SizedBox(width: 12),
            AvailabilityBadge(isAvailable: product.isAvailable),
          ],
        ),

        const SizedBox(height: 16),

        // Price Card
        _buildPriceCard(priceText, hasPrice),

        const SizedBox(height: 20),

        // Description Card
        _buildDescriptionCard(product.description),

        const SizedBox(height: 24),

        // Add to Cart Button
        _buildAddToCartButton(context, product),
      ],
    );
  }

  Widget _buildWideLayout(
    BuildContext context,
    ProductModel product,
    String? currentImageKey,
    String priceText,
    bool hasPrice,
  ) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        // Left Column: Gallery
        Expanded(
          flex: 5,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Container(
                height: 380,
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(20),
                  border: Border.all(color: AppColors.border),
                ),
                child: ProductImageView(
                  imageUrl: currentImageKey,
                  fit: BoxFit.contain,
                  borderRadius: BorderRadius.circular(20),
                ),
              ),
              if (product.images.length > 1) ...[
                const SizedBox(height: 16),
                _buildThumbnails(product.images),
              ],
            ],
          ),
        ),

        const SizedBox(width: 28),

        // Right Column: Details
        Expanded(
          flex: 6,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Expanded(
                    child: Text(
                      product.name,
                      style: Theme.of(context).textTheme.headlineMedium?.copyWith(
                            fontWeight: FontWeight.w700,
                            color: AppColors.textPrimary,
                          ),
                    ),
                  ),
                  const SizedBox(width: 12),
                  AvailabilityBadge(isAvailable: product.isAvailable),
                ],
              ),
              const SizedBox(height: 20),
              _buildPriceCard(priceText, hasPrice),
              const SizedBox(height: 24),
              _buildDescriptionCard(product.description),
              const SizedBox(height: 24),
              _buildAddToCartButton(context, product),
            ],
          ),
        ),
      ],
    );
  }

  Widget _buildAddToCartButton(BuildContext context, ProductModel product) {
    return SizedBox(
      height: 48,
      width: double.infinity,
      child: FilledButton.icon(
        icon: const Icon(Icons.add_shopping_cart),
        label: Text(
          product.isAvailable ? 'إضافة إلى السلة' : 'المنتج غير متوفر حالياً',
          style: const TextStyle(
            fontSize: 16,
            fontWeight: FontWeight.w700,
          ),
        ),
        onPressed: product.isAvailable
            ? () {
                ref.read(cartControllerProvider.notifier).addProduct(product);
                ScaffoldMessenger.of(context).hideCurrentSnackBar();
                ScaffoldMessenger.of(context).showSnackBar(
                  SnackBar(
                    content: Text('تمت إضافة ${product.name} إلى السلة'),
                    duration: const Duration(seconds: 2),
                    action: SnackBarAction(
                      label: 'عرض السلة',
                      onPressed: () {
                        Navigator.of(context).push(
                          MaterialPageRoute(
                            builder: (_) => const CartPage(),
                          ),
                        );
                      },
                    ),
                  ),
                );
              }
            : null,
      ),
    );
  }

  Widget _buildThumbnails(List<ProductImageModel> images) {
    return SizedBox(
      height: 70,
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        itemCount: images.length,
        separatorBuilder: (_, _) => const SizedBox(width: 10),
        itemBuilder: (context, index) {
          final isSelected = index == _selectedImageIndex;
          return GestureDetector(
            onTap: () {
              setState(() {
                _selectedImageIndex = index;
              });
            },
            child: Container(
              width: 70,
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(12),
                border: Border.all(
                  color: isSelected ? AppColors.primary : AppColors.border,
                  width: isSelected ? 2 : 1,
                ),
              ),
              child: ProductImageView(
                imageUrl: images[index].resolvedImageUrl,
                fit: BoxFit.cover,
                borderRadius: BorderRadius.circular(10),
              ),
            ),
          );
        },
      ),
    );
  }

  Widget _buildPriceCard(String priceText, bool hasPrice) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 14),
      decoration: BoxDecoration(
        color: AppColors.primaryLight.withValues(alpha: 0.4),
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: AppColors.primary.withValues(alpha: 0.2)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text(
            'السعر',
            style: TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w600,
              color: AppColors.textSecondary,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            priceText,
            style: TextStyle(
              fontSize: hasPrice ? 22 : 16,
              fontWeight: FontWeight.w800,
              color: hasPrice ? AppColors.primary : AppColors.textSecondary,
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildDescriptionCard(String? description) {
    final hasDescription = description != null && description.trim().isNotEmpty;

    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: AppColors.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'وصف المنتج',
            style: Theme.of(context).textTheme.titleMedium?.copyWith(
                  fontWeight: FontWeight.w700,
                  color: AppColors.textPrimary,
                ),
          ),
          const SizedBox(height: 10),
          Text(
            hasDescription ? description : 'لا يوجد وصف متوفر لهذا المنتج.',
            style: TextStyle(
              fontSize: 14,
              height: 1.6,
              color: hasDescription ? AppColors.textPrimary : AppColors.textSecondary,
            ),
          ),
        ],
      ),
    );
  }
}
