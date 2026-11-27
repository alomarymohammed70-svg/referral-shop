import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/network/api_exceptions.dart';
import 'package:mobile/core/theme/app_theme.dart';
import 'package:mobile/features/auth/data/models/login_request.dart';
import 'package:mobile/features/auth/data/models/register_request.dart';
import 'package:mobile/features/auth/data/models/user_model.dart';
import 'package:mobile/features/auth/data/repositories/auth_repository.dart';
import 'package:mobile/features/auth/presentation/controllers/auth_controller.dart';
import 'package:mobile/features/referrals/data/models/downline_model.dart';
import 'package:mobile/features/referrals/data/repositories/referral_repository.dart';
import 'package:mobile/features/referrals/presentation/pages/referral_downline_page.dart';

class _FakeAuthRepository implements AuthRepositoryContract {
  int logoutCalls = 0;

  @override
  Future<bool> hasSession() async => true;

  @override
  Future<UserModel> getCurrentUser() async => const UserModel(
        id: 'u-1',
        phoneNumberE164: '+967700000001',
        status: 'active',
        referralCode: 'REF-1',
        roles: ['user'],
      );

  @override
  Future<UserModel> login(LoginRequest request) async => getCurrentUser();

  @override
  Future<void> logout() async {
    logoutCalls++;
  }

  @override
  Future<bool> requestRegistrationOtp(String phoneNumber) async => true;

  @override
  Future<UserModel> register(RegisterRequest request) async => getCurrentUser();
}

class _FakeReferralRepository implements ReferralRepositoryContract {
  Future<DownlineResponseModel> Function({
    int? level,
    int limit,
    int offset,
  })? onGetDownline;

  final List<int?> requestedLevels = [];

  @override
  Future<DownlineResponseModel> getDownline({
    int? level,
    int limit = 20,
    int offset = 0,
  }) {
    requestedLevels.add(level);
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

DownlineSummaryModel _summary() => const DownlineSummaryModel(
      totalCount: 6,
      level1Count: 3,
      level2Count: 2,
      level3Count: 1,
    );

DownlineItemModel _item({
  required String maskedPhone,
  required int level,
  required String code,
}) =>
    DownlineItemModel(
      level: level,
      maskedPhone: maskedPhone,
      referralCode: code,
      status: 'ACTIVE',
      joinedAt: DateTime.parse('2026-11-27T10:00:00.000Z'),
    );

Widget _wrap(_FakeReferralRepository repo, _FakeAuthRepository authRepo) {
  return ProviderScope(
    overrides: [
      referralRepositoryProvider.overrideWithValue(repo),
      authRepositoryProvider.overrideWithValue(authRepo),
    ],
    child: MaterialApp(
      theme: AppTheme.light,
      home: const ReferralDownlinePage(),
    ),
  );
}

void main() {
  group('ReferralDownlinePage Widget Tests', () {
    testWidgets('1. Loading state renders CircularProgressIndicator',
        (tester) async {
      final completer = Completer<DownlineResponseModel>();
      final repo = _FakeReferralRepository()
        ..onGetDownline =
            ({int? level, int limit = 20, int offset = 0}) => completer.future;

      await tester.pumpWidget(_wrap(repo, _FakeAuthRepository()));
      await tester.pump();

      expect(find.byType(CircularProgressIndicator), findsOneWidget);

      completer.complete(
        DownlineResponseModel(
          summary: _summary(),
          items: const [],
          limit: 20,
          offset: 0,
          hasMore: false,
        ),
      );
      await tester.pumpAndSettle();
    });

    testWidgets('2. Success state renders summary L1/L2/L3 and masked phone',
        (tester) async {
      final repo = _FakeReferralRepository()
        ..onGetDownline = ({int? level, int limit = 20, int offset = 0}) async =>
            DownlineResponseModel(
              summary: _summary(),
              items: [
                _item(maskedPhone: '770***111', level: 1, code: 'REF-L1'),
                _item(maskedPhone: '771***222', level: 2, code: 'REF-L2'),
              ],
              limit: 20,
              offset: 0,
              hasMore: false,
            );

      await tester.pumpWidget(_wrap(repo, _FakeAuthRepository()));
      await tester.pumpAndSettle();

      expect(find.text('الإجمالي: 6'), findsOneWidget);
      expect(find.text('3'), findsOneWidget);
      expect(find.text('2'), findsOneWidget);
      expect(find.text('1'), findsOneWidget);
      expect(find.text('770***111'), findsOneWidget);
      expect(find.text('771***222'), findsOneWidget);
      expect(find.text('L1'), findsOneWidget);
      expect(find.text('L2'), findsOneWidget);
    });

    testWidgets('3. Empty state renders Arabic empty message', (tester) async {
      final repo = _FakeReferralRepository();

      await tester.pumpWidget(_wrap(repo, _FakeAuthRepository()));
      await tester.pumpAndSettle();

      expect(
        find.text('لا يوجد أعضاء في شبكة الإحالة حتى الآن'),
        findsOneWidget,
      );
    });

    testWidgets('4. Error state and retry recovers downline list',
        (tester) async {
      var attempt = 0;
      final repo = _FakeReferralRepository()
        ..onGetDownline = ({int? level, int limit = 20, int offset = 0}) async {
          attempt++;
          if (attempt == 1) {
            throw const NetworkException('فشل الاتصال');
          }
          return DownlineResponseModel(
            summary: _summary(),
            items: [_item(maskedPhone: '770***999', level: 1, code: 'REF-OK')],
            limit: 20,
            offset: 0,
            hasMore: false,
          );
        };

      await tester.pumpWidget(_wrap(repo, _FakeAuthRepository()));
      await tester.pumpAndSettle();

      expect(find.text('فشل الاتصال'), findsOneWidget);
      await tester.tap(find.text('إعادة المحاولة'));
      await tester.pumpAndSettle();

      expect(find.text('770***999'), findsOneWidget);
    });

    testWidgets('5. Level filters switch between All, L1, L2, L3',
        (tester) async {
      final repo = _FakeReferralRepository()
        ..onGetDownline = ({int? level, int limit = 20, int offset = 0}) async =>
            DownlineResponseModel(
              summary: _summary(),
              items: [
                _item(
                  maskedPhone: '770***00${level ?? 0}',
                  level: level ?? 1,
                  code: 'REF-${level ?? "ALL"}',
                ),
              ],
              limit: 20,
              offset: 0,
              hasMore: false,
            );

      await tester.pumpWidget(_wrap(repo, _FakeAuthRepository()));
      await tester.pumpAndSettle();
      expect(find.text('770***000'), findsOneWidget);

      await tester.tap(find.text('المستوى 1'));
      await tester.pumpAndSettle();
      expect(find.text('770***001'), findsOneWidget);

      await tester.tap(find.text('المستوى 2'));
      await tester.pumpAndSettle();
      expect(find.text('770***002'), findsOneWidget);

      await tester.tap(find.text('المستوى 3'));
      await tester.pumpAndSettle();
      expect(find.text('770***003'), findsOneWidget);

      await tester.tap(find.text('الكل'));
      await tester.pumpAndSettle();
      expect(repo.requestedLevels, [null, 1, 2, 3, null]);
    });

    testWidgets(
        '6. Pagination loads next page, preserves data on failure, and refresh works',
        (tester) async {
      var failPage2 = true;
      var refreshCount = 0;
      final repo = _FakeReferralRepository()
        ..onGetDownline = ({int? level, int limit = 20, int offset = 0}) async {
          if (offset == 0) {
            refreshCount++;
            return DownlineResponseModel(
              summary: _summary(),
              items: [
                _item(
                  maskedPhone: refreshCount == 1 ? '770***101' : '770***201',
                  level: 1,
                  code: 'REF-P1',
                ),
              ],
              limit: 1,
              offset: 0,
              hasMore: true,
            );
          }
          if (failPage2) {
            throw const NetworkException('انقطع الاتصال');
          }
          return DownlineResponseModel(
            summary: _summary(),
            items: [_item(maskedPhone: '770***102', level: 2, code: 'REF-P2')],
            limit: 1,
            offset: 1,
            hasMore: false,
          );
        };

      await tester.pumpWidget(_wrap(repo, _FakeAuthRepository()));
      await tester.pumpAndSettle();

      await tester.tap(find.text('عرض المزيد'));
      await tester.pumpAndSettle();

      // Existing data preserved + retry shown
      expect(find.text('770***101'), findsOneWidget);
      expect(find.text('انقطع الاتصال'), findsOneWidget);

      failPage2 = false;
      await tester.tap(find.text('إعادة المحاولة'));
      await tester.pumpAndSettle();

      expect(find.text('770***101'), findsOneWidget);
      expect(find.text('770***102'), findsOneWidget);

      await tester.tap(find.byIcon(Icons.refresh));
      await tester.pumpAndSettle();
      expect(find.text('770***201'), findsOneWidget);
    });

    testWidgets('7. 401 unauthorized shows login action and triggers logout',
        (tester) async {
      final authRepo = _FakeAuthRepository();
      final repo = _FakeReferralRepository()
        ..onGetDownline = ({int? level, int limit = 20, int offset = 0}) async =>
            throw const UnauthorizedException('انتهت الجلسة');

      await tester.pumpWidget(_wrap(repo, authRepo));
      await tester.pumpAndSettle();

      expect(find.text('انتهت الجلسة'), findsOneWidget);
      await tester.tap(find.text('تسجيل الدخول'));
      await tester.pumpAndSettle();

      expect(authRepo.logoutCalls, 1);
    });
  });
}
