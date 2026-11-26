import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../datasources/product_remote_data_source.dart';
import '../models/product_model.dart';

/// Provider exposing the [ProductRepositoryContract].
final productRepositoryProvider = Provider<ProductRepositoryContract>((ref) {
  final remoteDataSource = ref.watch(productRemoteDataSourceProvider);
  return ProductRepository(remoteDataSource: remoteDataSource);
});

/// Contract for the product catalog repository.
abstract interface class ProductRepositoryContract {
  Future<List<ProductModel>> getProducts();
  Future<ProductModel> getProductById(String id);
}

/// Repository coordinating catalog data operations.
///
/// Serves as a clean abstraction between the presentation layer and data sources.
class ProductRepository implements ProductRepositoryContract {
  final ProductRemoteDataSourceContract _remoteDataSource;

  ProductRepository({
    ProductRemoteDataSourceContract? remoteDataSource,
  }) : _remoteDataSource = remoteDataSource ?? ProductRemoteDataSource();

  @override
  Future<List<ProductModel>> getProducts() => _remoteDataSource.getProducts();

  @override
  Future<ProductModel> getProductById(String id) =>
      _remoteDataSource.getProductById(id);
}
