import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/network/api_exceptions.dart';
import 'package:mobile/core/theme/app_theme.dart';
import 'package:mobile/features/cart/data/cart_repository.dart';
import 'package:mobile/features/catalog/data/models/product_model.dart';
import 'package:mobile/features/catalog/data/repositories/product_repository.dart';
import 'package:mobile/features/catalog/presentation/pages/catalog_page.dart';
import 'package:mobile/features/catalog/presentation/pages/product_details_page.dart';
import 'package:mobile/features/catalog/presentation/widgets/product_card.dart';

class FakeProductRepository implements ProductRepositoryContract {
  List<ProductModel>? productsResult;
  Exception? productsException;
  Completer<List<ProductModel>>? productsCompleter;
  int getProductsCallCount = 0;

  ProductModel? productByIdResult;
  Exception? productByIdException;

  @override
  Future<List<ProductModel>> getProducts() async {
    getProductsCallCount++;
    if (productsCompleter != null) {
      return productsCompleter!.future;
    }
    if (productsException != null) throw productsException!;
    return productsResult ?? [];
  }

  @override
  Future<ProductModel> getProductById(String id) async {
    if (productByIdException != null) throw productByIdException!;
    if (productByIdResult != null) return productByIdResult!;
    throw const ValidationException('Product not found', statusCode: 404);
  }
}

void main() {
  group('CatalogPage Widget Tests', () {
    late FakeProductRepository fakeRepo;
    late LocalCartRepository localCartRepo;

    final sampleProduct1 = ProductModel(
      id: 'p-1',
      name: 'بن خولاني فاخر',
      description: 'بن درجة أولى من مزارع خولان',
      availabilityStatus: 'available',
      status: 'active',
      createdBy: 'admin-1',
      updatedBy: 'admin-1',
      createdAt: DateTime.parse('2026-11-20T10:00:00.000Z'),
      updatedAt: DateTime.parse('2026-11-20T10:00:00.000Z'),
      currentPrice: ProductPriceModel(
        id: 'price-1',
        productId: 'p-1',
        amount: '18000.00',
        currency: 'YER',
        validFrom: DateTime.parse('2026-11-20T10:00:00.000Z'),
        createdBy: 'admin-1',
        createdAt: DateTime.parse('2026-11-20T10:00:00.000Z'),
      ),
    );

    final sampleProduct2 = ProductModel(
      id: 'p-2',
      name: 'عسل سدر طبيعي',
      description: 'عسل أصلي دوعني',
      availabilityStatus: 'available',
      status: 'active',
      createdBy: 'admin-1',
      updatedBy: 'admin-1',
      createdAt: DateTime.parse('2026-11-20T10:00:00.000Z'),
      updatedAt: DateTime.parse('2026-11-20T10:00:00.000Z'),
      currentPrice: ProductPriceModel(
        id: 'price-2',
        productId: 'p-2',
        amount: '35000.00',
        currency: 'YER',
        validFrom: DateTime.parse('2026-11-20T10:00:00.000Z'),
        createdBy: 'admin-1',
        createdAt: DateTime.parse('2026-11-20T10:00:00.000Z'),
      ),
    );

    final sampleProductUnavailable = ProductModel(
      id: 'p-3',
      name: 'زعفران كشميري نادر',
      description: 'غير متوفر حالياً',
      availabilityStatus: 'out_of_stock',
      status: 'active',
      createdBy: 'admin-1',
      updatedBy: 'admin-1',
      createdAt: DateTime.parse('2026-11-20T10:00:00.000Z'),
      updatedAt: DateTime.parse('2026-11-20T10:00:00.000Z'),
    );

    setUp(() {
      fakeRepo = FakeProductRepository();
      localCartRepo = LocalCartRepository();
    });

    Widget createCatalogApp() {
      return ProviderScope(
        overrides: [
          productRepositoryProvider.overrideWithValue(fakeRepo),
          cartRepositoryProvider.overrideWithValue(localCartRepo),
        ],
        child: MaterialApp(
          theme: AppTheme.light,
          home: const CatalogPage(),
        ),
      );
    }

    testWidgets('1. renders loading indicator while catalog fetch is in flight', (tester) async {
      fakeRepo.productsCompleter = Completer<List<ProductModel>>();

      await tester.pumpWidget(createCatalogApp());
      await tester.pump();

      expect(find.byType(CircularProgressIndicator), findsOneWidget);

      fakeRepo.productsCompleter!.complete([sampleProduct1]);
      await tester.pumpAndSettle();

      expect(find.byType(CircularProgressIndicator), findsNothing);
      expect(find.text('بن خولاني فاخر'), findsOneWidget);
    });

    testWidgets('2. renders success state displaying list of products in grid', (tester) async {
      fakeRepo.productsResult = [sampleProduct1, sampleProduct2];

      await tester.pumpWidget(createCatalogApp());
      await tester.pumpAndSettle();

      expect(find.byType(ProductCard), findsNWidgets(2));
      expect(find.text('بن خولاني فاخر'), findsOneWidget);
      expect(find.text('18000.00 ر.ي'), findsOneWidget);
      expect(find.text('عسل سدر طبيعي'), findsOneWidget);
      expect(find.text('35000.00 ر.ي'), findsOneWidget);
    });

    testWidgets('3. renders empty state when products list is empty', (tester) async {
      fakeRepo.productsResult = [];

      await tester.pumpWidget(createCatalogApp());
      await tester.pumpAndSettle();

      expect(find.text('لا توجد منتجات متاحة حالياً'), findsOneWidget);
      expect(find.text('لم يتم إضافة أي منتجات إلى الكتالوج بعد.'), findsOneWidget);
      expect(find.byIcon(Icons.inventory_2_outlined), findsOneWidget);
    });

    testWidgets('4. renders error state with message and retry button on fetch failure', (tester) async {
      fakeRepo.productsException = const ServerException('خطأ في الاتصال بالخادم', 500);

      await tester.pumpWidget(createCatalogApp());
      await tester.pumpAndSettle();

      expect(find.text('خطأ في الاتصال بالخادم'), findsOneWidget);
      expect(find.widgetWithText(FilledButton, 'إعادة المحاولة'), findsOneWidget);
      expect(find.byIcon(Icons.cloud_off_outlined), findsOneWidget);
    });

    testWidgets('5. tapping retry in error state re-triggers loadProducts', (tester) async {
      fakeRepo.productsException = const ServerException('خطأ مؤقت', 500);

      await tester.pumpWidget(createCatalogApp());
      await tester.pumpAndSettle();

      expect(fakeRepo.getProductsCallCount, equals(1));
      expect(find.text('خطأ مؤقت'), findsOneWidget);

      // Now set success result for the retry
      fakeRepo.productsException = null;
      fakeRepo.productsResult = [sampleProduct1];

      await tester.tap(find.widgetWithText(FilledButton, 'إعادة المحاولة'));
      await tester.pumpAndSettle();

      expect(fakeRepo.getProductsCallCount, equals(2));
      expect(find.text('بن خولاني فاخر'), findsOneWidget);
    });

    testWidgets('6. tapping a ProductCard navigates from CatalogPage to ProductDetailsPage', (tester) async {
      fakeRepo.productsResult = [sampleProduct1];
      fakeRepo.productByIdResult = sampleProduct1;

      await tester.pumpWidget(createCatalogApp());
      await tester.pumpAndSettle();

      expect(find.byType(CatalogPage), findsOneWidget);

      // Tap product card
      await tester.tap(find.byType(ProductCard).first);
      await tester.pumpAndSettle();

      // Verify navigation to ProductDetailsPage
      expect(find.byType(ProductDetailsPage), findsOneWidget);
      expect(find.text('تفاصيل المنتج'), findsOneWidget);
      expect(find.text('بن خولاني فاخر'), findsOneWidget);
    });

    testWidgets('7. tapping Add to Cart on ProductCard adds product to cart and updates cart badge in CatalogPage', (tester) async {
      fakeRepo.productsResult = [sampleProduct1];

      await tester.pumpWidget(createCatalogApp());
      await tester.pumpAndSettle();

      // Initially no badge visible since cart is empty
      expect(find.byTooltip('السلة'), findsOneWidget);
      expect(find.text('1'), findsNothing);

      // Tap Add to Cart icon button on the card
      final addToCartBtn = find.byTooltip('إضافة إلى السلة');
      expect(addToCartBtn, findsOneWidget);

      await tester.tap(addToCartBtn);
      await tester.pumpAndSettle();

      // SnackBar shows confirmation
      expect(find.text('تمت إضافة بن خولاني فاخر إلى السلة'), findsOneWidget);

      // Badge now displays '1'
      expect(find.text('1'), findsOneWidget);

      // Tap Add to Cart again (same product)
      await tester.tap(addToCartBtn);
      await tester.pumpAndSettle();

      // Quantity increments to 2 on the badge
      expect(find.text('2'), findsOneWidget);

      final cartItems = await localCartRepo.getCart();
      expect(cartItems.length, equals(1)); // No duplicate
      expect(cartItems.first.quantity, equals(2));
    });

    testWidgets('8. unavailable product disables Add to Cart button on ProductCard', (tester) async {
      fakeRepo.productsResult = [sampleProductUnavailable];

      await tester.pumpWidget(createCatalogApp());
      await tester.pumpAndSettle();

      final iconButton = tester.widget<IconButton>(
        find.widgetWithIcon(IconButton, Icons.add_shopping_cart),
      );
      expect(iconButton.onPressed, isNull);

      final cartItems = await localCartRepo.getCart();
      expect(cartItems.isEmpty, isTrue);
    });
  });
}
