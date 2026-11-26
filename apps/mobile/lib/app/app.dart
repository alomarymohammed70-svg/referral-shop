import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../core/responsive/responsive.dart';
import '../core/theme/app_theme.dart';
import '../features/auth/presentation/controllers/auth_controller.dart';
import '../features/auth/presentation/controllers/auth_state.dart';
import '../features/auth/presentation/pages/authenticated_placeholder_page.dart';
import '../features/auth/presentation/pages/login_page.dart';

class ReferralShopApp extends ConsumerStatefulWidget {
  const ReferralShopApp({super.key});

  @override
  ConsumerState<ReferralShopApp> createState() => _ReferralShopAppState();
}

class _ReferralShopAppState extends ConsumerState<ReferralShopApp> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      ref.read(authControllerProvider.notifier).bootstrap();
    });
  }

  @override
  Widget build(BuildContext context) {
    final authState = ref.watch(authControllerProvider);

    final Widget home;
    switch (authState) {
      case AuthInitial():
      case AuthLoading():
        home = const Scaffold(
          body: Center(
            child: CircularProgressIndicator(),
          ),
        );
      case Authenticated(user: final user):
        home = AuthenticatedPlaceholderPage(user: user);
      case Unauthenticated():
        home = const LoginPage();
      case AuthError(message: final message):
        home = Scaffold(
          body: Center(
            child: Padding(
              padding: const EdgeInsets.all(24.0),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Icon(
                    Icons.cloud_off_outlined,
                    size: 56,
                    color: Colors.orange,
                  ),
                  const SizedBox(height: 16),
                  Text(
                    message,
                    textAlign: TextAlign.center,
                    style: const TextStyle(fontSize: 16),
                  ),
                  const SizedBox(height: 24),
                  FilledButton.icon(
                    icon: const Icon(Icons.refresh),
                    label: const Text('إعادة المحاولة'),
                    onPressed: () {
                      ref.read(authControllerProvider.notifier).bootstrap();
                    },
                  ),
                  const SizedBox(height: 12),
                  TextButton(
                    onPressed: () {
                      ref.read(authControllerProvider.notifier).logout();
                    },
                    child: const Text('الذهاب لتسجيل الدخول'),
                  ),
                ],
              ),
            ),
          ),
        );
    }

    return MaterialApp(
      title: 'Referral Shop',
      debugShowCheckedModeBanner: false,
      theme: AppTheme.light,
      builder: (context, child) {
        return ResponsiveBuilder(
          child: child ?? const SizedBox.shrink(),
        );
      },
      home: home,
    );
  }
}
