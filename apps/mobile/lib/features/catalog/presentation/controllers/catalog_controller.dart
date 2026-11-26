import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/network/api_exceptions.dart';
import '../../data/repositories/product_repository.dart';
import '../state/catalog_state.dart';

/// Provider exposing the [CatalogController].
final catalogControllerProvider =
    NotifierProvider<CatalogController, CatalogState>(CatalogController.new);

/// Controller managing the state of the public product catalog.
class CatalogController extends Notifier<CatalogState> {
  late final ProductRepositoryContract _repository;
  final ProductRepositoryContract? _injectedRepository;

  CatalogController({ProductRepositoryContract? repository})
      : _injectedRepository = repository;

  @override
  CatalogState build() {
    _repository = _injectedRepository ?? ref.watch(productRepositoryProvider);
    return const CatalogInitial();
  }

  /// Fetches the list of publicly available products from the repository.
  Future<void> loadProducts() async {
    state = const CatalogLoading();

    try {
      final products = await _repository.getProducts();
      state = CatalogSuccess(products);
    } on ApiException catch (e) {
      state = CatalogError(e.message);
    } catch (_) {
      state = const CatalogError('تعذر تحميل قائمة المنتجات. يرجى المحاولة لاحقاً.');
    }
  }

  /// Refreshes the product catalog.
  Future<void> refresh() => loadProducts();
}
