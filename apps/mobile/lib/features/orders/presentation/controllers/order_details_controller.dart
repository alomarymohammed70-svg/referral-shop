import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../data/exceptions/order_exceptions.dart';
import '../../data/models/order_model.dart';
import '../../data/repositories/order_repository.dart';
import '../state/order_details_state.dart';

/// Provider exposing the [OrderDetailsController].
final orderDetailsControllerProvider =
    NotifierProvider<OrderDetailsController, OrderDetailsState>(
  OrderDetailsController.new,
);

/// Optional future provider for direct async binding to order details by ID.
final orderDetailsFutureProvider =
    FutureProvider.family<OrderModel, String>((ref, id) async {
  final repository = ref.watch(orderRepositoryProvider);
  return repository.getOrderById(id);
});

/// Controller managing the state of an individual order's details.
class OrderDetailsController extends Notifier<OrderDetailsState> {
  late final OrderRepositoryContract _repository;
  final OrderRepositoryContract? _injectedRepository;
  String? _activeOrderId;

  OrderDetailsController({OrderRepositoryContract? repository})
      : _injectedRepository = repository;

  @override
  OrderDetailsState build() {
    _repository = _injectedRepository ?? ref.watch(orderRepositoryProvider);
    return const OrderDetailsInitial();
  }

  /// The order ID that was last requested or is currently loaded.
  String? get activeOrderId => _activeOrderId;

  /// Fetches order details for [id] from the repository.
  ///
  /// Prevents duplicate requests if already loading the same order ID.
  Future<void> loadOrder(String id) async {
    final cleanId = id.trim();
    if (cleanId.isEmpty) return;

    // Duplicate in-flight load prevention
    if (state is OrderDetailsLoading && _activeOrderId == cleanId) {
      return;
    }

    _activeOrderId = cleanId;
    state = OrderDetailsLoading(orderId: cleanId);

    try {
      final order = await _repository.getOrderById(cleanId);
      state = OrderDetailsSuccess(order);
    } on OrderNotFoundException catch (e) {
      state = OrderDetailsNotFound(
        orderId: cleanId,
        message: e.message.isNotEmpty
            ? e.message
            : 'لم يتم العثور على الطلب المطلوب.',
      );
    } on OrderUnauthorizedException catch (e) {
      state = OrderDetailsError(
        e.message.isNotEmpty
            ? e.message
            : 'انتهت الجلسة أو يلزم تسجيل الدخول لعرض تفاصيل الطلب.',
        errorType: OrderDetailsErrorType.unauthorized,
        orderId: cleanId,
      );
    } on OrderNetworkException catch (e) {
      state = OrderDetailsError(
        e.message.isNotEmpty
            ? e.message
            : 'تعذر الاتصال بالخادم. يرجى التحقق من اتصالك بالإنترنت.',
        errorType: OrderDetailsErrorType.network,
        orderId: cleanId,
      );
    } on OrderServerException catch (e) {
      state = OrderDetailsError(
        e.message.isNotEmpty
            ? e.message
            : 'حدث خطأ في الخادم. يرجى المحاولة لاحقاً.',
        errorType: OrderDetailsErrorType.server,
        orderId: cleanId,
      );
    } on OrderValidationException catch (e) {
      state = OrderDetailsError(
        e.message,
        errorType: OrderDetailsErrorType.validation,
        orderId: cleanId,
      );
    } on OrderConflictException catch (e) {
      state = OrderDetailsError(
        e.message,
        errorType: OrderDetailsErrorType.conflict,
        orderId: cleanId,
      );
    } catch (_) {
      state = OrderDetailsError(
        'حدث خطأ غير متوقع أثناء استرجاع تفاصيل الطلب.',
        errorType: OrderDetailsErrorType.unknown,
        orderId: cleanId,
      );
    }
  }

  /// Retries fetching the active order.
  Future<void> retry() async {
    if (_activeOrderId != null) {
      await loadOrder(_activeOrderId!);
    }
  }

  /// Refreshes the active order details.
  Future<void> refresh() => retry();
}
