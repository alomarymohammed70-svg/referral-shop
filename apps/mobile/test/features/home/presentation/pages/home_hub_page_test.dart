import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/network/api_exceptions.dart';
import 'package:mobile/core/theme/app_theme.dart';
import 'package:mobile/features/auth/data/models/login_request.dart';
import 'package:mobile/features/auth/data/models/register_request.dart';
import 'package:mobile/features/auth/data/models/user_model.dart';
import 'package:mobile/features/auth/data/repositories/auth_repository.dart';
import 'package:mobile/features/auth/presentation/controllers/auth_controller.dart';
import 'package:mobile/features/auth/presentation/controllers/auth_state.dart';
import 'package:mobile/features/catalog/data/models/product_model.dart';
import 'package:mobile/features/catalog/data/repositories/product_repository.dart';
import 'package:mobile/features/catalog/presentation/pages/catalog_page.dart';
import 'package:mobile/features/commissions/data/models/commission_model.dart';
import 'package:mobile/features/commissions/data/repositories/commission_repository.dart';
import 'package:mobile/features/commissions/presentation/pages/commissions_page.dart';
import 'package:mobile/features/home/presentation/pages/home_hub_page.dart';
import 'package:mobile/features/notifications/data/models/notification_model.dart';
import 'package:mobile/features/notifications/data/repositories/notification_repository.dart';
import 'package:mobile/features/notifications/presentation/pages/notifications_page.dart';
import 'package:mobile/features/orders/data/models/create_order_request.dart';
import 'package:mobile/features/orders/data/models/order_model.dart';
import 'package:mobile/features/orders/data/repositories/order_repository.dart';
import 'package:mobile/features/orders/presentation/pages/orders_list_page.dart';
import 'package:mobile/features/referrals/data/models/downline_model.dart';
import 'package:mobile/features/referrals/data/repositories/referral_repository.dart';
import 'package:mobile/features/referrals/presentation/pages/referral_downline_page.dart';
import 'package:mobile/features/wallet/data/models/ledger_entry_model.dart';
import 'package:mobile/features/wallet/data/models/wallet_balance_model.dart';
import 'package:mobile/features/wallet/data/repositories/wallet_repository.dart';
import 'package:mobile/features/wallet/presentation/pages/wallet_page.dart';
import 'package:mobile/features/withdrawals/data/models/create_withdrawal_request.dart';
import 'package:mobile/features/withdrawals/data/models/withdrawal_model.dart';
import 'package:mobile/features/withdrawals/data/repositories/withdrawal_repository.dart';
import 'package:mobile/features/withdrawals/presentation/pages/withdrawals_page.dart';

class FakeAuthRepository implements AuthRepositoryContract {
  bool hasSessionResult = true;
  UserModel? currentUserResult;
  Object? getCurrentUserError;
  int logoutCalls = 0;
  int getCurrentUserCalls = 0;

  static const defaultUser = UserModel(
    id: 'internal-secret-user-id-999',
    phoneNumberE164: '+967700000001',
    status: 'active',
    referralCode: 'REF-HUB-2026',
    roles: ['user'],
  );

  @override
  Future<bool> hasSession() async => hasSessionResult;

  @override
  Future<UserModel> getCurrentUser() async {
    getCurrentUserCalls++;
    if (getCurrentUserError != null) throw getCurrentUserError!;
    return currentUserResult ?? defaultUser;
  }

  @override
  Future<UserModel> login(LoginRequest request) async => defaultUser;

  @override
  Future<void> logout() async {
    logoutCalls++;
  }

  @override
  Future<bool> requestRegistrationOtp(String phoneNumber) async => true;

  @override
  Future<UserModel> register(RegisterRequest request) async => defaultUser;
}

class FakeProductRepository implements ProductRepositoryContract {
  @override
  Future<List<ProductModel>> getProducts() async => const [];

  @override
  Future<ProductModel> getProductById(String id) async =>
      throw UnimplementedError();
}

class FakeOrderRepository implements OrderRepositoryContract {
  @override
  Future<OrderModel> createOrder(
    CreateOrderRequest request, {
    String? idempotencyKey,
  }) async =>
      throw UnimplementedError();

  @override
  Future<List<OrderModel>> getMyOrders() async => const [];

  @override
  Future<OrderModel> getOrderById(String id) async =>
      throw UnimplementedError();
}

class FakeWalletRepository implements WalletRepositoryContract {
  int reconcileCalls = 0;

  @override
  Future<WalletBalanceModel> getWallet() async => const WalletBalanceModel(
        userId: 'user-1',
        currency: 'YER',
        availableBalance: '5000.00',
        ledgerDerivedBalance: '5000.00',
        reconciled: true,
      );

  @override
  Future<List<LedgerEntryModel>> getTransactions() async => const [];

  @override
  Future<WalletBalanceModel> reconcile() async {
    reconcileCalls++;
    return const WalletBalanceModel(
      userId: 'user-1',
      currency: 'YER',
      availableBalance: '5000.00',
      ledgerDerivedBalance: '5000.00',
      reconciled: true,
    );
  }
}

class FakeCommissionRepository implements CommissionRepositoryContract {
  @override
  Future<List<CommissionModel>> getCommissions() async => const [];
}

class FakeWithdrawalRepository implements WithdrawalRepositoryContract {
  @override
  Future<WithdrawalModel> createWithdrawal(
    CreateWithdrawalRequest request, {
    String? idempotencyKey,
  }) async =>
      throw UnimplementedError();

  @override
  Future<List<WithdrawalModel>> getWithdrawals() async => const [];

  @override
  Future<WithdrawalModel> getWithdrawalById(String id) async =>
      throw UnimplementedError();
}

class FakeNotificationRepository implements NotificationRepositoryContract {
  @override
  Future<NotificationListResponse> getNotifications({
    int limit = 20,
    int offset = 0,
  }) async =>
      const NotificationListResponse(
        items: [],
        limit: 20,
        offset: 0,
        hasMore: false,
      );

  @override
  Future<int> getUnreadCount() async => 0;

  @override
  Future<MarkNotificationReadResult> markNotificationRead(String id) async =>
      MarkNotificationReadResult(id: id, isRead: true, readAt: null);

  @override
  Future<int> markAllNotificationsRead() async => 0;
}

class FakeReferralRepository implements ReferralRepositoryContract {
  @override
  Future<DownlineResponseModel> getDownline({
    int? level,
    int limit = 20,
    int offset = 0,
  }) async =>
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
      );
}

Widget buildTestHub({
  required FakeAuthRepository authRepo,
  FakeWalletRepository? walletRepo,
  UserModel? initialUser = FakeAuthRepository.defaultUser,
  AuthState? initialAuthState,
}) {
  return ProviderScope(
    overrides: [
      authRepositoryProvider.overrideWithValue(authRepo),
      if (initialAuthState != null)
        authControllerProvider.overrideWith(
          () => _PresetAuthController(initialAuthState, authRepo),
        ),
      productRepositoryProvider.overrideWithValue(FakeProductRepository()),
      orderRepositoryProvider.overrideWithValue(FakeOrderRepository()),
      walletRepositoryProvider
          .overrideWithValue(walletRepo ?? FakeWalletRepository()),
      commissionRepositoryProvider
          .overrideWithValue(FakeCommissionRepository()),
      withdrawalRepositoryProvider
          .overrideWithValue(FakeWithdrawalRepository()),
      notificationRepositoryProvider
          .overrideWithValue(FakeNotificationRepository()),
      referralRepositoryProvider.overrideWithValue(FakeReferralRepository()),
    ],
    child: MaterialApp(
      theme: AppTheme.light,
      home: HomeHubPage(user: initialUser),
    ),
  );
}

class _PresetAuthController extends AuthController {
  final AuthState _initial;

  _PresetAuthController(this._initial, FakeAuthRepository repo)
      : super(authRepository: repo);

  @override
  AuthState build() {
    super.build();
    return _initial;
  }
}

void main() {
  group('HomeHubPage Widget Tests', () {
    testWidgets(
        '1. renders account header without internal userId and shows referral code',
        (tester) async {
      final authRepo = FakeAuthRepository();

      await tester.pumpWidget(
        buildTestHub(
          authRepo: authRepo,
          initialAuthState: const Authenticated(FakeAuthRepository.defaultUser),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('الرئيسية'), findsOneWidget);
      expect(find.text('حسابي'), findsOneWidget);
      expect(find.text('+967700000001'), findsOneWidget);
      expect(find.text('نشط'), findsOneWidget);
      expect(find.text('REF-HUB-2026'), findsOneWidget);
      expect(find.text('internal-secret-user-id-999'), findsNothing);
    });

    testWidgets('2. copies referral code to clipboard and shows SnackBar',
        (tester) async {
      final authRepo = FakeAuthRepository();
      String? copiedText;

      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
          .setMockMethodCallHandler(SystemChannels.platform, (call) async {
        if (call.method == 'Clipboard.setData') {
          final args = call.arguments as Map<dynamic, dynamic>;
          copiedText = args['text'] as String?;
        }
        return null;
      });
      addTearDown(() {
        TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
            .setMockMethodCallHandler(SystemChannels.platform, null);
      });

      await tester.pumpWidget(
        buildTestHub(
          authRepo: authRepo,
          initialAuthState: const Authenticated(FakeAuthRepository.defaultUser),
        ),
      );
      await tester.pumpAndSettle();

      await tester.tap(find.byKey(const ValueKey('copy_referral_code_button')));
      await tester.pumpAndSettle();

      expect(copiedText, 'REF-HUB-2026');
      expect(find.text('تم نسخ كود الإحالة'), findsOneWidget);
    });

    testWidgets('3. navigates to all 5 existing feature pages', (tester) async {
      final authRepo = FakeAuthRepository();
      final walletRepo = FakeWalletRepository();

      await tester.pumpWidget(
        buildTestHub(
          authRepo: authRepo,
          walletRepo: walletRepo,
          initialAuthState: const Authenticated(FakeAuthRepository.defaultUser),
        ),
      );
      await tester.pumpAndSettle();

      final targets = <(String, Type)>[
        ('المنتجات', CatalogPage),
        ('طلباتي', OrdersListPage),
        ('المحفظة', WalletPage),
        ('العمولات', CommissionsPage),
        ('السحوبات', WithdrawalsPage),
      ];

      for (final (label, pageType) in targets) {
        final finder = find.text(label);
        await tester.ensureVisible(finder);
        await tester.pumpAndSettle();
        await tester.tap(finder);
        await tester.pumpAndSettle();

        expect(find.byType(pageType), findsOneWidget);

        await tester.pageBack();
        await tester.pumpAndSettle();
      }
    });

    testWidgets('4. logout button triggers AuthController.logout()',
        (tester) async {
      final authRepo = FakeAuthRepository();

      await tester.pumpWidget(
        buildTestHub(
          authRepo: authRepo,
          initialAuthState: const Authenticated(FakeAuthRepository.defaultUser),
        ),
      );
      await tester.pumpAndSettle();

      final logoutButton = find.widgetWithText(OutlinedButton, 'تسجيل الخروج');
      await tester.ensureVisible(logoutButton);
      await tester.pumpAndSettle();
      await tester.tap(logoutButton);
      await tester.pumpAndSettle();

      expect(authRepo.logoutCalls, 1);
    });

    testWidgets('5. shows loading indicator when AuthLoading and no user yet',
        (tester) async {
      final authRepo = FakeAuthRepository();

      await tester.pumpWidget(
        buildTestHub(
          authRepo: authRepo,
          initialUser: null,
          initialAuthState: const AuthLoading(),
        ),
      );
      await tester.pump();

      expect(find.byType(CircularProgressIndicator), findsOneWidget);
    });

    testWidgets('6. shows error state and retries via AuthController.bootstrap()',
        (tester) async {
      final authRepo = FakeAuthRepository()
        ..hasSessionResult = true
        ..currentUserResult = FakeAuthRepository.defaultUser;

      await tester.pumpWidget(
        buildTestHub(
          authRepo: authRepo,
          initialUser: null,
          initialAuthState: const AuthError('تعذر الاتصال بالخادم'),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('تعذر الاتصال بالخادم'), findsOneWidget);
      await tester.tap(find.text('إعادة المحاولة'));
      await tester.pumpAndSettle();

      expect(authRepo.getCurrentUserCalls, 1);
      expect(find.text('حسابي'), findsOneWidget);
    });

    testWidgets(
        '7. 401 on refresh via getCurrentUser transitions AuthState to Unauthenticated',
        (tester) async {
      final authRepo = FakeAuthRepository()
        ..getCurrentUserError =
            const UnauthorizedException('انتهت صلاحية الجلسة');

      final container = ProviderContainer(
        overrides: [
          authRepositoryProvider.overrideWithValue(authRepo),
        ],
      );
      addTearDown(container.dispose);

      container
          .read(authControllerProvider.notifier)
          .setAuthenticated(FakeAuthRepository.defaultUser);
      expect(container.read(authControllerProvider), isA<Authenticated>());

      await container.read(authControllerProvider.notifier).getCurrentUser();
      expect(container.read(authControllerProvider), isA<Unauthenticated>());
    });

    testWidgets(
        '8. responsive layout renders cleanly on compact, medium, and expanded widths',
        (tester) async {
      final authRepo = FakeAuthRepository();

      for (final size in const [
        Size(400, 800),
        Size(700, 900),
        Size(1000, 900),
      ]) {
        tester.view.physicalSize = size;
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.reset);

        await tester.pumpWidget(
          buildTestHub(
            authRepo: authRepo,
            initialAuthState:
                const Authenticated(FakeAuthRepository.defaultUser),
          ),
        );
        await tester.pumpAndSettle();

        expect(find.text('المنتجات'), findsOneWidget);
        expect(find.text('السحوبات'), findsOneWidget);
      }
    });

    testWidgets('9. WalletPage reconcile button triggers GET /api/wallet/reconcile',
        (tester) async {
      final authRepo = FakeAuthRepository();
      final walletRepo = FakeWalletRepository();

      await tester.pumpWidget(
        buildTestHub(
          authRepo: authRepo,
          walletRepo: walletRepo,
          initialAuthState: const Authenticated(FakeAuthRepository.defaultUser),
        ),
      );
      await tester.pumpAndSettle();

      final walletCard = find.text('المحفظة');
      await tester.ensureVisible(walletCard);
      await tester.pumpAndSettle();
      await tester.tap(walletCard);
      await tester.pumpAndSettle();

      final reconcileBtn = find.byKey(const ValueKey('wallet_reconcile_button'));
      await tester.ensureVisible(reconcileBtn);
      await tester.pumpAndSettle();
      await tester.tap(reconcileBtn);
      await tester.pumpAndSettle();

      expect(walletRepo.reconcileCalls, 1);
      expect(find.text('متطابق'), findsOneWidget);
    });

    testWidgets(
        '10. navigates to NotificationsPage and ReferralDownlinePage and back cleanly',
        (tester) async {
      final authRepo = FakeAuthRepository();

      await tester.pumpWidget(
        buildTestHub(
          authRepo: authRepo,
          initialAuthState: const Authenticated(FakeAuthRepository.defaultUser),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('الإشعارات'), findsOneWidget);
      expect(find.text('شبكة الإحالات'), findsOneWidget);
      expect(find.text('المنتجات'), findsOneWidget);
      expect(find.text('طلباتي'), findsOneWidget);
      expect(find.text('المحفظة'), findsOneWidget);
      expect(find.text('العمولات'), findsOneWidget);
      expect(find.text('السحوبات'), findsOneWidget);

      final notificationsCard = find.text('الإشعارات');
      await tester.ensureVisible(notificationsCard);
      await tester.pumpAndSettle();
      await tester.tap(notificationsCard);
      await tester.pumpAndSettle();
      expect(find.byType(NotificationsPage), findsOneWidget);

      await tester.pageBack();
      await tester.pumpAndSettle();
      expect(find.byType(HomeHubPage), findsOneWidget);

      final referralsCard = find.text('شبكة الإحالات');
      await tester.ensureVisible(referralsCard);
      await tester.pumpAndSettle();
      await tester.tap(referralsCard);
      await tester.pumpAndSettle();
      expect(find.byType(ReferralDownlinePage), findsOneWidget);

      await tester.pageBack();
      await tester.pumpAndSettle();
      expect(find.byType(HomeHubPage), findsOneWidget);
    });
  });
}
