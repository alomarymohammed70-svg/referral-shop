import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../data/exceptions/order_exceptions.dart';
import '../../data/repositories/order_repository.dart';
import '../state/orders_list_state.dart';

/// Provider exposing the [OrdersListController].
final ordersListControllerProvider =
    NotifierProvider<OrdersListController, OrdersListState>(
  OrdersListController.new,
);

/// Controller managing the state of the user's order history list.
class OrdersListController extends Notifier<OrdersListState> {
  late final OrderRepositoryContract _repository;
  final OrderRepositoryContract? _injectedRepository;

  OrdersListController({OrderRepositoryContract? repository})
      : _injectedRepository = repository;

  @override
  OrdersListState build() {
    _repository = _injectedRepository ?? ref.watch(orderRepositoryProvider);
    return const OrdersListInitial();
  }

  /// Fetches the user's orders from the repository.
  ///
  /// Prevents concurrent in-flight requests and preserves existing loaded orders
  /// during refresh.
  Future<void> loadOrders() async {
    // Prevent overlapping execution
    if (state is OrdersListLoading) return;

    final currentOrders = (state is OrdersListLoaded)
        ? (state as OrdersListLoaded).orders
        : null;

    state = OrdersListLoading(previousOrders: currentOrders);

    try {
      final orders = await _repository.getMyOrders();
      if (orders.isEmpty) {
        state = const OrdersListEmpty();
      } else {
        state = OrdersListLoaded(orders);
      }
    } on OrderUnauthorizedException catch (e) {
      state = OrdersListError(
        e.message.isNotEmpty
            ? e.message
            : 'انتهت الجلسة أو يلزم تسجيل الدخول لعرض الطلبات.',
        errorType: OrdersListErrorType.unauthorized,
        previousOrders: currentOrders,
      );
    } on OrderNotFoundException catch (e) {
      state = OrdersListError(
        e.message.isNotEmpty ? e.message : 'لم يتم العثور على الطلبات المطلوبة.',
        errorType: OrdersListErrorType.notFound,
        previousOrders: currentOrders,
      );
    } on OrderValidationException catch (e) {
      state = OrdersListError(
        e.message,
        errorType: OrdersListErrorType.validation,
        previousOrders: currentOrders,
      );
    } on OrderConflictException catch (e) {
      state = OrdersListError(
        e.message,
        errorType: OrdersListErrorType.conflict,
        previousOrders: currentOrders,
      );
    } on OrderNetworkException catch (e) {
      state = OrdersListError(
        e.message.isNotEmpty
            ? e.message
            : 'تعذر الاتصال بالخادم. يرجى التحقق من اتصالك بالإنترنت.',
        errorType: OrdersListErrorType.network,
        previousOrders: currentOrders,
      );
    } on OrderServerException catch (e) {
      state = OrdersListError(
        e.message.isNotEmpty
            ? e.message
            : 'حدث خطأ في الخادم. يرجى المحاولة لاحقاً.',
        errorType: OrdersListErrorType.server,
        previousOrders: currentOrders,
      );
    } catch (_) {
      state = OrdersListError(
        'تعذر تحميل قائمة الطلبات. يرجى المحاولة لاحقاً.',
        errorType: OrdersListErrorType.unknown,
        previousOrders: currentOrders,
      );
    }
  }

  /// Refreshes the orders list while preserving existing data during loading.
  Future<void> refresh() => loadOrders();

  /// Retries fetching the orders list.
  Future<void> retry() => loadOrders();
}
