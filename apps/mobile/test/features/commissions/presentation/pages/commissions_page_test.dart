import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/network/api_exceptions.dart';
import 'package:mobile/core/theme/app_theme.dart';
import 'package:mobile/features/auth/data/models/user_model.dart';
import 'package:mobile/features/auth/presentation/controllers/auth_controller.dart';
import 'package:mobile/features/auth/presentation/controllers/auth_state.dart';
import 'package:mobile/features/commissions/data/models/commission_model.dart';
import 'package:mobile/features/commissions/data/repositories/commission_repository.dart';
import 'package:mobile/features/commissions/presentation/pages/commissions_page.dart';
import 'package:mobile/features/home/presentation/pages/home_hub_page.dart';
import 'package:mobile/features/wallet/data/models/wallet_balance_model.dart';
import 'package:mobile/features/wallet/data/repositories/wallet_repository.dart';
import 'package:mobile/features/wallet/presentation/pages/wallet_page.dart';

class FakeCommissionRepository implements CommissionRepositoryContract {
  Future<List<CommissionModel>> Function()? onGetCommissions;

  @override
  Future<List<CommissionModel>> getCommissions() => onGetCommissions!();
}

class FakeWalletRepository implements WalletRepositoryContract {
  @override
  Future<WalletBalanceModel> getWallet() async => const WalletBalanceModel(
        userId: 'user-1',
        currency: 'YER',
        availableBalance: '0.00',
        ledgerDerivedBalance: '0',
        reconciled: true,
      );

  @override
  Future<List<Never>> getTransactions() async => [];

  @override
  Future<WalletBalanceModel> reconcile() => getWallet();
}

class FakeAuthController extends AuthController {
  @override
  AuthState build() => const Authenticated(
        UserModel(
          id: 'user-1',
          phoneNumberE164: '+967700000001',
          status: 'active',
          referralCode: 'REF00000001',
          roles: ['user'],
        ),
      );
}

CommissionModel buildCommission({
  required String id,
  required CommissionStatus status,
  int level = 1,
  String rate = '0.2000',
  String amount = '2000.50',
  String eligibleBaseAmount = '10000.00',
  DateTime? ledgerCreatedAt,
}) {
  return CommissionModel(
    id: id,
    orderId: 'ord-$id',
    orderNumber: 'ORD-2026-000$id',
    level: level,
    rate: rate,
    amount: amount,
    eligibleBaseAmount: eligibleBaseAmount,
    currency: 'YER',
    status: status,
    rawStatus: status.value,
    createdAt: DateTime.parse('2026-11-26T18:14:00.000Z'),
    completedAt: DateTime.parse('2026-11-26T18:14:00.000Z'),
    eligibleAt: DateTime.parse('2026-12-03T18:14:00.000Z'),
    ledgerCreatedAt: ledgerCreatedAt,
  );
}

Widget buildTestApp(FakeCommissionRepository repo) {
  return ProviderScope(
    overrides: [
      commissionRepositoryProvider.overrideWithValue(repo),
    ],
    child: MaterialApp(
      theme: AppTheme.light,
      home: const CommissionsPage(),
    ),
  );
}

void main() {
  group('CommissionsPage Widget Tests', () {
    testWidgets('1. renders loading indicator during initial fetch',
        (tester) async {
      final completer = Completer<List<CommissionModel>>();
      final repo = FakeCommissionRepository();
      repo.onGetCommissions = () => completer.future;

      await tester.pumpWidget(buildTestApp(repo));
      await tester.pump();

      expect(find.byType(CircularProgressIndicator), findsOneWidget);

      completer.complete([]);
      await tester.pumpAndSettle();
    });

    testWidgets('2. renders empty state when commissions list is empty',
        (tester) async {
      final repo = FakeCommissionRepository();
      repo.onGetCommissions = () async => [];

      await tester.pumpWidget(buildTestApp(repo));
      await tester.pumpAndSettle();

      expect(find.text('لا توجد عمولات مسجلة بعد'), findsOneWidget);
    });

    testWidgets(
        '3. renders HELD, ELIGIBLE, REVERSED, unknown statuses and preserves String financial values',
        (tester) async {
      final repo = FakeCommissionRepository();
      repo.onGetCommissions = () async => [
            buildCommission(
              id: '01',
              status: CommissionStatus.held,
              amount: '2000.50',
              eligibleBaseAmount: '10000.00',
            ),
            buildCommission(
              id: '02',
              status: CommissionStatus.eligible,
              level: 2,
              rate: '0.1000',
              amount: '1000.00',
              ledgerCreatedAt: DateTime.parse('2026-12-03T18:15:00.000Z'),
            ),
            buildCommission(
              id: '03',
              status: CommissionStatus.reversed,
              level: 3,
              rate: '0.0500',
              amount: '500.00',
            ),
            buildCommission(
              id: '04',
              status: CommissionStatus.unknown,
              amount: '0.00',
            ),
          ];

      await tester.pumpWidget(buildTestApp(repo));
      await tester.pumpAndSettle();

      expect(find.text('قيد الاحتجاز'), findsOneWidget);
      expect(find.text('مستحقة'), findsOneWidget);
      expect(find.text('ملغاة'), findsOneWidget);
      expect(find.text('حالة غير معروفة'), findsOneWidget);

      expect(find.text('ORD-2026-00001'), findsOneWidget);
      expect(find.text('2000.50 YER'), findsOneWidget);
      expect(find.text('10000.00 YER'), findsNWidgets(4));
      expect(find.text('0.2000'), findsNWidgets(2));
      expect(find.text('تاريخ القيد في الدفتر'), findsOneWidget);
    });

    testWidgets('4. refresh preserves existing commissions and error supports retry',
        (tester) async {
      final repo = FakeCommissionRepository();
      repo.onGetCommissions = () async => [
            buildCommission(id: '01', status: CommissionStatus.held),
          ];

      await tester.pumpWidget(buildTestApp(repo));
      await tester.pumpAndSettle();

      final completer = Completer<List<CommissionModel>>();
      repo.onGetCommissions = () => completer.future;

      await tester.tap(find.byIcon(Icons.refresh));
      await tester.pump();

      expect(find.byType(LinearProgressIndicator), findsOneWidget);
      expect(find.text('ORD-2026-00001'), findsOneWidget);

      completer.complete([
        buildCommission(id: '02', status: CommissionStatus.eligible),
      ]);
      await tester.pumpAndSettle();
      expect(find.text('ORD-2026-00002'), findsOneWidget);
    });

    testWidgets('5. initial error state allows retry to recover',
        (tester) async {
      final repo = FakeCommissionRepository();
      repo.onGetCommissions = () async => throw const NetworkException();

      await tester.pumpWidget(buildTestApp(repo));
      await tester.pumpAndSettle();

      expect(find.text('إعادة المحاولة'), findsOneWidget);

      repo.onGetCommissions = () async => [
            buildCommission(id: '01', status: CommissionStatus.held),
          ];
      await tester.tap(find.text('إعادة المحاولة'));
      await tester.pumpAndSettle();

      expect(find.text('ORD-2026-00001'), findsOneWidget);
    });

    testWidgets(
        '6. AuthenticatedPlaceholderPage navigates to WalletPage and CommissionsPage',
        (tester) async {
      final commRepo = FakeCommissionRepository();
      commRepo.onGetCommissions = () async => [];

      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            authControllerProvider.overrideWith(FakeAuthController.new),
            walletRepositoryProvider.overrideWithValue(FakeWalletRepository()),
            commissionRepositoryProvider.overrideWithValue(commRepo),
          ],
          child: MaterialApp(
            theme: AppTheme.light,
            home: const HomeHubPage(
              user: UserModel(
                id: 'user-1',
                phoneNumberE164: '+967700000001',
                status: 'active',
                referralCode: 'REF00000001',
                roles: ['user'],
              ),
            ),
          ),
        ),
      );

      await tester.tap(find.text('المحفظة'));
      await tester.pumpAndSettle();
      expect(find.byType(WalletPage), findsOneWidget);
      expect(find.text('0.00 YER'), findsOneWidget);

      await tester.pageBack();
      await tester.pumpAndSettle();

      await tester.tap(find.text('العمولات'));
      await tester.pumpAndSettle();
      expect(find.byType(CommissionsPage), findsOneWidget);
      expect(find.text('لا توجد عمولات مسجلة بعد'), findsOneWidget);
    });
  });
}
