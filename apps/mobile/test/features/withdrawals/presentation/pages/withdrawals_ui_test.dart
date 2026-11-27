import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/network/api_exceptions.dart';
import 'package:mobile/core/theme/app_theme.dart';
import 'package:mobile/features/auth/data/models/user_model.dart';
import 'package:mobile/features/auth/presentation/controllers/auth_controller.dart';
import 'package:mobile/features/auth/presentation/controllers/auth_state.dart';
import 'package:mobile/features/withdrawals/data/models/create_withdrawal_request.dart';
import 'package:mobile/features/withdrawals/data/models/withdrawal_model.dart';
import 'package:mobile/features/withdrawals/data/repositories/withdrawal_repository.dart';
import 'package:mobile/features/withdrawals/presentation/pages/create_withdrawal_page.dart';
import 'package:mobile/features/withdrawals/presentation/pages/withdrawal_details_page.dart';
import 'package:mobile/features/withdrawals/presentation/pages/withdrawals_page.dart';

class FakeWithdrawalRepository implements WithdrawalRepositoryContract {
  Future<List<WithdrawalModel>> Function()? onGetWithdrawals;
  Future<WithdrawalModel> Function(String id)? onGetById;
  Future<WithdrawalModel> Function(
    CreateWithdrawalRequest request, {
    String? idempotencyKey,
  })? onCreate;

  int getWithdrawalsCalls = 0;
  int createCalls = 0;
  CreateWithdrawalRequest? lastCreateRequest;
  String? lastIdempotencyKey;

  @override
  Future<List<WithdrawalModel>> getWithdrawals() {
    getWithdrawalsCalls++;
    return onGetWithdrawals!();
  }

  @override
  Future<WithdrawalModel> getWithdrawalById(String id) => onGetById!(id);

  @override
  Future<WithdrawalModel> createWithdrawal(
    CreateWithdrawalRequest request, {
    String? idempotencyKey,
  }) {
    createCalls++;
    lastCreateRequest = request;
    lastIdempotencyKey = idempotencyKey;
    return onCreate!(request, idempotencyKey: idempotencyKey);
  }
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

WithdrawalModel buildWithdrawal({
  String id = 'wd-1',
  String withdrawalNumber = 'WD-2026-0001',
  String amount = '15000.00',
  String fee = '250.00',
  String netAmount = '14750.00',
  String currency = 'YER',
  WithdrawalMethod method = WithdrawalMethod.bankTransfer,
  WithdrawalStatus status = WithdrawalStatus.pending,
  String rawStatus = 'PENDING',
  Map<String, dynamic> payoutDetailsSnapshot = const {
    'bankName': 'بنك الكريمي',
    'accountHolderName': 'أحمد علي',
    'accountNumber': '1234567890',
  },
  DateTime? approvedAt,
  DateTime? rejectedAt,
  DateTime? transferredAt,
  DateTime? failedAt,
  String? transferReference,
  String? rejectionReason,
  String? failureReason,
}) {
  return WithdrawalModel(
    id: id,
    withdrawalNumber: withdrawalNumber,
    userId: 'user-1',
    phoneNumber: '+967700000001',
    amount: amount,
    currency: currency,
    fee: fee,
    netAmount: netAmount,
    method: method,
    rawMethod: method.value,
    payoutDetailsSnapshot: payoutDetailsSnapshot,
    status: status,
    rawStatus: rawStatus,
    idempotencyKey: 'idem-1',
    requestedAt: DateTime.utc(2026, 11, 27, 10, 30),
    approvedAt: approvedAt,
    rejectedAt: rejectedAt,
    transferredAt: transferredAt,
    failedAt: failedAt,
    transferReference: transferReference,
    rejectionReason: rejectionReason,
    failureReason: failureReason,
  );
}

Widget wrapWithApp(
  Widget child, {
  required FakeWithdrawalRepository repo,
  FakeAuthController? authController,
}) {
  return ProviderScope(
    overrides: [
      withdrawalRepositoryProvider.overrideWithValue(repo),
      if (authController != null)
        authControllerProvider.overrideWith(() => authController),
    ],
    child: MaterialApp(
      theme: AppTheme.light,
      home: child,
    ),
  );
}

void main() {
  group('Withdrawals UI Widget Tests', () {
    testWidgets('1. Empty withdrawals displays empty state and create button',
        (tester) async {
      final repo = FakeWithdrawalRepository()
        ..onGetWithdrawals = () async => const [];

      await tester.pumpWidget(wrapWithApp(const WithdrawalsPage(), repo: repo));
      await tester.pumpAndSettle();

      expect(find.text('السحوبات'), findsOneWidget);
      expect(find.text('لا توجد طلبات سحب حاليًا'), findsOneWidget);
      expect(find.text('طلب سحب'), findsWidgets);
    });

    testWidgets('2. Loading state displays progress indicator while fetching',
        (tester) async {
      final completer = Completer<List<WithdrawalModel>>();
      final repo = FakeWithdrawalRepository()
        ..onGetWithdrawals = () => completer.future;

      await tester.pumpWidget(wrapWithApp(const WithdrawalsPage(), repo: repo));
      await tester.pump();

      expect(find.byType(CircularProgressIndicator), findsOneWidget);

      completer.complete(const []);
      await tester.pumpAndSettle();
    });

    testWidgets('3. Loaded list displays withdrawal items with server fields',
        (tester) async {
      final repo = FakeWithdrawalRepository()
        ..onGetWithdrawals = () async => [
              buildWithdrawal(
                withdrawalNumber: 'WD-2026-0101',
                amount: '25000.00',
                currency: 'YER',
                method: WithdrawalMethod.exchange,
              ),
            ];

      await tester.pumpWidget(wrapWithApp(const WithdrawalsPage(), repo: repo));
      await tester.pumpAndSettle();

      expect(find.text('WD-2026-0101'), findsOneWidget);
      expect(find.text('25000.00 YER'), findsOneWidget);
      expect(find.text('شركة صرافة'), findsOneWidget);
    });

    testWidgets('4. Status badges render all 5 known statuses correctly',
        (tester) async {
      final repo = FakeWithdrawalRepository()
        ..onGetWithdrawals = () async => [
              buildWithdrawal(id: '1', status: WithdrawalStatus.pending),
              buildWithdrawal(id: '2', status: WithdrawalStatus.approved),
              buildWithdrawal(id: '3', status: WithdrawalStatus.rejected),
              buildWithdrawal(id: '4', status: WithdrawalStatus.transferred),
              buildWithdrawal(id: '5', status: WithdrawalStatus.failed),
            ];

      await tester.pumpWidget(wrapWithApp(const WithdrawalsPage(), repo: repo));
      await tester.pumpAndSettle();

      expect(find.text('قيد المراجعة'), findsOneWidget);
      expect(find.text('تمت الموافقة'), findsOneWidget);
      expect(find.text('مرفوض'), findsOneWidget);
      expect(find.text('تم التحويل'), findsOneWidget);
      expect(find.text('فشل التحويل'), findsOneWidget);
    });

    testWidgets('5. Error state shows message and retry recovers list',
        (tester) async {
      var shouldFail = true;
      final repo = FakeWithdrawalRepository()
        ..onGetWithdrawals = () async {
          if (shouldFail) {
            throw const NetworkException('انقطع الاتصال بالإنترنت');
          }
          return [buildWithdrawal(withdrawalNumber: 'WD-RECOVERED')];
        };

      await tester.pumpWidget(wrapWithApp(const WithdrawalsPage(), repo: repo));
      await tester.pumpAndSettle();

      expect(find.text('انقطع الاتصال بالإنترنت'), findsOneWidget);
      expect(find.text('إعادة المحاولة'), findsOneWidget);

      shouldFail = false;
      await tester.tap(find.text('إعادة المحاولة'));
      await tester.pumpAndSettle();

      expect(find.text('WD-RECOVERED'), findsOneWidget);
    });

    testWidgets('6. 401 Unauthorized triggers AuthController.logout()',
        (tester) async {
      final fakeAuth = FakeAuthController();
      final repo = FakeWithdrawalRepository()
        ..onGetWithdrawals = () async {
          throw const UnauthorizedException('انتهت صلاحية الجلسة');
        };

      await tester.pumpWidget(
        wrapWithApp(
          const WithdrawalsPage(),
          repo: repo,
          authController: fakeAuth,
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('انتهت صلاحية الجلسة'), findsOneWidget);
      expect(find.text('تسجيل الدخول'), findsOneWidget);

      await tester.tap(find.text('تسجيل الدخول'));
      await tester.pumpAndSettle();

      expect(fakeAuth.logoutCalls, 1);
    });

    testWidgets('7. Create withdrawal form renders amount, methods, and submit',
        (tester) async {
      final repo = FakeWithdrawalRepository();

      await tester.pumpWidget(
        wrapWithApp(const CreateWithdrawalPage(), repo: repo),
      );
      await tester.pumpAndSettle();

      expect(find.text('طلب سحب'), findsOneWidget);
      expect(
        find.byKey(const ValueKey('withdrawal_amount_field')),
        findsOneWidget,
      );
      expect(find.text('تحويل بنكي'), findsOneWidget);
      expect(find.text('شركة صرافة'), findsOneWidget);
      expect(find.text('محفظة إلكترونية'), findsOneWidget);
      expect(
        find.byKey(const ValueKey('withdrawal_submit_button')),
        findsOneWidget,
      );
    });

    testWidgets('8. Switching withdrawal method displays method-specific fields',
        (tester) async {
      final repo = FakeWithdrawalRepository();

      await tester.pumpWidget(
        wrapWithApp(const CreateWithdrawalPage(), repo: repo),
      );
      await tester.pumpAndSettle();

      // Default: BANK_TRANSFER
      expect(find.byKey(const ValueKey('bank_name_field')), findsOneWidget);
      expect(find.byKey(const ValueKey('bank_holder_field')), findsOneWidget);
      expect(find.byKey(const ValueKey('bank_account_field')), findsOneWidget);

      // Switch to EXCHANGE
      await tester.tap(find.text('شركة صرافة'));
      await tester.pumpAndSettle();
      expect(
        find.byKey(const ValueKey('exchange_provider_field')),
        findsOneWidget,
      );
      expect(
        find.byKey(const ValueKey('exchange_recipient_field')),
        findsOneWidget,
      );
      expect(
        find.byKey(const ValueKey('exchange_phone_field')),
        findsOneWidget,
      );

      // Switch to E_WALLET
      await tester.tap(find.text('محفظة إلكترونية'));
      await tester.pumpAndSettle();
      expect(
        find.byKey(const ValueKey('ewallet_provider_field')),
        findsOneWidget,
      );
      expect(
        find.byKey(const ValueKey('ewallet_account_field')),
        findsOneWidget,
      );
      expect(
        find.byKey(const ValueKey('ewallet_recipient_field')),
        findsOneWidget,
      );
    });

    testWidgets('9. Missing payout fields prevent form submission',
        (tester) async {
      final repo = FakeWithdrawalRepository();

      await tester.pumpWidget(
        wrapWithApp(const CreateWithdrawalPage(), repo: repo),
      );
      await tester.pumpAndSettle();

      await tester.enterText(
        find.byKey(const ValueKey('withdrawal_amount_field')),
        '12000',
      );
      final submitFinder = find.byKey(const ValueKey('withdrawal_submit_button'));
      await tester.ensureVisible(submitFinder);
      await tester.pumpAndSettle();
      await tester.tap(submitFinder);
      await tester.pumpAndSettle();

      expect(repo.createCalls, 0);
      expect(find.text('يرجى إدخال اسم البنك.'), findsOneWidget);
      expect(find.text('يرجى إدخال اسم صاحب الحساب.'), findsOneWidget);
      expect(find.text('يرجى إدخال رقم الحساب.'), findsOneWidget);
    });

    testWidgets('10. Minimum amount validation rejects amounts below 10,000',
        (tester) async {
      final repo = FakeWithdrawalRepository();

      await tester.pumpWidget(
        wrapWithApp(const CreateWithdrawalPage(), repo: repo),
      );
      await tester.pumpAndSettle();

      await tester.enterText(
        find.byKey(const ValueKey('withdrawal_amount_field')),
        '9999.99',
      );
      await tester.enterText(
        find.byKey(const ValueKey('bank_name_field')),
        'بنك الكريمي',
      );
      await tester.enterText(
        find.byKey(const ValueKey('bank_holder_field')),
        'أحمد علي',
      );
      await tester.enterText(
        find.byKey(const ValueKey('bank_account_field')),
        '123456',
      );

      final submitFinder = find.byKey(const ValueKey('withdrawal_submit_button'));
      await tester.ensureVisible(submitFinder);
      await tester.pumpAndSettle();
      await tester.tap(submitFinder);
      await tester.pumpAndSettle();

      expect(repo.createCalls, 0);
      expect(find.text('الحد الأدنى للسحب هو 10,000.00 YER.'), findsOneWidget);
    });

    testWidgets(
        '11. Submit shows loading and prevents double-submit while in flight',
        (tester) async {
      final completer = Completer<WithdrawalModel>();
      final repo = FakeWithdrawalRepository()
        ..onCreate = (req, {idempotencyKey}) => completer.future;

      await tester.pumpWidget(
        wrapWithApp(const CreateWithdrawalPage(), repo: repo),
      );
      await tester.pumpAndSettle();

      await tester.enterText(
        find.byKey(const ValueKey('withdrawal_amount_field')),
        '15000',
      );
      await tester.enterText(
        find.byKey(const ValueKey('bank_name_field')),
        'بنك الكريمي',
      );
      await tester.enterText(
        find.byKey(const ValueKey('bank_holder_field')),
        'أحمد علي',
      );
      await tester.enterText(
        find.byKey(const ValueKey('bank_account_field')),
        '123456',
      );

      final submitFinder = find.byKey(const ValueKey('withdrawal_submit_button'));
      await tester.ensureVisible(submitFinder);
      await tester.pumpAndSettle();
      await tester.tap(submitFinder);
      await tester.pump();
      // Second tap while still loading
      await tester.tap(submitFinder);
      await tester.pump();

      expect(repo.createCalls, 1);
      expect(repo.lastIdempotencyKey, isNull);
      expect(find.byType(CircularProgressIndicator), findsOneWidget);

      completer.complete(buildWithdrawal(id: 'wd-new'));
      await tester.pumpAndSettle();
    });

    testWidgets(
        '12. Successful create navigates to details page with server data',
        (tester) async {
      final created = buildWithdrawal(
        id: 'wd-created',
        withdrawalNumber: 'WD-2026-9999',
        amount: '20000.00',
        fee: '500.00',
        netAmount: '19500.00',
        currency: 'YER',
      );
      final repo = FakeWithdrawalRepository()
        ..onCreate = (req, {idempotencyKey}) async => created;

      await tester.pumpWidget(
        wrapWithApp(const CreateWithdrawalPage(), repo: repo),
      );
      await tester.pumpAndSettle();

      await tester.enterText(
        find.byKey(const ValueKey('withdrawal_amount_field')),
        '20000.00',
      );
      await tester.enterText(
        find.byKey(const ValueKey('bank_name_field')),
        'بنك الكريمي',
      );
      await tester.enterText(
        find.byKey(const ValueKey('bank_holder_field')),
        'أحمد علي',
      );
      await tester.enterText(
        find.byKey(const ValueKey('bank_account_field')),
        '123456',
      );

      final submitFinder = find.byKey(const ValueKey('withdrawal_submit_button'));
      await tester.ensureVisible(submitFinder);
      await tester.pumpAndSettle();
      await tester.tap(submitFinder);
      await tester.pumpAndSettle();

      expect(find.text('تفاصيل السحب'), findsOneWidget);
      expect(find.text('WD-2026-9999'), findsOneWidget);
      expect(find.text('19500.00 YER'), findsOneWidget);
    });

    testWidgets('13. Details page displays all server-authoritative fields',
        (tester) async {
      final detail = buildWithdrawal(
        id: 'wd-detail',
        withdrawalNumber: 'WD-2026-0055',
        amount: '30000.00',
        fee: '300.00',
        netAmount: '29700.00',
        currency: 'YER',
        method: WithdrawalMethod.eWallet,
        status: WithdrawalStatus.transferred,
        approvedAt: DateTime.utc(2026, 11, 27, 11, 0),
        transferredAt: DateTime.utc(2026, 11, 27, 12, 0),
        transferReference: 'TX-REF-7788',
        payoutDetailsSnapshot: const {
          'walletProvider': 'جوالي',
          'accountNumber': '770000001',
          'recipientName': 'أحمد علي',
        },
      );
      final repo = FakeWithdrawalRepository()
        ..onGetById = (_) async => detail;

      await tester.pumpWidget(
        wrapWithApp(
          const WithdrawalDetailsPage(withdrawalId: 'wd-detail'),
          repo: repo,
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('WD-2026-0055'), findsOneWidget);
      expect(find.text('30000.00 YER'), findsOneWidget);
      expect(find.text('300.00 YER'), findsOneWidget);
      expect(find.text('29700.00 YER'), findsOneWidget);
      expect(find.text('محفظة إلكترونية'), findsOneWidget);
      expect(find.text('تم التحويل'), findsOneWidget);
      expect(find.text('TX-REF-7788'), findsOneWidget);
      expect(find.text('جوالي'), findsOneWidget);
      expect(find.text('770000001'), findsOneWidget);
      expect(find.text('أحمد علي'), findsOneWidget);
    });

    testWidgets(
        '14. Details page safely handles null and populated optional reasons/timestamps',
        (tester) async {
      final rejectedDetail = buildWithdrawal(
        id: 'wd-rej',
        status: WithdrawalStatus.rejected,
        rejectedAt: DateTime.utc(2026, 11, 27, 13, 15),
        rejectionReason: 'بيانات الحساب غير مطابقة',
        approvedAt: null,
        transferredAt: null,
        failedAt: null,
        transferReference: null,
        failureReason: null,
      );
      final repo = FakeWithdrawalRepository();

      await tester.pumpWidget(
        wrapWithApp(
          WithdrawalDetailsPage(
            withdrawalId: 'wd-rej',
            initialWithdrawal: rejectedDetail,
          ),
          repo: repo,
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('مرفوض'), findsOneWidget);
      expect(find.text('تاريخ الرفض'), findsOneWidget);
      expect(find.text('بيانات الحساب غير مطابقة'), findsOneWidget);
      expect(find.text('تاريخ الموافقة'), findsNothing);
      expect(find.text('سبب الفشل'), findsNothing);
    });

    testWidgets('15. Unknown status renders safe Arabic fallback without crash',
        (tester) async {
      final repo = FakeWithdrawalRepository()
        ..onGetWithdrawals = () async => [
              buildWithdrawal(
                id: 'wd-unk',
                status: WithdrawalStatus.unknown,
                rawStatus: 'FUTURE_STATUS',
              ),
            ];

      await tester.pumpWidget(wrapWithApp(const WithdrawalsPage(), repo: repo));
      await tester.pumpAndSettle();

      expect(find.text('حالة غير معروفة'), findsOneWidget);
    });
  });
}
