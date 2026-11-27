import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/network/api_exceptions.dart';
import '../../data/models/create_withdrawal_request.dart';
import '../../data/models/withdrawal_model.dart';
import '../../data/repositories/withdrawal_repository.dart';
import '../state/withdrawal_state.dart';

/// Provider exposing [WithdrawalController].
final withdrawalControllerProvider =
    NotifierProvider<WithdrawalController, WithdrawalState>(
  WithdrawalController.new,
);

/// Riverpod controller managing withdrawal list, details, and creation.
class WithdrawalController extends Notifier<WithdrawalState> {
  late WithdrawalRepositoryContract _repository;
  final WithdrawalRepositoryContract? _injectedRepository;
  int _activeRequestId = 0;
  String? _lastDetailId;

  WithdrawalController({WithdrawalRepositoryContract? repository})
      : _injectedRepository = repository;

  @override
  WithdrawalState build() {
    _repository =
        _injectedRepository ?? ref.watch(withdrawalRepositoryProvider);
    ref.onDispose(() {
      _activeRequestId++;
    });
    return const WithdrawalInitial();
  }

  /// Loads the authenticated user's withdrawal history.
  Future<void> loadWithdrawals() async {
    if (state is WithdrawalLoading) return;

    _lastDetailId = null;
    final previousWithdrawals = _preservedWithdrawals();
    final previousSelected = state.selectedWithdrawal;
    final requestId = ++_activeRequestId;

    state = WithdrawalLoading(
      previousWithdrawals: previousWithdrawals,
      previousSelectedWithdrawal: previousSelected,
    );

    try {
      final list = await _repository.getWithdrawals();
      if (requestId != _activeRequestId) return;

      if (list.isEmpty) {
        state = WithdrawalEmpty(selectedWithdrawal: previousSelected);
      } else {
        state = WithdrawalLoaded(
          withdrawals: list,
          selectedWithdrawal: previousSelected,
        );
      }
    } on ApiException catch (e) {
      if (requestId != _activeRequestId) return;
      state = _mapApiException(
        e,
        previousWithdrawals: previousWithdrawals,
        previousSelected: previousSelected,
      );
    } catch (_) {
      if (requestId != _activeRequestId) return;
      state = WithdrawalError(
        'تعذر تحميل طلبات السحب. يرجى المحاولة لاحقًا.',
        errorType: WithdrawalErrorType.unknown,
        previousWithdrawals: previousWithdrawals,
        previousSelectedWithdrawal: previousSelected,
      );
    }
  }

  /// Loads a single withdrawal's details without mixing it into the list.
  Future<void> loadWithdrawalDetails(String id) async {
    if (state is WithdrawalLoading) return;

    _lastDetailId = id;
    final previousWithdrawals = _preservedWithdrawals();
    final previousSelected = state.selectedWithdrawal;
    final requestId = ++_activeRequestId;

    state = WithdrawalLoading(
      previousWithdrawals: previousWithdrawals,
      previousSelectedWithdrawal: previousSelected,
    );

    try {
      final detail = await _repository.getWithdrawalById(id);
      if (requestId != _activeRequestId) return;

      if (previousWithdrawals != null && previousWithdrawals.isNotEmpty) {
        state = WithdrawalLoaded(
          withdrawals: previousWithdrawals,
          selectedWithdrawal: detail,
        );
      } else if (previousWithdrawals != null && previousWithdrawals.isEmpty) {
        state = WithdrawalEmpty(selectedWithdrawal: detail);
      } else {
        state = WithdrawalLoaded(
          withdrawals: const [],
          selectedWithdrawal: detail,
        );
      }
    } on ApiException catch (e) {
      if (requestId != _activeRequestId) return;
      state = _mapApiException(
        e,
        previousWithdrawals: previousWithdrawals,
        previousSelected: previousSelected,
      );
    } catch (_) {
      if (requestId != _activeRequestId) return;
      state = WithdrawalError(
        'تعذر تحميل تفاصيل السحب. يرجى المحاولة لاحقًا.',
        errorType: WithdrawalErrorType.unknown,
        previousWithdrawals: previousWithdrawals,
        previousSelectedWithdrawal: previousSelected,
      );
    }
  }

  /// Submits a withdrawal request via [WithdrawalRepositoryContract].
  ///
  /// Idempotency-Key generation/preservation is delegated strictly to the
  /// repository layer; this controller never calculates financial amounts.
  Future<WithdrawalModel?> createWithdrawal(
    CreateWithdrawalRequest request, {
    String? idempotencyKey,
  }) async {
    if (state is WithdrawalLoading) return null;

    _lastDetailId = null;
    final previousWithdrawals = _preservedWithdrawals();
    final previousSelected = state.selectedWithdrawal;
    final requestId = ++_activeRequestId;

    state = WithdrawalLoading(
      previousWithdrawals: previousWithdrawals,
      previousSelectedWithdrawal: previousSelected,
      isSubmitting: true,
    );

    try {
      final created = await _repository.createWithdrawal(
        request,
        idempotencyKey: idempotencyKey,
      );
      if (requestId != _activeRequestId) return null;

      final existing = previousWithdrawals ?? const <WithdrawalModel>[];
      final updatedList = existing.any((w) => w.id == created.id)
          ? existing
          : <WithdrawalModel>[created, ...existing];

      state = WithdrawalLoaded(
        withdrawals: updatedList,
        selectedWithdrawal: created,
        lastCreatedWithdrawal: created,
      );
      return created;
    } on ApiException catch (e) {
      if (requestId != _activeRequestId) return null;
      state = _mapApiException(
        e,
        previousWithdrawals: previousWithdrawals,
        previousSelected: previousSelected,
      );
      return null;
    } catch (_) {
      if (requestId != _activeRequestId) return null;
      state = WithdrawalError(
        'تعذر إرسال طلب السحب. يرجى المحاولة لاحقًا.',
        errorType: WithdrawalErrorType.unknown,
        previousWithdrawals: previousWithdrawals,
        previousSelectedWithdrawal: previousSelected,
      );
      return null;
    }
  }

  /// Refreshes the withdrawal list while preserving existing data.
  Future<void> refreshWithdrawals() => loadWithdrawals();

  /// Retries the last failed read operation.
  Future<void> retry() {
    final detailId = _lastDetailId;
    if (detailId != null) {
      return loadWithdrawalDetails(detailId);
    }
    return loadWithdrawals();
  }

  List<WithdrawalModel>? _preservedWithdrawals() {
    return switch (state) {
      WithdrawalLoaded(:final withdrawals) => withdrawals,
      WithdrawalEmpty() => const [],
      WithdrawalLoading(:final previousWithdrawals) => previousWithdrawals,
      WithdrawalError(:final previousWithdrawals) => previousWithdrawals,
      _ => null,
    };
  }

  WithdrawalError _mapApiException(
    ApiException error, {
    required List<WithdrawalModel>? previousWithdrawals,
    required WithdrawalModel? previousSelected,
  }) {
    switch (error) {
      case UnauthorizedException():
      case ForbiddenException():
        return WithdrawalError(
          error.message.isNotEmpty
              ? error.message
              : 'انتهت الجلسة أو يلزم تسجيل الدخول للمتابعة.',
          errorType: WithdrawalErrorType.unauthorized,
          previousWithdrawals: previousWithdrawals,
          previousSelectedWithdrawal: previousSelected,
        );
      case ValidationException():
        return WithdrawalError(
          error.message.isNotEmpty
              ? error.message
              : 'بيانات طلب السحب غير صالحة.',
          errorType: WithdrawalErrorType.validation,
          previousWithdrawals: previousWithdrawals,
          previousSelectedWithdrawal: previousSelected,
        );
      case NetworkException():
      case RequestTimeoutException():
        return WithdrawalError(
          error.message.isNotEmpty
              ? error.message
              : 'تعذر الاتصال بالخادم. يرجى التحقق من اتصالك بالإنترنت.',
          errorType: WithdrawalErrorType.network,
          previousWithdrawals: previousWithdrawals,
          previousSelectedWithdrawal: previousSelected,
        );
      case ServerException():
        return WithdrawalError(
          error.message.isNotEmpty
              ? error.message
              : 'حدث خطأ في الخادم. يرجى المحاولة لاحقًا.',
          errorType: WithdrawalErrorType.server,
          previousWithdrawals: previousWithdrawals,
          previousSelectedWithdrawal: previousSelected,
        );
    }
  }
}
