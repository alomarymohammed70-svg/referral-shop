import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/network/api_client.dart';
import '../../../../core/network/api_endpoints.dart';
import '../../../../core/network/api_exceptions.dart';
import '../models/product_model.dart';

/// Provider exposing the [ProductRemoteDataSourceContract].
final productRemoteDataSourceProvider =
    Provider<ProductRemoteDataSourceContract>((ref) {
  return ProductRemoteDataSource();
});

/// Contract for the remote product catalog data source.
abstract interface class ProductRemoteDataSourceContract {
  Future<List<ProductModel>> getProducts();
  Future<ProductModel> getProductById(String id);
}

/// Remote data source communicating with the backend `/api/products` endpoints.
class ProductRemoteDataSource implements ProductRemoteDataSourceContract {
  final ApiClient _apiClient;

  ProductRemoteDataSource({
    ApiClient? apiClient,
  }) : _apiClient = apiClient ?? ApiClient();

  @override
  Future<List<ProductModel>> getProducts() async {
    final response = await _apiClient.get(ApiEndpoints.products);

    final data = response.data;
    if (data is! List) {
      throw const ValidationException('استجابة غير صالحة لقائمة المنتجات من الخادم.');
    }

    return data
        .whereType<Map<String, dynamic>>()
        .map(ProductModel.fromJson)
        .toList();
  }

  @override
  Future<ProductModel> getProductById(String id) async {
    final response = await _apiClient.get(ApiEndpoints.productById(id));

    final data = response.data;
    if (data is! Map<String, dynamic>) {
      throw const ValidationException('استجابة غير صالحة لتفاصيل المنتج من الخادم.');
    }

    return ProductModel.fromJson(data);
  }
}
