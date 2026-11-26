/// Base exception class for all cart-related domain errors.
abstract class CartException implements Exception {
  final String message;
  const CartException(this.message);

  @override
  String toString() => message;
}

/// Thrown when an invalid (zero or negative) quantity is supplied.
class InvalidCartQuantityException extends CartException {
  const InvalidCartQuantityException([
    super.message = 'يجب أن تكون كمية المنتج في السلة أكبر من صفر.',
  ]);
}

/// Thrown when attempting to add an unavailable product to the cart.
class ProductUnavailableException extends CartException {
  const ProductUnavailableException([
    super.message = 'لا يمكن إضافة منتج غير متاح إلى السلة.',
  ]);
}

/// Thrown when attempting to update or access a cart item that does not exist.
class CartItemNotFoundException extends CartException {
  const CartItemNotFoundException([
    super.message = 'العنصر المطلوب غير موجود في السلة.',
  ]);
}
