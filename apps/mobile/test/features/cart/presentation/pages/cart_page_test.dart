import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/app_theme.dart';
import 'package:mobile/features/cart/data/cart_repository.dart';
import 'package:mobile/features/cart/presentation/pages/cart_page.dart';
import 'package:mobile/features/cart/presentation/widgets/cart_item_card.dart';
import 'package:mobile/features/catalog/data/models/product_model.dart';
import 'package:mobile/features/catalog/data/repositories/product_repository.dart';
import 'package:mobile/features/catalog/presentation/pages/catalog_page.dart';
import 'package:mobile/features/catalog/presentation/widgets/availability_badge.dart';
import 'package:mobile/features/catalog/presentation/widgets/product_image_view.dart';

/// Fake repository for controlling cart interactions during UI tests.
class FakeCartRepository implements CartRepositoryContract {
  List<CartItem> items = [];
  Completer<List<CartItem>>? getCartCompleter;
  Exception? getCartException;
  int getCartCallCount = 0;
  int updateQuantityCallCount = 0;
  int removeItemCallCount = 0;
  int addItemCallCount = 0;
  int clearCartCallCount = 0;

  @override
  Future<List<CartItem>> getCart() async {
    getCartCallCount++;
    if (getCartCompleter != null) {
      return getCartCompleter!.future;
    }
    if (getCartException != null) {
      throw getCartException!;
    }
    return List.unmodifiable(items);
  }

  @override
  Future<void> addItem(CartItem item) async {
    addItemCallCount++;
    final existingIndex = items.indexWhere((i) => i.productId == item.productId);
    if (existingIndex >= 0) {
      items[existingIndex] = items[existingIndex].copyWith(
        quantity: items[existingIndex].quantity + item.quantity,
      );
    } else {
      items.add(item);
    }
  }

  @override
  Future<void> addProduct(ProductModel product, {int quantity = 1}) async {
    addItemCallCount++;
  }

  @override
  Future<void> updateQuantity(String productId, int quantity) async {
    updateQuantityCallCount++;
    final index = items.indexWhere((i) => i.productId == productId);
    if (index >= 0) {
      items[index] = items[index].copyWith(quantity: quantity);
    }
  }

  @override
  Future<void> removeItem(String productId) async {
    removeItemCallCount++;
    items.removeWhere((i) => i.productId == productId);
  }

  @override
  Future<void> clearCart() async {
    clearCartCallCount++;
    items.clear();
  }

  @override
  Future<CartItem?> getItem(String productId) async {
    return items.where((i) => i.productId == productId).firstOrNull;
  }

  @override
  Future<bool> hasProduct(String productId) async {
    return items.any((i) => i.productId == productId);
  }

  @override
  Future<int> getTotalQuantity() async {
    return items.fold<int>(0, (sum, i) => sum + i.quantity);
  }

  @override
  Future<int> getItemCount() async {
    return items.length;
  }

  @override
  Future<bool> isEmpty() async {
    return items.isEmpty;
  }
}

/// Fake catalog repository for navigation integration test.
class FakeCatalogRepository implements ProductRepositoryContract {
  List<ProductModel> products = [];

  @override
  Future<List<ProductModel>> getProducts() async => products;

  @override
  Future<ProductModel> getProductById(String id) async => products.first;
}

void main() {
  group('CartPage Widget Tests', () {
    late FakeCartRepository fakeCartRepo;
    late FakeCatalogRepository fakeCatalogRepo;

    final sampleItem1 = CartItem(
      productId: 'prod-1',
      product: const CartProductSnapshot(
        name: 'عسل سدر ملكي',
        image: 'https://example.com/honey.png',
        price: '25000.00',
        currency: 'YER',
        availability: 'available',
      ),
      quantity: 2,
    );

    final sampleItem2 = CartItem(
      productId: 'prod-2',
      product: const CartProductSnapshot(
        name: 'بن خولاني مطحون',
        image: null,
        price: '12000.00',
        currency: 'YER',
        availability: 'out_of_stock',
      ),
      quantity: 1,
    );

    setUp(() {
      fakeCartRepo = FakeCartRepository();
      fakeCatalogRepo = FakeCatalogRepository();
    });

    Widget createCartApp({Size screenSize = const Size(400, 800)}) {
      return ProviderScope(
        overrides: [
          cartRepositoryProvider.overrideWithValue(fakeCartRepo),
          productRepositoryProvider.overrideWithValue(fakeCatalogRepo),
        ],
        child: MaterialApp(
          theme: AppTheme.light,
          home: MediaQuery(
            data: MediaQueryData(size: screenSize),
            child: const CartPage(),
          ),
        ),
      );
    }

    testWidgets('1. renders loading indicator while cart fetch is in flight', (tester) async {
      fakeCartRepo.getCartCompleter = Completer<List<CartItem>>();

      await tester.pumpWidget(createCartApp());
      await tester.pump();

      expect(find.byType(CircularProgressIndicator), findsOneWidget);

      fakeCartRepo.getCartCompleter!.complete([sampleItem1]);
      await tester.pumpAndSettle();

      expect(find.byType(CircularProgressIndicator), findsNothing);
      expect(find.text('عسل سدر ملكي'), findsOneWidget);
    });

    testWidgets('2. renders empty cart UI when cart has no items', (tester) async {
      fakeCartRepo.items = [];

      await tester.pumpWidget(createCartApp());
      await tester.pumpAndSettle();

      expect(find.text('سلتك فارغة'), findsOneWidget);
      expect(find.text('لم تقم بإضافة أي منتجات إلى السلة بعد.'), findsOneWidget);
      expect(find.byIcon(Icons.shopping_cart_outlined), findsOneWidget);
      expect(find.widgetWithText(FilledButton, 'تصفح المنتجات'), findsOneWidget);
    });

    testWidgets('3. renders loaded cart with items, summary section, and correct totals', (tester) async {
      fakeCartRepo.items = [sampleItem1, sampleItem2];

      await tester.pumpWidget(createCartApp());
      await tester.pumpAndSettle();

      expect(find.byType(CartItemCard), findsNWidgets(2));
      expect(find.text('ملخص الطلب'), findsOneWidget);
      expect(find.text('عدد المنتجات'), findsOneWidget);
      expect(find.text('2'), findsWidgets); // itemCount is 2, also sampleItem1 quantity is 2
      expect(find.text('إجمالي الكميات'), findsOneWidget);
      expect(find.text('3'), findsOneWidget); // totalQuantity is 2 + 1 = 3
      expect(find.text('سيتم تأكيد السعر النهائي عند إتمام الطلب.'), findsOneWidget);

      final checkoutButton = tester.widget<FilledButton>(
        find.widgetWithText(FilledButton, 'متابعة الطلب'),
      );
      expect(checkoutButton.onPressed, isNotNull);
    });

    testWidgets('4. displays product name properly in cart item card', (tester) async {
      fakeCartRepo.items = [sampleItem1];

      await tester.pumpWidget(createCartApp());
      await tester.pumpAndSettle();

      expect(find.text('عسل سدر ملكي'), findsOneWidget);
    });

    testWidgets('5. displays product image thumbnail with graceful fallback', (tester) async {
      fakeCartRepo.items = [sampleItem1, sampleItem2];

      await tester.pumpWidget(createCartApp());
      await tester.pumpAndSettle();

      expect(find.byType(ProductImageView), findsNWidgets(2));
    });

    testWidgets('6. displays exact product price and currency without double formatting', (tester) async {
      fakeCartRepo.items = [sampleItem1];

      await tester.pumpWidget(createCartApp());
      await tester.pumpAndSettle();

      expect(find.text('25000.00 ر.ي'), findsOneWidget);
    });

    testWidgets('7. pressing increment (+) button triggers updateQuantity with +1', (tester) async {
      fakeCartRepo.items = [sampleItem1]; // quantity: 2

      await tester.pumpWidget(createCartApp());
      await tester.pumpAndSettle();

      final incrementButton = find.byTooltip('زيادة الكمية');
      expect(incrementButton, findsOneWidget);

      await tester.tap(incrementButton);
      await tester.pumpAndSettle();

      expect(fakeCartRepo.updateQuantityCallCount, equals(1));
      expect(fakeCartRepo.items.first.quantity, equals(3));
    });

    testWidgets('8. pressing decrement (-) button when quantity > 1 decreases quantity by 1', (tester) async {
      fakeCartRepo.items = [sampleItem1]; // quantity: 2

      await tester.pumpWidget(createCartApp());
      await tester.pumpAndSettle();

      final decrementButton = find.byTooltip('تقليل الكمية');
      expect(decrementButton, findsOneWidget);

      await tester.tap(decrementButton);
      await tester.pumpAndSettle();

      expect(fakeCartRepo.updateQuantityCallCount, equals(1));
      expect(fakeCartRepo.items.first.quantity, equals(1));
    });

    testWidgets('9. pressing decrement (-) button when quantity == 1 removes the item', (tester) async {
      fakeCartRepo.items = [sampleItem2]; // quantity: 1

      await tester.pumpWidget(createCartApp());
      await tester.pumpAndSettle();

      final decrementDeleteButton = find.byTooltip('حذف من السلة');
      expect(decrementDeleteButton, findsOneWidget);

      await tester.tap(decrementDeleteButton);
      await tester.pumpAndSettle();

      expect(fakeCartRepo.removeItemCallCount, equals(1));
      expect(fakeCartRepo.items.isEmpty, isTrue);
    });

    testWidgets('10. pressing dedicated delete button removes the item from cart', (tester) async {
      fakeCartRepo.items = [sampleItem1];

      await tester.pumpWidget(createCartApp());
      await tester.pumpAndSettle();

      final removeButton = find.byTooltip('حذف المنتج من السلة');
      expect(removeButton, findsOneWidget);

      await tester.tap(removeButton);
      await tester.pumpAndSettle();

      expect(fakeCartRepo.removeItemCallCount, equals(1));
      expect(fakeCartRepo.items.isEmpty, isTrue);
    });

    testWidgets('11. renders error state on failure and retry button re-triggers loadCart', (tester) async {
      fakeCartRepo.getCartException = const CartItemNotFoundException('فشل في قراءة بيانات السلة');

      await tester.pumpWidget(createCartApp());
      await tester.pumpAndSettle();

      expect(find.text('فشل في قراءة بيانات السلة'), findsOneWidget);
      expect(find.widgetWithText(FilledButton, 'إعادة المحاولة'), findsOneWidget);
      expect(fakeCartRepo.getCartCallCount, equals(1));

      // Resolve error and tap retry
      fakeCartRepo.getCartException = null;
      fakeCartRepo.items = [sampleItem1];

      await tester.tap(find.widgetWithText(FilledButton, 'إعادة المحاولة'));
      await tester.pumpAndSettle();

      expect(fakeCartRepo.getCartCallCount, equals(2));
      expect(find.text('عسل سدر ملكي'), findsOneWidget);
    });

    testWidgets('12. tapping browse products button from empty cart navigates back', (tester) async {
      fakeCartRepo.items = [];

      // Test with Navigator to verify pop behavior
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            cartRepositoryProvider.overrideWithValue(fakeCartRepo),
            productRepositoryProvider.overrideWithValue(fakeCatalogRepo),
          ],
          child: MaterialApp(
            theme: AppTheme.light,
            home: Builder(
              builder: (context) => Scaffold(
                body: ElevatedButton(
                  onPressed: () {
                    Navigator.of(context).push(
                      MaterialPageRoute(builder: (_) => const CartPage()),
                    );
                  },
                  child: const Text('Open Cart'),
                ),
              ),
            ),
          ),
        ),
      );

      // Open CartPage
      await tester.tap(find.text('Open Cart'));
      await tester.pumpAndSettle();

      expect(find.byType(CartPage), findsOneWidget);
      expect(find.text('سلتك فارغة'), findsOneWidget);

      // Tap 'تصفح المنتجات'
      await tester.tap(find.widgetWithText(FilledButton, 'تصفح المنتجات'));
      await tester.pumpAndSettle();

      // Should have popped back to home
      expect(find.byType(CartPage), findsNothing);
      expect(find.text('Open Cart'), findsOneWidget);
    });

    testWidgets('13. enforces RTL text directionality', (tester) async {
      fakeCartRepo.items = [sampleItem1];

      await tester.pumpWidget(createCartApp());
      await tester.pumpAndSettle();

      final directionalityWidgets = tester.widgetList<Directionality>(
        find.descendant(of: find.byType(CartPage), matching: find.byType(Directionality)),
      );

      expect(directionalityWidgets.any((d) => d.textDirection == TextDirection.rtl), isTrue);
    });

    testWidgets('14. responsive layout adapts to phone and wide screens', (tester) async {
      fakeCartRepo.items = [sampleItem1, sampleItem2];

      // Test Phone layout (<600px width)
      await tester.pumpWidget(createCartApp(screenSize: const Size(400, 800)));
      await tester.pumpAndSettle();

      // On phone, ListView directly holds items and summary card
      expect(find.byType(ListView), findsOneWidget);

      // Test Wide Screen layout (1200px width)
      await tester.pumpWidget(createCartApp(screenSize: const Size(1200, 800)));
      await tester.pumpAndSettle();

      // On wide screens, a Row with 2 Expanded children is used
      expect(find.byType(Row), findsWidgets);
      expect(find.byType(CartItemCard), findsNWidgets(2));
      expect(find.text('ملخص الطلب'), findsOneWidget);
    });

    testWidgets('15. unavailable product displays warning badge and disables increment button', (tester) async {
      fakeCartRepo.items = [sampleItem2]; // sampleItem2 has isAvailable == false

      await tester.pumpWidget(createCartApp());
      await tester.pumpAndSettle();

      expect(find.text('هذا المنتج غير متوفر حالياً'), findsOneWidget);
      expect(find.byType(AvailabilityBadge), findsOneWidget);

      // Increment button should be disabled
      final incrementButton = tester.widget<IconButton>(
        find.widgetWithIcon(IconButton, Icons.add),
      );
      expect(incrementButton.onPressed, isNull);

      // Tapping it should not increase quantity
      await tester.tap(find.widgetWithIcon(IconButton, Icons.add), warnIfMissed: false);
      await tester.pumpAndSettle();

      expect(fakeCartRepo.updateQuantityCallCount, equals(0));
    });

    testWidgets('16. CatalogPage app bar displays cart button with badge and navigates to CartPage', (tester) async {
      fakeCartRepo.items = [sampleItem1, sampleItem2]; // totalQuantity: 3

      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            cartRepositoryProvider.overrideWithValue(fakeCartRepo),
            productRepositoryProvider.overrideWithValue(fakeCatalogRepo),
          ],
          child: MaterialApp(
            theme: AppTheme.light,
            home: const CatalogPage(),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.byTooltip('السلة'), findsOneWidget);
      expect(find.text('3'), findsOneWidget); // Badge label

      // Tap cart button
      await tester.tap(find.byTooltip('السلة'));
      await tester.pumpAndSettle();

      // Navigated to CartPage
      expect(find.byType(CartPage), findsOneWidget);
      expect(find.text('سلة التسوق'), findsOneWidget);
    });
  });
}
