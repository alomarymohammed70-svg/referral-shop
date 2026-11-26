import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/network/api_exceptions.dart';
import 'package:mobile/features/catalog/data/datasources/product_remote_data_source.dart';
import 'package:mobile/features/catalog/data/models/product_model.dart';
import 'package:mobile/features/catalog/data/repositories/product_repository.dart';

class FakeProductRemoteDataSource implements ProductRemoteDataSourceContract {
  bool getProductsCalled = false;
  bool getProductByIdCalled = false;
  String? capturedId;

  List<ProductModel> mockProducts = [
    ProductModel(
      id: 'prod-repo-1',
      name: 'منتج تجريبي 1',
      availabilityStatus: 'available',
      status: 'active',
      createdBy: 'admin',
      updatedBy: 'admin',
      createdAt: DateTime.now(),
      updatedAt: DateTime.now(),
    ),
  ];

  Exception? getProductsException;
  Exception? getProductByIdException;

  @override
  Future<List<ProductModel>> getProducts() async {
    getProductsCalled = true;
    if (getProductsException != null) throw getProductsException!;
    return mockProducts;
  }

  @override
  Future<ProductModel> getProductById(String id) async {
    getProductByIdCalled = true;
    capturedId = id;
    if (getProductByIdException != null) throw getProductByIdException!;
    return mockProducts.firstWhere((p) => p.id == id, orElse: () => mockProducts.first);
  }
}

void main() {
  group('ProductRepository Unit Tests', () {
    late FakeProductRemoteDataSource fakeDataSource;
    late ProductRepository repository;

    setUp(() {
      fakeDataSource = FakeProductRemoteDataSource();
      repository = ProductRepository(remoteDataSource: fakeDataSource);
    });

    test('1. getProducts delegates call directly to remoteDataSource', () async {
      final products = await repository.getProducts();

      expect(fakeDataSource.getProductsCalled, isTrue);
      expect(products.length, equals(1));
      expect(products.first.id, equals('prod-repo-1'));
    });

    test('2. getProducts propagates exceptions from remoteDataSource', () async {
      fakeDataSource.getProductsException = const ServerException('Server error');

      expect(
        () => repository.getProducts(),
        throwsA(isA<ServerException>()),
      );
    });

    test('3. getProductById delegates call directly to remoteDataSource with correct id', () async {
      final product = await repository.getProductById('prod-repo-1');

      expect(fakeDataSource.getProductByIdCalled, isTrue);
      expect(fakeDataSource.capturedId, equals('prod-repo-1'));
      expect(product.id, equals('prod-repo-1'));
    });

    test('4. getProductById propagates exceptions from remoteDataSource', () async {
      fakeDataSource.getProductByIdException = const ValidationException('Product not found', statusCode: 404);

      expect(
        () => repository.getProductById('non-existent'),
        throwsA(isA<ValidationException>()),
      );
    });
  });
}
