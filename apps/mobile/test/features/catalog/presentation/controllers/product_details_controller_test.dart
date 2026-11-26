import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/network/api_exceptions.dart';
import 'package:mobile/features/catalog/data/models/product_model.dart';
import 'package:mobile/features/catalog/data/repositories/product_repository.dart';
import 'package:mobile/features/catalog/presentation/controllers/product_details_controller.dart';
import 'package:mobile/features/catalog/presentation/state/product_details_state.dart';

class FakeProductRepository implements ProductRepositoryContract {
  List<ProductModel>? productsResult;
  Exception? productsException;

  ProductModel? productByIdResult;
  Exception? productByIdException;
  String? capturedId;
  bool getProductByIdCalled = false;

  @override
  Future<List<ProductModel>> getProducts() async {
    if (productsException != null) throw productsException!;
    return productsResult ?? [];
  }

  @override
  Future<ProductModel> getProductById(String id) async {
    getProductByIdCalled = true;
    capturedId = id;
    if (productByIdException != null) throw productByIdException!;
    if (productByIdResult != null) return productByIdResult!;
    throw const ValidationException('المنتج غير موجود', statusCode: 404);
  }
}

void main() {
  group('ProductDetailsController Unit Tests', () {
    late FakeProductRepository fakeRepo;
    late ProviderContainer container;

    final sampleProduct = ProductModel(
      id: 'p-100',
      name: 'بن خولاني درجة أولى',
      description: 'بن يمني جبلي أصيل',
      availabilityStatus: 'available',
      status: 'active',
      createdBy: 'admin-1',
      updatedBy: 'admin-1',
      createdAt: DateTime.parse('2026-11-20T10:00:00.000Z'),
      updatedAt: DateTime.parse('2026-11-20T10:00:00.000Z'),
      currentPrice: ProductPriceModel(
        id: 'price-100',
        productId: 'p-100',
        amount: '18000.00',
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

    test('1. initial state is ProductDetailsInitial', () {
      final state = container.read(productDetailsControllerProvider);
      expect(state, equals(const ProductDetailsInitial()));
    });

    test('2. loadProduct emits ProductDetailsLoading then ProductDetailsSuccess on success', () async {
      fakeRepo.productByIdResult = sampleProduct;

      final controller = container.read(productDetailsControllerProvider.notifier);
      final future = controller.loadProduct('p-100');

      expect(container.read(productDetailsControllerProvider), equals(const ProductDetailsLoading()));

      await future;

      final state = container.read(productDetailsControllerProvider);
      expect(state, isA<ProductDetailsSuccess>());
      final success = state as ProductDetailsSuccess;
      expect(success.product.id, equals('p-100'));
      expect(success.product.name, equals('بن خولاني درجة أولى'));
      expect(fakeRepo.capturedId, equals('p-100'));
    });

    test('3. loadProduct emits ProductDetailsError on ApiException (e.g. 404 not found)', () async {
      fakeRepo.productByIdException = const ValidationException('المنتج غير موجود', statusCode: 404);

      final controller = container.read(productDetailsControllerProvider.notifier);
      await controller.loadProduct('invalid-id');

      final state = container.read(productDetailsControllerProvider);
      expect(state, isA<ProductDetailsError>());
      final error = state as ProductDetailsError;
      expect(error.message, equals('المنتج غير موجود'));
    });

    test('4. loadProduct emits ProductDetailsError on generic unexpected exception', () async {
      fakeRepo.productByIdException = Exception('Disk error');

      final controller = container.read(productDetailsControllerProvider.notifier);
      await controller.loadProduct('p-100');

      final state = container.read(productDetailsControllerProvider);
      expect(state, isA<ProductDetailsError>());
      final error = state as ProductDetailsError;
      expect(error.message, contains('تعذر تحميل تفاصيل المنتج'));
    });

    test('5. refresh invokes loadProduct and updates state', () async {
      fakeRepo.productByIdResult = sampleProduct;

      final controller = container.read(productDetailsControllerProvider.notifier);
      await controller.refresh('p-100');

      expect(fakeRepo.getProductByIdCalled, isTrue);
      expect(fakeRepo.capturedId, equals('p-100'));
      expect(container.read(productDetailsControllerProvider), isA<ProductDetailsSuccess>());
    });
  });
}
