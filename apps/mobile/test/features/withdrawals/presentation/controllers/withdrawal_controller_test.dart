import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/network/api_exceptions.dart';
import 'package:mobile/features/withdrawals/data/models/create_withdrawal_request.dart';
import 'package:mobile/features/withdrawals/data/models/withdrawal_model.dart';
import 'package:mobile/features/withdrawals/data/repositories/withdrawal_repository.dart';
import 'package:mobile/features/withdrawals/presentation/controllers/withdrawal_controller.dart';
import 'package:mobile/features/withdrawals/presentation/state/withdrawal_state.dart';

class FakeWithdrawalRepository implements WithdrawalRepositoryContract {
  Future<WithdrawalModel> Function(
    CreateWithdrawalRequest request,
    String? idempotencyKey,
  )? onCreate;
  Future<List<WithdrawalModel>> Function()? onList;
  Future<WithdrawalModel> Function(String id)? onGetById;

  int createCalls = 0;
  int listCalls = 0;
  int detailCalls = 0;
  String? lastReceivedIdempotencyKey;

  @override
  Future<WithdrawalModel> createWithdrawal(
    CreateWithdrawalRequest request, {
    String? idempotencyKey,
  }) {
    createCalls++;
    lastReceivedIdempotencyKey = idempotencyKey;
    return onCreate!(request, idempotencyKey);
  }

  @override
  Future<List<WithdrawalModel>> getWithdrawals() {
    listCalls++;
    return onList!();
  }

  @override
  Future<WithdrawalModel> getWithdrawalById(String id) {
    detailCalls++;
    return onGetById!(id);
  }
}

WithdrawalModel buildWithdrawal({
  String id = 'wd-1',
  String amount = '10000.00',
  String fee = '0.00',
  String netAmount = '10000.00',
  WithdrawalStatus status = WithdrawalStatus.pending,
}) {
  return WithdrawalModel(
    id: id,
    withdrawalNumber: 'WD-$id',
    userId: 'user-1',
    amount: amount,
    currency: 'YER',
    fee: fee,
    netAmount: netAmount,
    method: WithdrawalMethod.bankTransfer,
    rawMethod: 'BANK_TRANSFER',
    payoutDetailsSnapshot: const {
      'bankName': 'Al-Kuraimi',
      'accountHolderName': 'Ali',
      'accountNumber': '123456',
    },
    status: status,
    rawStatus: status.value,
    idempotencyKey: 'idem-$id',
    requestedAt: DateTime.parse('2026-11-27T10:00:00.000Z'),
  );
}

ProviderContainer createContainer(FakeWithdrawalRepository repo) {
  return ProviderContainer(
    overrides: [
      withdrawalRepositoryProvider.overrideWithValue(repo),
    ],
  );
}

void main() {
  group('WithdrawalController & WithdrawalState Unit Tests', () {
    const validRequest = CreateWithdrawalRequest(
      amount: '10000.00',
      method: WithdrawalMethod.bankTransfer,
      payoutDetails: {
        'bankName': 'Al-Kuraimi',
        'accountHolderName': 'Ali',
        'accountNumber': '123456',
      },
    );

    test('1. initial state makes zero repository calls', () {
      final repo = FakeWithdrawalRepository();
      final container = createContainer(repo);
      addTearDown(container.dispose);

      final state = container.read(withdrawalControllerProvider);
      expect(state, const WithdrawalInitial());
      expect(state.isInitial, isTrue);
      expect(repo.listCalls, 0);
      expect(repo.detailCalls, 0);
      expect(repo.createCalls, 0);
    });

    test('2. successful list load transitions Loading -> Loaded', () async {
      final completer = Completer<List<WithdrawalModel>>();
      final repo = FakeWithdrawalRepository()..onList = () => completer.future;
      final container = createContainer(repo);
      addTearDown(container.dispose);

      final future =
          container.read(withdrawalControllerProvider.notifier).loadWithdrawals();
      expect(container.read(withdrawalControllerProvider), isA<WithdrawalLoading>());

      completer.complete([buildWithdrawal(id: 'wd-1')]);
      await future;

      final state = container.read(withdrawalControllerProvider);
      expect(state, isA<WithdrawalLoaded>());
      expect(state.withdrawals.length, 1);
      expect(state.withdrawals.single.id, 'wd-1');
    });

    test('3. empty list yields WithdrawalEmpty (not Error)', () async {
      final repo = FakeWithdrawalRepository()..onList = () async => [];
      final container = createContainer(repo);
      addTearDown(container.dispose);

      await container.read(withdrawalControllerProvider.notifier).loadWithdrawals();

      final state = container.read(withdrawalControllerProvider);
      expect(state, isA<WithdrawalEmpty>());
      expect(state.isEmpty, isTrue);
      expect(state.isError, isFalse);
      expect(state.withdrawals, isEmpty);
    });

    test('4. loadWithdrawalDetails sets selectedWithdrawal without mixing into list', () async {
      final repo = FakeWithdrawalRepository();
      repo.onList = () async => [buildWithdrawal(id: 'wd-1')];
      repo.onGetById = (id) async => buildWithdrawal(
            id: id,
            status: WithdrawalStatus.transferred,
          );
      final container = createContainer(repo);
      addTearDown(container.dispose);

      final notifier = container.read(withdrawalControllerProvider.notifier);
      await notifier.loadWithdrawals();
      await notifier.loadWithdrawalDetails('wd-2');

      final state = container.read(withdrawalControllerProvider);
      expect(state, isA<WithdrawalLoaded>());
      expect(state.withdrawals.map((w) => w.id), ['wd-1']);
      expect(state.selectedWithdrawal?.id, 'wd-2');
      expect(state.selectedWithdrawal?.status, WithdrawalStatus.transferred);
    });

    test('5. createWithdrawal uses repository result directly and does not generate Idempotency-Key in controller', () async {
      final repo = FakeWithdrawalRepository()
        ..onCreate = (_, _) async => buildWithdrawal(
              id: 'wd-new',
              amount: '15000.00',
              fee: '0.00',
              netAmount: '15000.00',
              status: WithdrawalStatus.pending,
            );
      final container = createContainer(repo);
      addTearDown(container.dispose);

      final created = await container
          .read(withdrawalControllerProvider.notifier)
          .createWithdrawal(validRequest);

      expect(repo.createCalls, 1);
      expect(repo.lastReceivedIdempotencyKey, isNull);
      expect(created?.id, 'wd-new');
      expect(created?.netAmount, '15000.00');

      final state = container.read(withdrawalControllerProvider);
      expect(state, isA<WithdrawalLoaded>());
      expect(state.lastCreatedWithdrawal?.id, 'wd-new');
      expect(state.withdrawals.single.id, 'wd-new');
    });

    test('6-8. maps ValidationException, UnauthorizedException, NetworkException, ServerException', () async {
      final repo = FakeWithdrawalRepository();
      final container = createContainer(repo);
      addTearDown(container.dispose);
      final notifier = container.read(withdrawalControllerProvider.notifier);

      repo.onCreate = (_, _) async => throw const ValidationException('Invalid');
      await notifier.createWithdrawal(validRequest);
      expect(
        container.read(withdrawalControllerProvider).errorType,
        WithdrawalErrorType.validation,
      );

      repo.onList = () async => throw const UnauthorizedException();
      await notifier.loadWithdrawals();
      expect(
        container.read(withdrawalControllerProvider).errorType,
        WithdrawalErrorType.unauthorized,
      );

      repo.onList = () async => throw const NetworkException();
      await notifier.loadWithdrawals();
      expect(
        container.read(withdrawalControllerProvider).errorType,
        WithdrawalErrorType.network,
      );

      repo.onList = () async => throw const ServerException();
      await notifier.loadWithdrawals();
      expect(
        container.read(withdrawalControllerProvider).errorType,
        WithdrawalErrorType.server,
      );
    });

    test('9-10. refresh preserves existing list and retry recovers after failed read', () async {
      final repo = FakeWithdrawalRepository()
        ..onList = () async => [buildWithdrawal(id: 'wd-1')];
      final container = createContainer(repo);
      addTearDown(container.dispose);
      final notifier = container.read(withdrawalControllerProvider.notifier);

      await notifier.loadWithdrawals();

      final refreshCompleter = Completer<List<WithdrawalModel>>();
      repo.onList = () => refreshCompleter.future;

      final refreshFuture = notifier.refreshWithdrawals();
      final loading = container.read(withdrawalControllerProvider) as WithdrawalLoading;
      expect(loading.isRefreshing, isTrue);
      expect(loading.previousWithdrawals?.single.id, 'wd-1');

      refreshCompleter.completeError(const NetworkException());
      await refreshFuture;
      expect(container.read(withdrawalControllerProvider).errorType, WithdrawalErrorType.network);
      expect(container.read(withdrawalControllerProvider).withdrawals.single.id, 'wd-1');

      repo.onList = () async => [
            buildWithdrawal(id: 'wd-2'),
            buildWithdrawal(id: 'wd-1'),
          ];
      await notifier.retry();
      expect(container.read(withdrawalControllerProvider).withdrawals.length, 2);
    });

    test('11. prevents concurrent requests while a request is already in flight', () async {
      final completer = Completer<List<WithdrawalModel>>();
      final repo = FakeWithdrawalRepository()..onList = () => completer.future;
      final container = createContainer(repo);
      addTearDown(container.dispose);
      final notifier = container.read(withdrawalControllerProvider.notifier);

      final f1 = notifier.loadWithdrawals();
      final f2 = notifier.refreshWithdrawals();
      final f3 = notifier.loadWithdrawalDetails('wd-1');
      final f4 = notifier.createWithdrawal(validRequest);

      expect(repo.listCalls, 1);
      expect(repo.detailCalls, 0);
      expect(repo.createCalls, 0);

      completer.complete([buildWithdrawal()]);
      await Future.wait([f1, f2, f3, f4]);
    });

    test('12. ignores stale response if state/container is invalidated or superseded', () async {
      final slowCompleter = Completer<List<WithdrawalModel>>();
      final repo = FakeWithdrawalRepository()..onList = () => slowCompleter.future;
      final container = createContainer(repo);
      addTearDown(container.dispose);

      final future =
          container.read(withdrawalControllerProvider.notifier).loadWithdrawals();
      expect(container.read(withdrawalControllerProvider), isA<WithdrawalLoading>());

      // Reset provider state to simulate superseding request / invalidation
      container.invalidate(withdrawalControllerProvider);
      expect(container.read(withdrawalControllerProvider), const WithdrawalInitial());

      // Complete the stale request; it must not overwrite the invalidated controller state
      slowCompleter.complete([buildWithdrawal(id: 'stale-wd')]);
      await future;
      expect(container.read(withdrawalControllerProvider), const WithdrawalInitial());
    });
  });
}
