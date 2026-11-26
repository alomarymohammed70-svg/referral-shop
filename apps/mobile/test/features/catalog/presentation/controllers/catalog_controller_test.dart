import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/network/api_exceptions.dart';
import 'package:mobile/features/catalog/data/models/product_model.dart';
import 'package:mobile/features/catalog/data/repositories/product_repository.dart';
import 'package:mobile/features/catalog/presentation/controllers/catalog_controller.dart';
import 'package:mobile/features/catalog/presentation/state/catalog_state.dart';

class FakeProductRepository implements ProductRepositoryContract {
  List<ProductModel>? productsResult;
  Exception? productsException;
  bool getProductsCalled = false;

  ProductModel? productByIdResult;
  Exception? productByIdException;
  String? capturedId;

  @override
  Future<List<ProductModel>> getProducts() async {
    getProductsCalled = true;
    if (productsException != null) throw productsException!;
    return productsResult ?? [];
  }

  @override
  Future<ProductModel> getProductById(String id) async {
    capturedId = id;
    if (productByIdException != null) throw productByIdException!;
    if (productByIdResult != null) return productByIdResult!;
    throw const ValidationException('Product not found', statusCode: 404);
  }
}

void main() {
  group('CatalogController Unit Tests', () {
    late FakeProductRepository fakeRepo;
    late ProviderContainer container;

    final sampleProduct = ProductModel(
      id: 'p-1',
      name: 'عسل سدر دوعني',
      description: 'عسل طبيعي نقي',
      availabilityStatus: 'available',
      status: 'active',
      createdBy: 'admin-1',
      updatedBy: 'admin-1',
      createdAt: DateTime.parse('2026-11-20T10:00:00.000Z'),
      updatedAt: DateTime.parse('2026-11-20T10:00:00.000Z'),
      currentPrice: ProductPriceModel(
        id: 'price-1',
        productId: 'p-1',
        amount: '25000.00',
        currency: 'YER',
        validFrom: DateTime.parse('2026-11-20T10:00:00.000Z'),
        createdBy: 'admin-1',
        createdAt: DateTime.parse('2026-11-20T10:00:00.000Z'),
      ),
    );

    setUp(() {
      fakeRepo = FakeProductRepository();
      container = ProviderContainer(
        overrides: [
          productRepositoryProvider.overrideWithValue(fakeRepo),
        ],
      );
    });

    tearDown(() {
      container.dispose();
    });

    test('1. initial state is CatalogInitial', () {
      final state = container.read(catalogControllerProvider);
      expect(state, equals(const CatalogInitial()));
    });

    test('2. loadProducts emits CatalogLoading then CatalogSuccess on repository success', () async {
      fakeRepo.productsResult = [sampleProduct];

      final controller = container.read(catalogControllerProvider.notifier);
      final future = controller.loadProducts();

      expect(container.read(catalogControllerProvider), equals(const CatalogLoading()));

      await future;

      final state = container.read(catalogControllerProvider);
      expect(state, isA<CatalogSuccess>());
      final success = state as CatalogSuccess;
      expect(success.products.length, equals(1));
      expect(success.products.first.name, equals('عسل سدر دوعني'));
      expect(success.isEmpty, isFalse);
    });

    test('3. loadProducts handles empty products list gracefully', () async {
      fakeRepo.productsResult = [];

      final controller = container.read(catalogControllerProvider.notifier);
      await controller.loadProducts();

      final state = container.read(catalogControllerProvider);
      expect(state, isA<CatalogSuccess>());
      final success = state as CatalogSuccess;
      expect(success.products, isEmpty);
      expect(success.isEmpty, isTrue);
    });

    test('4. loadProducts emits CatalogError on ApiException', () async {
      fakeRepo.productsException = const ServerException('خطأ في الخادم', 500);

      final controller = container.read(catalogControllerProvider.notifier);
      await controller.loadProducts();

      final state = container.read(catalogControllerProvider);
      expect(state, isA<CatalogError>());
      final error = state as CatalogError;
      expect(error.message, equals('خطأ في الخادم'));
    });

    test('5. loadProducts emits CatalogError on generic unexpected exception', () async {
      fakeRepo.productsException = Exception('Socket crashed');

      final controller = container.read(catalogControllerProvider.notifier);
      await controller.loadProducts();

      final state = container.read(catalogControllerProvider);
      expect(state, isA<CatalogError>());
      final error = state as CatalogError;
      expect(error.message, contains('تعذر تحميل قائمة المنتجات'));
    });

    test('6. refresh triggers loadProducts and re-fetches products', () async {
      fakeRepo.productsResult = [sampleProduct];

      final controller = container.read(catalogControllerProvider.notifier);
      await controller.refresh();

      expect(fakeRepo.getProductsCalled, isTrue);
      expect(container.read(catalogControllerProvider), isA<CatalogSuccess>());
    });
  });
}
