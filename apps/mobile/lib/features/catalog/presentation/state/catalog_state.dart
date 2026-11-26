import '../../data/models/product_model.dart';

/// Represents the state of the product catalog.
sealed class CatalogState {
  const CatalogState();
}

/// Initial state before any catalog fetch has started.
class CatalogInitial extends CatalogState {
  const CatalogInitial();

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is CatalogInitial && runtimeType == other.runtimeType;

  @override
  int get hashCode => runtimeType.hashCode;
}

/// Loading state while products are being fetched from the backend.
class CatalogLoading extends CatalogState {
  const CatalogLoading();

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is CatalogLoading && runtimeType == other.runtimeType;

  @override
  int get hashCode => runtimeType.hashCode;
}

/// Success state holding the fetched products list.
class CatalogSuccess extends CatalogState {
  final List<ProductModel> products;

  const CatalogSuccess(this.products);

  /// Helper indicating if the catalog contains zero products.
  bool get isEmpty => products.isEmpty;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is CatalogSuccess &&
          runtimeType == other.runtimeType &&
          _listEquals(products, other.products);

  @override
  int get hashCode => Object.hashAll(products);

  static bool _listEquals(List<ProductModel> a, List<ProductModel> b) {
    if (a.length != b.length) return false;
    for (var i = 0; i < a.length; i++) {
      if (a[i] != b[i]) return false;
    }
    return true;
  }
}

/// Error state when the catalog fetch fails.
class CatalogError extends CatalogState {
  final String message;

  const CatalogError(this.message);

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is CatalogError &&
          runtimeType == other.runtimeType &&
          message == other.message;

  @override
  int get hashCode => message.hashCode;
}
