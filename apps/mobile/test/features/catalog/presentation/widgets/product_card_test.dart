import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_theme.dart';
import 'package:mobile/features/catalog/data/models/product_model.dart';
import 'package:mobile/features/catalog/presentation/widgets/product_card.dart';

void main() {
  group('ProductCard Widget Tests', () {
    final availableProductWithPriceAndImage = ProductModel(
      id: 'p-1',
      name: 'زعفران أحمر فاخر',
      description: 'زعفران طبيعي أصيل',
      availabilityStatus: 'available',
      status: 'active',
      createdBy: 'admin-1',
      updatedBy: 'admin-1',
      createdAt: DateTime.parse('2026-11-20T10:00:00.000Z'),
      updatedAt: DateTime.parse('2026-11-20T10:00:00.000Z'),
      images: [
        ProductImageModel(
          id: 'img-1',
          productId: 'p-1',
          storageKey: 'products/saffron.jpg',
          isPrimary: true,
          sortOrder: 0,
          createdAt: DateTime.parse('2026-11-20T10:00:00.000Z'),
        ),
      ],
      currentPrice: ProductPriceModel(
        id: 'price-1',
        productId: 'p-1',
        amount: '12500.00',
        currency: 'YER',
        validFrom: DateTime.parse('2026-11-20T10:00:00.000Z'),
        createdBy: 'admin-1',
        createdAt: DateTime.parse('2026-11-20T10:00:00.000Z'),
      ),
    );

    Widget createCardWidget(ProductModel product, {VoidCallback? onTap}) {
      return MaterialApp(
        theme: AppTheme.light,
        home: Scaffold(
          body: Directionality(
            textDirection: TextDirection.rtl,
            child: SizedBox(
              width: 200,
              height: 280,
              child: ProductCard(
                product: product,
                onTap: onTap,
              ),
            ),
          ),
        ),
      );
    }

    testWidgets('1. renders product name, price with currency, and availability badge', (tester) async {
      await tester.pumpWidget(createCardWidget(availableProductWithPriceAndImage));

      expect(find.text('زعفران أحمر فاخر'), findsOneWidget);
      expect(find.text('12500.00 ر.ي'), findsOneWidget);
      expect(find.text('متوفر'), findsOneWidget);
    });

    testWidgets('2. renders unavailable badge when availabilityStatus is not available', (tester) async {
      final unavailableProduct = ProductModel(
        id: 'p-2',
        name: 'منتج غير متوفر',
        availabilityStatus: 'unavailable',
        status: 'active',
        createdBy: 'admin-1',
        updatedBy: 'admin-1',
        createdAt: DateTime.parse('2026-11-20T10:00:00.000Z'),
        updatedAt: DateTime.parse('2026-11-20T10:00:00.000Z'),
      );

      await tester.pumpWidget(createCardWidget(unavailableProduct));

      expect(find.text('منتج غير متوفر'), findsOneWidget);
      expect(find.text('غير متوفر'), findsOneWidget);
    });

    testWidgets('3. renders fallback safely when primary image is missing', (tester) async {
      final productWithoutImages = ProductModel(
        id: 'p-3',
        name: 'منتج بدون صورة',
        availabilityStatus: 'available',
        status: 'active',
        createdBy: 'admin-1',
        updatedBy: 'admin-1',
        createdAt: DateTime.parse('2026-11-20T10:00:00.000Z'),
        updatedAt: DateTime.parse('2026-11-20T10:00:00.000Z'),
        images: const [],
      );

      await tester.pumpWidget(createCardWidget(productWithoutImages));

      expect(find.text('منتج بدون صورة'), findsOneWidget);
      expect(find.byIcon(Icons.shopping_bag_outlined), findsOneWidget);
    });

    testWidgets('4. handles null currentPrice safely by displaying السعر غير محدد', (tester) async {
      final productWithoutPrice = ProductModel(
        id: 'p-4',
        name: 'منتج بدون تسعير',
        availabilityStatus: 'available',
        status: 'active',
        createdBy: 'admin-1',
        updatedBy: 'admin-1',
        createdAt: DateTime.parse('2026-11-20T10:00:00.000Z'),
        updatedAt: DateTime.parse('2026-11-20T10:00:00.000Z'),
        currentPrice: null,
      );

      await tester.pumpWidget(createCardWidget(productWithoutPrice));

      expect(find.text('منتج بدون تسعير'), findsOneWidget);
      expect(find.text('السعر غير محدد'), findsOneWidget);
    });

    testWidgets('5. triggers onTap callback when card is tapped', (tester) async {
      var tapped = false;

      await tester.pumpWidget(
        createCardWidget(
          availableProductWithPriceAndImage,
          onTap: () {
            tapped = true;
          },
        ),
      );

      await tester.tap(find.byType(ProductCard));
      await tester.pumpAndSettle();

      expect(tapped, isTrue);
    });

    testWidgets('6. triggers onAddToCart callback when add to cart icon button is tapped', (tester) async {
      var added = false;

      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.light,
          home: Scaffold(
            body: Directionality(
              textDirection: TextDirection.rtl,
              child: SizedBox(
                width: 200,
                height: 280,
                child: ProductCard(
                  product: availableProductWithPriceAndImage,
                  onAddToCart: () {
                    added = true;
                  },
                ),
              ),
            ),
          ),
        ),
      );

      await tester.tap(find.widgetWithIcon(IconButton, Icons.add_shopping_cart));
      await tester.pumpAndSettle();

      expect(added, isTrue);
    });

    testWidgets('7. onAddToCart is disabled when product is unavailable', (tester) async {
      final unavailableProduct = ProductModel(
        id: 'p-2',
        name: 'منتج غير متوفر',
        availabilityStatus: 'out_of_stock',
        status: 'active',
        createdBy: 'admin-1',
        updatedBy: 'admin-1',
        createdAt: DateTime.parse('2026-11-20T10:00:00.000Z'),
        updatedAt: DateTime.parse('2026-11-20T10:00:00.000Z'),
      );

      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.light,
          home: Scaffold(
            body: Directionality(
              textDirection: TextDirection.rtl,
              child: SizedBox(
                width: 200,
                height: 280,
                child: ProductCard(
                  product: unavailableProduct,
                  onAddToCart: () {},
                ),
              ),
            ),
          ),
        ),
      );

      final iconBtn = tester.widget<IconButton>(
        find.widgetWithIcon(IconButton, Icons.add_shopping_cart),
      );
      expect(iconBtn.onPressed, isNull);
    });
  });
}
