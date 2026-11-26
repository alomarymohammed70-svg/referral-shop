import '../../data/models/product_model.dart';

/// Represents the state of the product details screen.
sealed class ProductDetailsState {
  const ProductDetailsState();
}

/// Initial state before fetching the product.
class ProductDetailsInitial extends ProductDetailsState {
  const ProductDetailsInitial();

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is ProductDetailsInitial && runtimeType == other.runtimeType;

  @override
  int get hashCode => runtimeType.hashCode;
}

/// Loading state while fetching product details by ID.
class ProductDetailsLoading extends ProductDetailsState {
  const ProductDetailsLoading();

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is ProductDetailsLoading && runtimeType == other.runtimeType;

  @override
  int get hashCode => runtimeType.hashCode;
}

/// Success state holding the fetched product details.
class ProductDetailsSuccess extends ProductDetailsState {
  final ProductModel product;

  const ProductDetailsSuccess(this.product);

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is ProductDetailsSuccess &&
          runtimeType == other.runtimeType &&
          product == other.product;

  @override
  int get hashCode => product.hashCode;
}

/// Error state when fetching product details fails.
class ProductDetailsError extends ProductDetailsState {
  final String message;

  const ProductDetailsError(this.message);

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is ProductDetailsError &&
          runtimeType == other.runtimeType &&
          message == other.message;

  @override
  int get hashCode => message.hashCode;
}
