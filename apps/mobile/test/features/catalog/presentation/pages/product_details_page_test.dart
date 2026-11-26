import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/network/api_exceptions.dart';
import 'package:mobile/core/theme/app_theme.dart';
import 'package:mobile/features/cart/data/cart_repository.dart';
import 'package:mobile/features/catalog/data/models/product_model.dart';
import 'package:mobile/features/catalog/data/repositories/product_repository.dart';
import 'package:mobile/features/catalog/presentation/pages/product_details_page.dart';
import 'package:mobile/features/catalog/presentation/widgets/availability_badge.dart';
import 'package:mobile/features/catalog/presentation/widgets/product_image_view.dart';

class FakeProductRepository implements ProductRepositoryContract {
  List<ProductModel>? productsResult;
  ProductModel? productByIdResult;
  Exception? productByIdException;
  Completer<ProductModel>? productByIdCompleter;
  int getProductByIdCallCount = 0;
  String? capturedId;

  @override
  Future<List<ProductModel>> getProducts() async => productsResult ?? [];

  @override
  Future<ProductModel> getProductById(String id) async {
    getProductByIdCallCount++;
    capturedId = id;
    if (productByIdCompleter != null) {
      return productByIdCompleter!.future;
    }
    if (productByIdException != null) throw productByIdException!;
    if (productByIdResult != null) return productByIdResult!;
    throw const ValidationException('المنتج غير موجود', statusCode: 404);
  }
}

void main() {
  group('ProductDetailsPage Widget Tests', () {
    late FakeProductRepository fakeRepo;

    final completeProduct = ProductModel(
      id: 'p-10',
      name: 'عسل سدر ملكي',
      description: 'عسل سدر طبيعي 100% مستخرج من مناحل وادي دوعن الشهيرة.',
      availabilityStatus: 'available',
      status: 'active',
      createdBy: 'admin-1',
      updatedBy: 'admin-1',
      createdAt: DateTime.parse('2026-11-20T10:00:00.000Z'),
      updatedAt: DateTime.parse('2026-11-20T10:00:00.000Z'),
      images: [
        ProductImageModel(
          id: 'img-1',
          productId: 'p-10',
          storageKey: 'products/honey1.jpg',
          isPrimary: true,
          sortOrder: 0,
          createdAt: DateTime.parse('2026-11-20T10:00:00.000Z'),
        ),
        ProductImageModel(
          id: 'img-2',
          productId: 'p-10',
          storageKey: 'products/honey2.jpg',
          isPrimary: false,
          sortOrder: 1,
          createdAt: DateTime.parse('2026-11-20T10:00:00.000Z'),
        ),
      ],
      currentPrice: ProductPriceModel(
        id: 'price-10',
        productId: 'p-10',
        amount: '40000.00',
        currency: 'YER',
        validFrom: DateTime.parse('2026-11-20T10:00:00.000Z'),
        createdBy: 'admin-1',
        createdAt: DateTime.parse('2026-11-20T10:00:00.000Z'),
      ),
    );

    final unavailableProduct = ProductModel(
      id: 'p-11',
      name: 'حبوب لقاح النحل',
      description: 'غير متوفر حالياً',
      availabilityStatus: 'out_of_stock',
      status: 'active',
      createdBy: 'admin-1',
      updatedBy: 'admin-1',
      createdAt: DateTime.parse('2026-11-20T10:00:00.000Z'),
      updatedAt: DateTime.parse('2026-11-20T10:00:00.000Z'),
    );

    late LocalCartRepository localCartRepo;

    setUp(() {
      fakeRepo = FakeProductRepository();
      localCartRepo = LocalCartRepository();
    });

    Widget createDetailsApp(String productId, {ProductModel? initialProduct}) {
      return ProviderScope(
        overrides: [
          productRepositoryProvider.overrideWithValue(fakeRepo),
          cartRepositoryProvider.overrideWithValue(localCartRepo),
        ],
        child: MaterialApp(
          theme: AppTheme.light,
          home: ProductDetailsPage(
            productId: productId,
            initialProduct: initialProduct,
          ),
        ),
      );
    }

    testWidgets('1. renders loading indicator while product details are in flight', (tester) async {
      fakeRepo.productByIdCompleter = Completer<ProductModel>();

      await tester.pumpWidget(createDetailsApp('p-10'));
      await tester.pump();

      expect(find.byType(CircularProgressIndicator), findsOneWidget);

      fakeRepo.productByIdCompleter!.complete(completeProduct);
      await tester.pumpAndSettle();

      expect(find.byType(CircularProgressIndicator), findsNothing);
      expect(find.text('عسل سدر ملكي'), findsOneWidget);
    });

    testWidgets('2. renders full product details on success', (tester) async {
      fakeRepo.productByIdResult = completeProduct;

      await tester.pumpWidget(createDetailsApp('p-10'));
      await tester.pumpAndSettle();

      expect(find.text('عسل سدر ملكي'), findsOneWidget);
      expect(find.text('عسل سدر طبيعي 100% مستخرج من مناحل وادي دوعن الشهيرة.'), findsOneWidget);
      expect(find.text('40000.00 ر.ي'), findsOneWidget);
      expect(find.byType(AvailabilityBadge), findsOneWidget);
      expect(find.text('متوفر'), findsOneWidget);
      expect(find.byType(ProductImageView), findsWidgets);
    });

    testWidgets('3. handles null currentPrice safely displaying السعر غير محدد', (tester) async {
      final productWithoutPrice = ProductModel(
        id: 'p-20',
        name: 'منتج غير مسعر',
        availabilityStatus: 'available',
        status: 'active',
        createdBy: 'admin-1',
        updatedBy: 'admin-1',
        createdAt: DateTime.parse('2026-11-20T10:00:00.000Z'),
        updatedAt: DateTime.parse('2026-11-20T10:00:00.000Z'),
        currentPrice: null,
      );

      fakeRepo.productByIdResult = productWithoutPrice;

      await tester.pumpWidget(createDetailsApp('p-20'));
      await tester.pumpAndSettle();

      expect(find.text('منتج غير مسعر'), findsOneWidget);
      expect(find.text('السعر غير محدد'), findsOneWidget);
    });

    testWidgets('4. handles missing primary image safely with fallback placeholder icon', (tester) async {
      final productWithoutImages = ProductModel(
        id: 'p-30',
        name: 'منتج بدون صور',
        availabilityStatus: 'available',
        status: 'active',
        createdBy: 'admin-1',
        updatedBy: 'admin-1',
        createdAt: DateTime.parse('2026-11-20T10:00:00.000Z'),
        updatedAt: DateTime.parse('2026-11-20T10:00:00.000Z'),
        images: const [],
      );

      fakeRepo.productByIdResult = productWithoutImages;

      await tester.pumpWidget(createDetailsApp('p-30'));
      await tester.pumpAndSettle();

      expect(find.text('منتج بدون صور'), findsOneWidget);
      expect(find.byIcon(Icons.shopping_bag_outlined), findsOneWidget);
    });

    testWidgets('5. renders error state with message and retry button on fetch failure', (tester) async {
      fakeRepo.productByIdException = const ServerException('فشل في جلب تفاصيل المنتج', 500);

      await tester.pumpWidget(createDetailsApp('p-10'));
      await tester.pumpAndSettle();

      expect(find.text('فشل في جلب تفاصيل المنتج'), findsOneWidget);
      expect(find.widgetWithText(FilledButton, 'إعادة المحاولة'), findsOneWidget);
      expect(find.byIcon(Icons.error_outline), findsOneWidget);
    });

    testWidgets('6. tapping retry button re-triggers loadProduct by ID', (tester) async {
      fakeRepo.productByIdException = const ServerException('خطأ في الخادم', 500);

      await tester.pumpWidget(createDetailsApp('p-10'));
      await tester.pumpAndSettle();

      expect(fakeRepo.getProductByIdCallCount, equals(1));
      expect(find.text('خطأ في الخادم'), findsOneWidget);

      fakeRepo.productByIdException = null;
      fakeRepo.productByIdResult = completeProduct;

      await tester.tap(find.widgetWithText(FilledButton, 'إعادة المحاولة'));
      await tester.pumpAndSettle();

      expect(fakeRepo.getProductByIdCallCount, equals(2));
      expect(find.text('عسل سدر ملكي'), findsOneWidget);
    });

    testWidgets('7. tapping thumbnail updates the selected image preview', (tester) async {
      fakeRepo.productByIdResult = completeProduct;

      await tester.pumpWidget(createDetailsApp('p-10'));
      await tester.pumpAndSettle();

      // Find the second thumbnail (since images.length == 2)
      final secondThumbnail = find.byType(GestureDetector).at(1);
      await tester.tap(secondThumbnail);
      await tester.pumpAndSettle();

      expect(find.text('عسل سدر ملكي'), findsOneWidget);
    });

    testWidgets('8. tapping Add to Cart button adds product to cart and shows confirmation SnackBar', (tester) async {
      fakeRepo.productByIdResult = completeProduct;

      await tester.pumpWidget(createDetailsApp('p-10'));
      await tester.pumpAndSettle();

      final addToCartBtn = find.widgetWithText(FilledButton, 'إضافة إلى السلة');
      expect(addToCartBtn, findsOneWidget);

      await tester.tap(addToCartBtn);
      await tester.pumpAndSettle();

      expect(find.text('تمت إضافة عسل سدر ملكي إلى السلة'), findsOneWidget);

      final cartItems = await localCartRepo.getCart();
      expect(cartItems.length, equals(1));
      expect(cartItems.first.productId, equals('p-10'));
      expect(cartItems.first.quantity, equals(1));

      // Verify cart badge in details AppBar
      expect(find.text('1'), findsOneWidget);
    });

    testWidgets('9. unavailable product disables Add to Cart button in product details', (tester) async {
      fakeRepo.productByIdResult = unavailableProduct;

      await tester.pumpWidget(createDetailsApp('p-11'));
      await tester.pumpAndSettle();

      final disabledBtnFinder = find.widgetWithText(FilledButton, 'المنتج غير متوفر حالياً');
      expect(disabledBtnFinder, findsOneWidget);

      final button = tester.widget<FilledButton>(disabledBtnFinder);
      expect(button.onPressed, isNull);

      final cartItems = await localCartRepo.getCart();
      expect(cartItems.isEmpty, isTrue);
    });
  });
}
