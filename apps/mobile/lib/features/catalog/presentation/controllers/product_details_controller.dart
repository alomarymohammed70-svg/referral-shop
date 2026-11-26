import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/network/api_exceptions.dart';
import '../../data/models/product_model.dart';
import '../../data/repositories/product_repository.dart';
import '../state/product_details_state.dart';

/// Provider exposing [ProductDetailsController].
final productDetailsControllerProvider =
    NotifierProvider<ProductDetailsController, ProductDetailsState>(
  ProductDetailsController.new,
);

/// Optional future provider for direct async binding to a single product by ID.
final productDetailsFutureProvider =
    FutureProvider.family<ProductModel, String>((ref, id) async {
  final repository = ref.watch(productRepositoryProvider);
  return repository.getProductById(id);
});

/// Controller managing the state of a single product's details.
class ProductDetailsController extends Notifier<ProductDetailsState> {
  late final ProductRepositoryContract _repository;
  final ProductRepositoryContract? _injectedRepository;

  ProductDetailsController({ProductRepositoryContract? repository})
      : _injectedRepository = repository;

  @override
  ProductDetailsState build() {
    _repository = _injectedRepository ?? ref.watch(productRepositoryProvider);
    return const ProductDetailsInitial();
  }

  /// Fetches product details by product ID from the repository.
  Future<void> loadProduct(String id) async {
    state = const ProductDetailsLoading();

    try {
      final product = await _repository.getProductById(id);
      state = ProductDetailsSuccess(product);
    } on ApiException catch (e) {
      state = ProductDetailsError(e.message);
    } catch (_) {
      state = const ProductDetailsError('تعذر تحميل تفاصيل المنتج. يرجى المحاولة لاحقاً.');
    }
  }

  /// Refreshes the product details.
  Future<void> refresh(String id) => loadProduct(id);
}
