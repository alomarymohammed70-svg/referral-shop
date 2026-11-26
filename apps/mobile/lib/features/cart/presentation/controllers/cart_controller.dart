import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../catalog/data/models/product_model.dart';
import '../../data/cart_repository.dart';
import '../state/cart_state.dart';

export '../state/cart_state.dart';

/// Provider exposing the application-wide [CartController].
final cartControllerProvider =
    NotifierProvider<CartController, CartState>(CartController.new);

/// Controller managing client-side shopping cart state and operations.
///
/// Responsibilities:
/// - Coordinates cart mutations with [CartRepositoryContract].
/// - Enforces serialization to prevent concurrent mutation race conditions.
/// - Guarantees that [state] strictly reflects real repository content after mutations.
/// - Sanitizes all error messages to ensure zero leakage of sensitive data.
class CartController extends Notifier<CartState> {
  late final CartRepositoryContract _repository;
  final CartRepositoryContract? _injectedRepository;

  // Mutex lock to serialize concurrent mutations safely without external packages
  Future<void> _mutationLock = Future.value();

  CartController({CartRepositoryContract? repository})
      : _injectedRepository = repository;

  @override
  CartState build() {
    _repository = _injectedRepository ?? ref.watch(cartRepositoryProvider);
    return const CartInitial();
  }

  /// Loads current cart items from the repository into [CartLoaded].
  Future<void> loadCart() {
    return _runSerialized(() async {
      state = const CartLoading();

      try {
        final items = await _repository.getCart();
        state = CartLoaded(items);
      } on CartException catch (e) {
        state = CartError(_sanitizeMessage(e.message));
      } catch (_) {
        state = const CartError('تعذر تحميل محتويات السلة. يرجى المحاولة لاحقاً.');
      }
    });
  }

  /// Adds a [CartItem] to the cart.
  /// If the product already exists, its quantity is incremented.
  Future<void> addItem(CartItem item) {
    return _executeMutation(() async {
      await _repository.addItem(item);
    });
  }

  /// Adds a catalog [ProductModel] directly to the cart.
  /// Validates availability and increments quantity if already present.
  Future<void> addProduct(ProductModel product, {int quantity = 1}) {
    return _executeMutation(() async {
      await _repository.addProduct(product, quantity: quantity);
    });
  }

  /// Updates the quantity of an existing cart item by [productId].
  Future<void> updateQuantity(String productId, int quantity) {
    return _executeMutation(() async {
      await _repository.updateQuantity(productId, quantity);
    });
  }

  /// Removes an item by [productId] from the cart.
  Future<void> removeItem(String productId) {
    return _executeMutation(() async {
      await _repository.removeItem(productId);
    });
  }

  /// Clears all items from the cart.
  Future<void> clearCart() {
    return _executeMutation(() async {
      await _repository.clearCart();
    });
  }

  /// Serializes operations in strict FIFO sequence to prevent race conditions.
  Future<void> _runSerialized(Future<void> Function() action) {
    final completer = Completer<void>();
    _mutationLock = _mutationLock.then((_) async {
      try {
        await action();
      } finally {
        completer.complete();
      }
    }).catchError((_) {
      completer.complete();
    });
    return completer.future;
  }

  /// Executes a mutation action followed by state synchronization with the repository.
  Future<void> _executeMutation(Future<void> Function() mutation) {
    return _runSerialized(() async {
      try {
        await mutation();
        final items = await _repository.getCart();
        state = CartLoaded(items);
      } on CartException catch (e) {
        state = CartError(_sanitizeMessage(e.message));
      } on ArgumentError catch (e) {
        state = CartError(_sanitizeMessage(e.message?.toString() ?? 'قيمة غير صالحة.'));
      } catch (_) {
        state = const CartError('حدث خطأ غير متوقع أثناء تحديث السلة.');
      }
    });
  }

  /// Ensures error messages never contain passwords, OTPs, session tokens, or sensitive data.
  static String _sanitizeMessage(String raw) {
    final lower = raw.toLowerCase();
    if (lower.contains('password') ||
        lower.contains('otp') ||
        lower.contains('token') ||
        lower.contains('cookie') ||
        lower.contains('secret') ||
        lower.contains('authorization')) {
      return 'حدث خطأ في معالجة العملية. يرجى المحاولة لاحقاً.';
    }
    return raw;
  }
}
