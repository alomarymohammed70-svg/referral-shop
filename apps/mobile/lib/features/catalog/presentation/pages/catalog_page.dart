import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/theme/app_colors.dart';
import '../../../cart/presentation/controllers/cart_controller.dart';
import '../../../cart/presentation/pages/cart_page.dart';
import '../../data/models/product_model.dart';
import '../controllers/catalog_controller.dart';
import '../state/catalog_state.dart';
import '../widgets/product_card.dart';
import 'product_details_page.dart';

/// Screen displaying the public product catalog in Referral Shop.
///
/// Features:
/// - Fetches products from [productRepositoryProvider] via [catalogControllerProvider].
/// - Comprehensive states: Loading, Success, Empty, Error with Retry.
/// - RTL Arabic layout.
/// - Fully responsive grid without any external dependencies.
/// - Navigation to [ProductDetailsPage] when tapping a product.
class CatalogPage extends ConsumerStatefulWidget {
  const CatalogPage({super.key});

  @override
  ConsumerState<CatalogPage> createState() => _CatalogPageState();
}

class _CatalogPageState extends ConsumerState<CatalogPage> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      ref.read(catalogControllerProvider.notifier).loadProducts();
      if (ref.read(cartControllerProvider) is CartInitial) {
        ref.read(cartControllerProvider.notifier).loadCart();
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final state = ref.watch(catalogControllerProvider);
    final cartState = ref.watch(cartControllerProvider);

    return Scaffold(
      appBar: AppBar(
        title: const Text('كتالوج المنتجات'),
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
          IconButton(
            tooltip: 'تحديث',
            icon: const Icon(Icons.refresh),
            onPressed: () {
              ref.read(catalogControllerProvider.notifier).refresh();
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

  Widget _buildBody(CatalogState state) {
    switch (state) {
      case CatalogInitial():
      case CatalogLoading():
        return const Center(
          child: CircularProgressIndicator(),
        );

      case CatalogError(message: final message):
        return _buildErrorState(message);

      case CatalogSuccess(products: final products):
        if (products.isEmpty) {
          return _buildEmptyState();
        }
        return _buildProductsGrid(products);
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
                ref.read(catalogControllerProvider.notifier).loadProducts();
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
              Icons.inventory_2_outlined,
              size: 64,
              color: AppColors.textDisabled,
            ),
            const SizedBox(height: 16),
            Text(
              'لا توجد منتجات متاحة حالياً',
              style: Theme.of(context).textTheme.titleLarge?.copyWith(
                    fontWeight: FontWeight.w700,
                    color: AppColors.textPrimary,
                  ),
            ),
            const SizedBox(height: 8),
            Text(
              'لم يتم إضافة أي منتجات إلى الكتالوج بعد.',
              style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                    color: AppColors.textSecondary,
                  ),
            ),
            const SizedBox(height: 24),
            OutlinedButton.icon(
              icon: const Icon(Icons.refresh),
              label: const Text('تحديث'),
              onPressed: () {
                ref.read(catalogControllerProvider.notifier).loadProducts();
              },
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildProductsGrid(List<ProductModel> products) {
    return RefreshIndicator(
      onRefresh: () => ref.read(catalogControllerProvider.notifier).refresh(),
      child: LayoutBuilder(
        builder: (context, constraints) {
          final width = constraints.maxWidth;

          int crossAxisCount;
          double childAspectRatio;

          if (width < 600) {
            crossAxisCount = 2;
            childAspectRatio = 0.68;
          } else if (width < 900) {
            crossAxisCount = 3;
            childAspectRatio = 0.72;
          } else {
            crossAxisCount = 4;
            childAspectRatio = 0.76;
          }

          return GridView.builder(
            padding: const EdgeInsets.all(16.0),
            gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
              crossAxisCount: crossAxisCount,
              crossAxisSpacing: 14,
              mainAxisSpacing: 14,
              childAspectRatio: childAspectRatio,
            ),
            itemCount: products.length,
            itemBuilder: (context, index) {
              final product = products[index];
              return ProductCard(
                product: product,
                onTap: () {
                  Navigator.of(context).push(
                    MaterialPageRoute(
                      builder: (_) => ProductDetailsPage(
                        productId: product.id,
                        initialProduct: product,
                      ),
                    ),
                  );
                },
                onAddToCart: () {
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
                },
              );
            },
          );
        },
      ),
    );
  }
}
