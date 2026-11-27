import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/network/api_exceptions.dart';
import '../../data/models/commission_model.dart';
import '../../data/repositories/commission_repository.dart';
import '../state/commissions_state.dart';

/// Provider exposing the [CommissionsController].
final commissionsControllerProvider =
    NotifierProvider<CommissionsController, CommissionsState>(
  CommissionsController.new,
);

/// Riverpod controller managing the authenticated user's commission history.
class CommissionsController extends Notifier<CommissionsState> {
  late final CommissionRepositoryContract _repository;
  final CommissionRepositoryContract? _injectedRepository;
  int _activeRequestId = 0;

  CommissionsController({CommissionRepositoryContract? repository})
      : _injectedRepository = repository;

  @override
  CommissionsState build() {
    _repository =
        _injectedRepository ?? ref.watch(commissionRepositoryProvider);
    return const CommissionsInitial();
  }

  /// Fetches the user's commission history from [CommissionRepositoryContract].
  ///
  /// Prevents overlapping in-flight requests and preserves existing loaded
  /// commissions during pull-to-refresh.
  Future<void> loadCommissions() async {
    if (state is CommissionsLoading) return;

    final previous = state.isLoaded ? state.commissions : null;
    final requestId = ++_activeRequestId;

    state = CommissionsLoading(previousCommissions: previous);

    try {
      final commissions = await _repository.getCommissions();
      if (requestId != _activeRequestId) return;

      if (commissions.isEmpty) {
        state = const CommissionsEmpty();
      } else {
        state = CommissionsLoaded(commissions);
      }
    } on ApiException catch (e) {
      if (requestId != _activeRequestId) return;
      state = _mapApiException(e, previousCommissions: previous);
    } catch (_) {
      if (requestId != _activeRequestId) return;
      state = CommissionsError(
        'تعذر تحميل سجل العمولات. يرجى المحاولة لاحقًا.',
        errorType: CommissionsErrorType.unknown,
        previousCommissions: previous,
      );
    }
  }

  /// Pull-to-refresh preserving existing data during reload.
  Future<void> refresh() => loadCommissions();

  /// Retries loading commissions.
  Future<void> retry() => loadCommissions();

  CommissionsError _mapApiException(
    ApiException error, {
    required List<CommissionModel>? previousCommissions,
  }) {
    final preserved = previousCommissions;
    switch (error) {
      case UnauthorizedException():
        return CommissionsError(
          error.message.isNotEmpty
              ? error.message
              : 'انتهت الجلسة أو يلزم تسجيل الدخول للمتابعة.',
          errorType: CommissionsErrorType.unauthorized,
          previousCommissions: preserved,
        );
      case ForbiddenException():
        return CommissionsError(
          error.message.isNotEmpty
              ? error.message
              : 'ليس لديك صلاحية للوصول إلى العمولات.',
          errorType: CommissionsErrorType.unauthorized,
          previousCommissions: preserved,
        );
      case ValidationException():
        return CommissionsError(
          error.message.isNotEmpty
              ? error.message
              : 'استجابة غير صالحة لبيانات العمولات.',
          errorType: CommissionsErrorType.validation,
          previousCommissions: preserved,
        );
      case NetworkException():
      case RequestTimeoutException():
        return CommissionsError(
          error.message.isNotEmpty
              ? error.message
              : 'تعذر الاتصال بالخادم. يرجى التحقق من اتصالك بالإنترنت.',
          errorType: CommissionsErrorType.network,
          previousCommissions: preserved,
        );
      case ServerException():
        return CommissionsError(
          error.message.isNotEmpty
              ? error.message
              : 'حدث خطأ في الخادم. يرجى المحاولة لاحقًا.',
          errorType: CommissionsErrorType.server,
          previousCommissions: preserved,
        );
    }
  }
}
