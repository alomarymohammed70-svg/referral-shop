import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/network/api_exceptions.dart';
import 'package:mobile/core/theme/app_theme.dart';
import 'package:mobile/features/auth/data/models/user_model.dart';
import 'package:mobile/features/auth/presentation/controllers/auth_controller.dart';
import 'package:mobile/features/auth/presentation/controllers/auth_state.dart';
import 'package:mobile/features/wallet/data/models/ledger_entry_model.dart';
import 'package:mobile/features/wallet/data/models/wallet_balance_model.dart';
import 'package:mobile/features/wallet/data/repositories/wallet_repository.dart';
import 'package:mobile/features/wallet/presentation/pages/wallet_page.dart';

class FakeWalletRepository implements WalletRepositoryContract {
  Future<WalletBalanceModel> Function()? onGetWallet;
  Future<List<LedgerEntryModel>> Function()? onGetTransactions;

  @override
  Future<WalletBalanceModel> getWallet() => onGetWallet!();

  @override
  Future<List<LedgerEntryModel>> getTransactions() => onGetTransactions!();

  @override
  Future<WalletBalanceModel> reconcile() => onGetWallet!();
}

class FakeAuthController extends AuthController {
  int logoutCalls = 0;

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

  @override
  Future<void> logout() async {
    logoutCalls++;
    state = const Unauthenticated();
  }
}

WalletBalanceModel buildWallet({
  String availableBalance = '3500.00',
  String ledgerDerivedBalance = '3500.00',
  bool reconciled = true,
}) {
  return WalletBalanceModel(
    userId: 'user-1',
    currency: 'YER',
    availableBalance: availableBalance,
    ledgerDerivedBalance: ledgerDerivedBalance,
    reconciled: reconciled,
  );
}

LedgerEntryModel buildEntry({
  required String id,
  required LedgerEntryType entryType,
  required LedgerDirection direction,
  required String amount,
  required String description,
}) {
  return LedgerEntryModel(
    id: id,
    userId: 'user-1',
    entryType: entryType,
    rawEntryType: entryType.value,
    direction: direction,
    rawDirection: direction.value,
    amount: amount,
    currency: 'YER',
    referenceType: entryType.value,
    referenceId: 'ref-$id',
    commissionId: entryType == LedgerEntryType.commission ? 'c-$id' : null,
    withdrawalId: entryType == LedgerEntryType.withdrawal ? 'w-$id' : null,
    adjustmentId: entryType == LedgerEntryType.adjustment ? 'a-$id' : null,
    description: description,
    createdAt: DateTime.parse('2026-11-26T18:14:00.000Z'),
  );
}

Widget buildTestApp(
  FakeWalletRepository repo, {
  FakeAuthController? authController,
}) {
  return ProviderScope(
    overrides: [
      walletRepositoryProvider.overrideWithValue(repo),
      if (authController != null)
        authControllerProvider.overrideWith(() => authController),
    ],
    child: MaterialApp(
      theme: AppTheme.light,
      home: const WalletPage(),
    ),
  );
}

void main() {
  group('WalletPage Widget Tests', () {
    testWidgets('1. renders loading indicator while initial fetch is in flight',
        (tester) async {
      final completer = Completer<WalletBalanceModel>();
      final repo = FakeWalletRepository();
      repo.onGetWallet = () => completer.future;
      repo.onGetTransactions = () async => [];

      await tester.pumpWidget(buildTestApp(repo));
      await tester.pump();

      expect(find.byType(CircularProgressIndicator), findsOneWidget);

      completer.complete(buildWallet());
      await tester.pumpAndSettle();
    });

    testWidgets('2. renders zero balance ("0.00" / "0") and empty transactions cleanly',
        (tester) async {
      final repo = FakeWalletRepository();
      repo.onGetWallet = () async => buildWallet(
            availableBalance: '0.00',
            ledgerDerivedBalance: '0',
          );
      repo.onGetTransactions = () async => [];

      await tester.pumpWidget(buildTestApp(repo));
      await tester.pumpAndSettle();

      expect(find.text('0.00 YER'), findsOneWidget);
      expect(find.text('0 YER'), findsOneWidget);
      expect(find.text('متطابق'), findsOneWidget);
      expect(find.text('لا توجد حركات مالية حتى الآن'), findsOneWidget);
    });

    testWidgets(
        '3. renders populated transactions for COMMISSION, WITHDRAWAL, ADJUSTMENT, and unknown types/directions',
        (tester) async {
      final repo = FakeWalletRepository();
      repo.onGetWallet = () async => buildWallet(
            availableBalance: '3500.00',
            ledgerDerivedBalance: '3500.00',
          );
      repo.onGetTransactions = () async => [
            buildEntry(
              id: '1',
              entryType: LedgerEntryType.commission,
              direction: LedgerDirection.credit,
              amount: '2000.50',
              description: 'Commission credit',
            ),
            buildEntry(
              id: '2',
              entryType: LedgerEntryType.withdrawal,
              direction: LedgerDirection.debit,
              amount: '10000.00',
              description: 'Withdrawal reservation',
            ),
            buildEntry(
              id: '3',
              entryType: LedgerEntryType.adjustment,
              direction: LedgerDirection.credit,
              amount: '500.00',
              description: 'Manual adjustment',
            ),
            buildEntry(
              id: '4',
              entryType: LedgerEntryType.unknown,
              direction: LedgerDirection.unknown,
              amount: '100.00',
              description: 'Future type',
            ),
          ];

      await tester.pumpWidget(buildTestApp(repo));
      await tester.pumpAndSettle();

      expect(find.text('3500.00 YER'), findsNWidgets(2));
      expect(find.text('عمولة'), findsOneWidget);
      expect(find.text('سحب'), findsOneWidget);
      expect(find.text('تعديل إداري'), findsOneWidget);
      expect(find.text('حركة مالية'), findsOneWidget);
      expect(find.text('+2000.50 YER'), findsOneWidget);
      expect(find.text('-10000.00 YER'), findsOneWidget);
      expect(find.text('100.00 YER'), findsOneWidget);
      expect(find.text('إضافة (دائن)'), findsNWidgets(2));
      expect(find.text('خصم (مدين)'), findsOneWidget);
      expect(find.text('غير محدد'), findsOneWidget);
    });

    testWidgets('4. refresh preserves existing data during reload',
        (tester) async {
      final repo = FakeWalletRepository();
      repo.onGetWallet = () async => buildWallet(availableBalance: '3500.00');
      repo.onGetTransactions = () async => [
            buildEntry(
              id: '1',
              entryType: LedgerEntryType.commission,
              direction: LedgerDirection.credit,
              amount: '2000.50',
              description: 'Commission credit',
            ),
          ];

      await tester.pumpWidget(buildTestApp(repo));
      await tester.pumpAndSettle();

      final completer = Completer<WalletBalanceModel>();
      repo.onGetWallet = () => completer.future;

      await tester.tap(find.byIcon(Icons.refresh));
      await tester.pump();

      expect(find.byType(LinearProgressIndicator), findsOneWidget);
      expect(find.text('3500.00 YER'), findsNWidgets(2));
      expect(find.text('+2000.50 YER'), findsOneWidget);

      completer.complete(buildWallet(availableBalance: '5000.00'));
      await tester.pumpAndSettle();

      expect(find.text('5000.00 YER'), findsOneWidget);
    });

    testWidgets('5. error state retries and 401 unauthorized triggers logout',
        (tester) async {
      final fakeAuth = FakeAuthController();
      final repo = FakeWalletRepository();
      repo.onGetWallet = () async => throw const ServerException();
      repo.onGetTransactions = () async => [];

      await tester.pumpWidget(buildTestApp(repo, authController: fakeAuth));
      await tester.pumpAndSettle();

      expect(find.text('إعادة المحاولة'), findsOneWidget);

      repo.onGetWallet = () async => throw const UnauthorizedException();

      await tester.tap(find.text('إعادة المحاولة'));
      await tester.pumpAndSettle();

      expect(find.text('تسجيل الدخول'), findsOneWidget);
      await tester.tap(find.text('تسجيل الدخول'));
      await tester.pumpAndSettle();

      expect(fakeAuth.logoutCalls, 1);
    });
  });
}
