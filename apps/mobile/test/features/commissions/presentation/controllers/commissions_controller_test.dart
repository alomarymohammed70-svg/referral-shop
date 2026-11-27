import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/network/api_exceptions.dart';
import 'package:mobile/features/commissions/data/models/commission_model.dart';
import 'package:mobile/features/commissions/data/repositories/commission_repository.dart';
import 'package:mobile/features/commissions/presentation/controllers/commissions_controller.dart';
import 'package:mobile/features/commissions/presentation/state/commissions_state.dart';

class FakeCommissionRepository implements CommissionRepositoryContract {
  Future<List<CommissionModel>> Function()? onGetCommissions;
  int getCommissionsCalls = 0;

  @override
  Future<List<CommissionModel>> getCommissions() {
    getCommissionsCalls++;
    return onGetCommissions!();
  }
}

CommissionModel buildCommission({
  String id = 'comm-1',
  String amount = '2000.50',
  CommissionStatus status = CommissionStatus.held,
}) {
  return CommissionModel(
    id: id,
    orderId: 'ord-1',
    orderNumber: 'ORD-2026-000044',
    level: 1,
    rate: '0.2000',
    amount: amount,
    eligibleBaseAmount: '10002.50',
    currency: 'YER',
    status: status,
    rawStatus: status.value,
    createdAt: DateTime.parse('2026-11-26T18:14:00.000Z'),
    completedAt: DateTime.parse('2026-11-26T18:14:00.000Z'),
    eligibleAt: DateTime.parse('2026-12-03T18:14:00.000Z'),
    ledgerCreatedAt: null,
  );
}

ProviderContainer createContainer(FakeCommissionRepository repo) {
  return ProviderContainer(
    overrides: [
      commissionRepositoryProvider.overrideWithValue(repo),
    ],
  );
}

void main() {
  group('CommissionsController & CommissionsState Unit Tests', () {
    test('1. Initial state makes zero repository calls', () {
      final repo = FakeCommissionRepository();
      final container = createContainer(repo);
      addTearDown(container.dispose);

      final state = container.read(commissionsControllerProvider);
      expect(state, const CommissionsInitial());
      expect(state.isInitial, isTrue);
      expect(repo.getCommissionsCalls, 0);
    });

    test('2-3. Loading -> Loaded preserves String financial values', () async {
      final completer = Completer<List<CommissionModel>>();
      final repo = FakeCommissionRepository()
        ..onGetCommissions = () => completer.future;

      final container = createContainer(repo);
      addTearDown(container.dispose);

      final future = container
          .read(commissionsControllerProvider.notifier)
          .loadCommissions();
      expect(
        container.read(commissionsControllerProvider),
        isA<CommissionsLoading>(),
      );

      completer.complete([buildCommission(amount: '2000.50')]);
      await future;

      final state = container.read(commissionsControllerProvider);
      expect(state, isA<CommissionsLoaded>());
      expect(state.commissions.single.amount, isA<String>());
      expect(state.commissions.single.amount, '2000.50');
      expect(state.commissions.single.rate, isA<String>());
      expect(state.commissions.single.eligibleBaseAmount, isA<String>());
    });

    test('4. Empty commission list yields CommissionsEmpty (not Error)', () async {
      final repo = FakeCommissionRepository()..onGetCommissions = () async => [];

      final container = createContainer(repo);
      addTearDown(container.dispose);

      await container
          .read(commissionsControllerProvider.notifier)
          .loadCommissions();

      final state = container.read(commissionsControllerProvider);
      expect(state, const CommissionsEmpty());
      expect(state.isEmpty, isTrue);
      expect(state.isError, isFalse);
    });

    test('5. API error yields CommissionsError', () async {
      final repo = FakeCommissionRepository()
        ..onGetCommissions = () async => throw const ServerException();

      final container = createContainer(repo);
      addTearDown(container.dispose);

      await container
          .read(commissionsControllerProvider.notifier)
          .loadCommissions();

      final state = container.read(commissionsControllerProvider);
      expect(state, isA<CommissionsError>());
      expect(state.errorType, CommissionsErrorType.server);
    });

    test('6. 401 UnauthorizedException maps to CommissionsErrorType.unauthorized', () async {
      final repo = FakeCommissionRepository()
        ..onGetCommissions = () async => throw const UnauthorizedException();

      final container = createContainer(repo);
      addTearDown(container.dispose);

      await container
          .read(commissionsControllerProvider.notifier)
          .loadCommissions();

      final state = container.read(commissionsControllerProvider);
      expect(state, isA<CommissionsError>());
      expect(state.errorType, CommissionsErrorType.unauthorized);
    });

    test('7. refresh preserves previous commissions during loading and updates on success', () async {
      final repo = FakeCommissionRepository()
        ..onGetCommissions = () async => [buildCommission(id: 'comm-1')];

      final container = createContainer(repo);
      addTearDown(container.dispose);

      await container
          .read(commissionsControllerProvider.notifier)
          .loadCommissions();

      final completer = Completer<List<CommissionModel>>();
      repo.onGetCommissions = () => completer.future;

      final refreshFuture =
          container.read(commissionsControllerProvider.notifier).refresh();
      final loading = container.read(commissionsControllerProvider);
      expect(loading, isA<CommissionsLoading>());
      expect((loading as CommissionsLoading).isRefreshing, isTrue);
      expect(loading.commissions.single.id, 'comm-1');

      completer.complete([
        buildCommission(id: 'comm-2'),
        buildCommission(id: 'comm-1', status: CommissionStatus.eligible),
      ]);
      await refreshFuture;

      final loaded = container.read(commissionsControllerProvider);
      expect(loaded, isA<CommissionsLoaded>());
      expect(loaded.commissions.length, 2);
    });

    test('8. refresh failure preserves previous commissions on CommissionsError', () async {
      final repo = FakeCommissionRepository()
        ..onGetCommissions = () async => [buildCommission(id: 'comm-1')];

      final container = createContainer(repo);
      addTearDown(container.dispose);

      await container
          .read(commissionsControllerProvider.notifier)
          .loadCommissions();

      repo.onGetCommissions = () async => throw const NetworkException();
      await container.read(commissionsControllerProvider.notifier).refresh();

      final state = container.read(commissionsControllerProvider);
      expect(state, isA<CommissionsError>());
      expect(state.errorType, CommissionsErrorType.network);
      expect(state.commissions.single.id, 'comm-1');
    });

    test('9. concurrent loadCommissions/refresh calls only execute once', () async {
      final completer = Completer<List<CommissionModel>>();
      final repo = FakeCommissionRepository()
        ..onGetCommissions = () => completer.future;

      final container = createContainer(repo);
      addTearDown(container.dispose);

      final notifier = container.read(commissionsControllerProvider.notifier);
      final f1 = notifier.loadCommissions();
      final f2 = notifier.refresh();
      final f3 = notifier.retry();

      expect(repo.getCommissionsCalls, 1);

      completer.complete([buildCommission()]);
      await Future.wait([f1, f2, f3]);

      expect(container.read(commissionsControllerProvider), isA<CommissionsLoaded>());
    });
  });
}
