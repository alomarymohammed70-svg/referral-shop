import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/network/api_exceptions.dart';
import 'package:mobile/features/referrals/data/models/downline_model.dart';
import 'package:mobile/features/referrals/data/repositories/referral_repository.dart';
import 'package:mobile/features/referrals/presentation/controllers/referral_controller.dart';
import 'package:mobile/features/referrals/presentation/state/referral_state.dart';

class FakeReferralRepository implements ReferralRepositoryContract {
  Future<DownlineResponseModel> Function({
    int? level,
    int limit,
    int offset,
  })? onGetDownline;

  int getDownlineCalls = 0;
  final List<int?> requestedLevels = [];
  final List<int> requestedOffsets = [];

  @override
  Future<DownlineResponseModel> getDownline({
    int? level,
    int limit = 20,
    int offset = 0,
  }) {
    getDownlineCalls++;
    requestedLevels.add(level);
    requestedOffsets.add(offset);
    if (onGetDownline != null) {
      return onGetDownline!(level: level, limit: limit, offset: offset);
    }
    return Future.value(
      const DownlineResponseModel(
        summary: DownlineSummaryModel(
          totalCount: 0,
          level1Count: 0,
          level2Count: 0,
          level3Count: 0,
        ),
        items: [],
        limit: 20,
        offset: 0,
        hasMore: false,
      ),
    );
  }
}

DownlineSummaryModel _sampleSummary({int total = 3}) => DownlineSummaryModel(
      totalCount: total,
      level1Count: 1,
      level2Count: 1,
      level3Count: 1,
    );

DownlineItemModel _sampleItem({
  String code = 'REF-1',
  int level = 1,
}) =>
    DownlineItemModel(
      level: level,
      maskedPhone: '770***001',
      referralCode: code,
      status: 'ACTIVE',
      joinedAt: DateTime.parse('2026-11-27T10:00:00.000Z'),
    );

ProviderContainer _makeContainer(FakeReferralRepository repo) {
  final container = ProviderContainer(
    overrides: [
      referralRepositoryProvider.overrideWithValue(repo),
    ],
  );
  addTearDown(container.dispose);
  return container;
}

void main() {
  group('ReferralController Tests', () {
    test('starts in ReferralInitial state', () {
      final repo = FakeReferralRepository();
      final container = _makeContainer(repo);

      final state = container.read(referralControllerProvider);
      expect(state, isA<ReferralInitial>());
      expect(state.items, isEmpty);
      expect(state.selectedLevel, isNull);
    });

    test('transitions initial -> loading -> loaded', () async {
      final completer = Completer<DownlineResponseModel>();
      final repo = FakeReferralRepository();
      repo.onGetDownline = ({int? level, int limit = 20, int offset = 0}) =>
          completer.future;

      final container = _makeContainer(repo);
      final controller = container.read(referralControllerProvider.notifier);

      final future = controller.loadDownline();
      expect(
        container.read(referralControllerProvider),
        isA<ReferralLoading>(),
      );

      completer.complete(
        DownlineResponseModel(
          summary: _sampleSummary(),
          items: [_sampleItem()],
          limit: 20,
          offset: 0,
          hasMore: false,
        ),
      );
      await future;

      final state = container.read(referralControllerProvider);
      expect(state, isA<ReferralLoaded>());
      final loaded = state as ReferralLoaded;
      expect(loaded.items.length, 1);
      expect(loaded.summary.totalCount, 3);
      expect(loaded.selectedLevel, isNull);
    });

    test('transitions to ReferralEmpty when items list is empty', () async {
      final repo = FakeReferralRepository();
      repo.onGetDownline = ({int? level, int limit = 20, int offset = 0}) async =>
          DownlineResponseModel(
            summary: _sampleSummary(total: 0),
            items: const [],
            limit: 20,
            offset: 0,
            hasMore: false,
          );

      final container = _makeContainer(repo);
      await container.read(referralControllerProvider.notifier).loadDownline();

      expect(
        container.read(referralControllerProvider),
        isA<ReferralEmpty>(),
      );
    });

    test('maps 401, 400, 404, 429, 5xx, network, FormatException, and unknown errors',
        () async {
      final cases = <(Object error, ReferralErrorType expectedType)>[
        (const UnauthorizedException('انتهت الجلسة'), ReferralErrorType.unauthorized),
        (const ValidationException('طلب غير صالح', statusCode: 400), ReferralErrorType.validation),
        (const ValidationException('غير موجود', statusCode: 404), ReferralErrorType.notFound),
        (const ValidationException('طلبات كثيرة', statusCode: 429), ReferralErrorType.rateLimit),
        (const ServerException('خطأ خادم', 500), ReferralErrorType.server),
        (const NetworkException('لا يوجد اتصال'), ReferralErrorType.network),
        (const FormatException('bad json'), ReferralErrorType.validation),
        (Exception('boom'), ReferralErrorType.unknown),
      ];

      for (final (error, expectedType) in cases) {
        final repo = FakeReferralRepository();
        repo.onGetDownline =
            ({int? level, int limit = 20, int offset = 0}) async => throw error;
        final container = _makeContainer(repo);
        await container.read(referralControllerProvider.notifier).loadDownline();

        final state = container.read(referralControllerProvider);
        expect(state, isA<ReferralError>());
        expect((state as ReferralError).errorType, expectedType);
      }
    });

    test('retry and refreshDownline recover and preserve data', () async {
      var attempt = 0;
      final repo = FakeReferralRepository();
      repo.onGetDownline = ({int? level, int limit = 20, int offset = 0}) async {
        attempt++;
        if (attempt == 1) {
          throw const NetworkException('offline');
        }
        return DownlineResponseModel(
          summary: _sampleSummary(),
          items: [_sampleItem(code: 'REF-$attempt')],
          limit: limit,
          offset: offset,
          hasMore: false,
        );
      };

      final container = _makeContainer(repo);
      final controller = container.read(referralControllerProvider.notifier);

      await controller.loadDownline();
      expect(container.read(referralControllerProvider), isA<ReferralError>());

      await controller.retry();
      var loaded = container.read(referralControllerProvider) as ReferralLoaded;
      expect(loaded.items.single.referralCode, 'REF-2');

      await controller.refreshDownline();
      loaded = container.read(referralControllerProvider) as ReferralLoaded;
      expect(loaded.items.single.referralCode, 'REF-3');
    });

    test('supports level null, 1, 2, 3 and rejects invalid levels without calling repository',
        () async {
      final repo = FakeReferralRepository();
      repo.onGetDownline = ({int? level, int limit = 20, int offset = 0}) async =>
          DownlineResponseModel(
            summary: _sampleSummary(),
            items: [_sampleItem(code: 'REF-${level ?? "all"}', level: level ?? 1)],
            limit: limit,
            offset: offset,
            hasMore: false,
          );

      final container = _makeContainer(repo);
      final controller = container.read(referralControllerProvider.notifier);

      for (final validLevel in <int?>[null, 1, 2, 3]) {
        await controller.setLevel(validLevel);
        final state = container.read(referralControllerProvider);
        expect(state, isA<ReferralLoaded>());
        expect(state.selectedLevel, validLevel);
      }
      expect(repo.requestedLevels, [null, 1, 2, 3]);

      final callsBeforeInvalid = repo.getDownlineCalls;
      for (final invalidLevel in [0, 4, -1]) {
        await controller.setLevel(invalidLevel);
        final state = container.read(referralControllerProvider);
        expect(state, isA<ReferralError>());
        expect((state as ReferralError).errorType, ReferralErrorType.validation);
      }
      expect(repo.getDownlineCalls, callsBeforeInvalid);
    });

    test('pagination loads next page, prevents duplicate requests, and stops when hasMore is false',
        () async {
      final page2Completer = Completer<DownlineResponseModel>();
      final repo = FakeReferralRepository();
      repo.onGetDownline = ({int? level, int limit = 20, int offset = 0}) {
        if (offset == 0) {
          return Future.value(
            DownlineResponseModel(
              summary: _sampleSummary(total: 3),
              items: [_sampleItem(code: 'REF-1'), _sampleItem(code: 'REF-2')],
              limit: 2,
              offset: 0,
              hasMore: true,
            ),
          );
        }
        return page2Completer.future;
      };

      final container = _makeContainer(repo);
      final controller = container.read(referralControllerProvider.notifier);

      await controller.loadDownline(limit: 2, offset: 0);
      expect(repo.getDownlineCalls, 1);

      final p1 = controller.loadNextPage();
      final p2 = controller.loadNextPage();
      expect(repo.getDownlineCalls, 2);
      expect(repo.requestedOffsets.last, 2);

      page2Completer.complete(
        DownlineResponseModel(
          summary: _sampleSummary(total: 3),
          items: [_sampleItem(code: 'REF-3')],
          limit: 2,
          offset: 2,
          hasMore: false,
        ),
      );
      await Future.wait([p1, p2]);

      final loaded = container.read(referralControllerProvider) as ReferralLoaded;
      expect(
        loaded.items.map((e) => e.referralCode).toList(),
        ['REF-1', 'REF-2', 'REF-3'],
      );
      expect(loaded.hasMore, false);

      await controller.loadNextPage();
      expect(repo.getDownlineCalls, 2);
    });

    test('pagination failure preserves existing items and retry recovers next page',
        () async {
      var failPage2 = true;
      final repo = FakeReferralRepository();
      repo.onGetDownline = ({int? level, int limit = 20, int offset = 0}) async {
        if (offset == 0) {
          return DownlineResponseModel(
            summary: _sampleSummary(total: 2),
            items: [_sampleItem(code: 'REF-1')],
            limit: 1,
            offset: 0,
            hasMore: true,
          );
        }
        if (failPage2) {
          throw const NetworkException('offline');
        }
        return DownlineResponseModel(
          summary: _sampleSummary(total: 2),
          items: [_sampleItem(code: 'REF-2')],
          limit: 1,
          offset: 1,
          hasMore: false,
        );
      };

      final container = _makeContainer(repo);
      final controller = container.read(referralControllerProvider.notifier);

      await controller.loadDownline(limit: 1, offset: 0);
      await controller.loadNextPage();

      var state = container.read(referralControllerProvider);
      expect(state, isA<ReferralLoaded>());
      var loaded = state as ReferralLoaded;
      expect(loaded.items.map((e) => e.referralCode).toList(), ['REF-1']);
      expect(loaded.hasMore, true);
      expect(loaded.paginationErrorType, ReferralErrorType.network);

      failPage2 = false;
      await controller.retry();

      loaded = container.read(referralControllerProvider) as ReferralLoaded;
      expect(
        loaded.items.map((e) => e.referralCode).toList(),
        ['REF-1', 'REF-2'],
      );
      expect(loaded.hasMore, false);
      expect(loaded.paginationErrorMessage, isNull);
    });

    test('stale response protection discards older level response arriving late',
        () async {
      final level1Completer = Completer<DownlineResponseModel>();
      final level2Completer = Completer<DownlineResponseModel>();

      final repo = FakeReferralRepository();
      repo.onGetDownline = ({int? level, int limit = 20, int offset = 0}) {
        return level == 1 ? level1Completer.future : level2Completer.future;
      };

      final container = _makeContainer(repo);
      final controller = container.read(referralControllerProvider.notifier);

      final reqA = controller.setLevel(1);
      final reqB = controller.setLevel(2);

      level2Completer.complete(
        DownlineResponseModel(
          summary: _sampleSummary(),
          items: [_sampleItem(code: 'LEVEL-2-FRESH', level: 2)],
          limit: 20,
          offset: 0,
          hasMore: false,
        ),
      );
      await reqB;

      level1Completer.complete(
        DownlineResponseModel(
          summary: _sampleSummary(),
          items: [_sampleItem(code: 'LEVEL-1-STALE', level: 1)],
          limit: 20,
          offset: 0,
          hasMore: false,
        ),
      );
      await reqA;

      final loaded = container.read(referralControllerProvider) as ReferralLoaded;
      expect(loaded.selectedLevel, 2);
      expect(loaded.items.single.referralCode, 'LEVEL-2-FRESH');
    });

    test('401 during pagination transitions to unauthorized ReferralError', () async {
      final repo = FakeReferralRepository();
      repo.onGetDownline = ({int? level, int limit = 20, int offset = 0}) async {
        if (offset == 0) {
          return DownlineResponseModel(
            summary: _sampleSummary(),
            items: [_sampleItem(code: 'REF-1')],
            limit: 1,
            offset: 0,
            hasMore: true,
          );
        }
        throw const UnauthorizedException('انتهت الجلسة');
      };

      final container = _makeContainer(repo);
      final controller = container.read(referralControllerProvider.notifier);

      await controller.loadDownline(limit: 1, offset: 0);
      await controller.loadNextPage();

      final state = container.read(referralControllerProvider);
      expect(state, isA<ReferralError>());
      expect((state as ReferralError).errorType, ReferralErrorType.unauthorized);
      expect(state.items.single.referralCode, 'REF-1');
    });
  });
}
