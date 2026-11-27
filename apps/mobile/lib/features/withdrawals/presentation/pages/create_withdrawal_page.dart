import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/theme/app_colors.dart';
import '../../../auth/presentation/controllers/auth_controller.dart';
import '../../data/models/create_withdrawal_request.dart';
import '../../data/models/withdrawal_model.dart';
import '../controllers/withdrawal_controller.dart';
import '../state/withdrawal_state.dart';
import '../widgets/withdrawal_formatters.dart';
import 'withdrawal_details_page.dart';

/// Form page for submitting a new withdrawal request.
///
/// Server remains the sole authority for fee, netAmount, currency, and
/// Idempotency-Key handling (delegated to repository).
class CreateWithdrawalPage extends ConsumerStatefulWidget {
  const CreateWithdrawalPage({super.key});

  @override
  ConsumerState<CreateWithdrawalPage> createState() =>
      _CreateWithdrawalPageState();
}

class _CreateWithdrawalPageState extends ConsumerState<CreateWithdrawalPage> {
  final _formKey = GlobalKey<FormState>();

  final _amountController = TextEditingController();

  // BANK_TRANSFER controllers
  final _bankNameController = TextEditingController();
  final _accountHolderNameController = TextEditingController();
  final _bankAccountNumberController = TextEditingController();

  // EXCHANGE controllers
  final _providerNameController = TextEditingController();
  final _exchangeRecipientNameController = TextEditingController();
  final _recipientPhoneOrRefController = TextEditingController();

  // E_WALLET controllers
  final _walletProviderController = TextEditingController();
  final _walletAccountNumberController = TextEditingController();
  final _walletRecipientNameController = TextEditingController();

  WithdrawalMethod _selectedMethod = WithdrawalMethod.bankTransfer;
  bool _isSubmitting = false;

  @override
  void dispose() {
    _amountController.dispose();
    _bankNameController.dispose();
    _accountHolderNameController.dispose();
    _bankAccountNumberController.dispose();
    _providerNameController.dispose();
    _exchangeRecipientNameController.dispose();
    _recipientPhoneOrRefController.dispose();
    _walletProviderController.dispose();
    _walletAccountNumberController.dispose();
    _walletRecipientNameController.dispose();
    super.dispose();
  }

  Map<String, dynamic> _buildPayoutDetails() {
    return switch (_selectedMethod) {
      WithdrawalMethod.bankTransfer => {
          'bankName': _bankNameController.text.trim(),
          'accountHolderName': _accountHolderNameController.text.trim(),
          'accountNumber': _bankAccountNumberController.text.trim(),
        },
      WithdrawalMethod.exchange => {
          'providerName': _providerNameController.text.trim(),
          'recipientName': _exchangeRecipientNameController.text.trim(),
          'recipientPhoneOrReference':
              _recipientPhoneOrRefController.text.trim(),
        },
      WithdrawalMethod.eWallet => {
          'walletProvider': _walletProviderController.text.trim(),
          'accountNumber': _walletAccountNumberController.text.trim(),
          'recipientName': _walletRecipientNameController.text.trim(),
        },
      WithdrawalMethod.unknown => const <String, dynamic>{},
    };
  }

  Future<void> _submit() async {
    final currentState = ref.read(withdrawalControllerProvider);
    if (_isSubmitting || currentState is WithdrawalLoading) return;

    if (!(_formKey.currentState?.validate() ?? false)) return;

    setState(() {
      _isSubmitting = true;
    });

    final request = CreateWithdrawalRequest(
      amount: _amountController.text.trim(),
      method: _selectedMethod,
      payoutDetails: _buildPayoutDetails(),
    );

    final created = await ref
        .read(withdrawalControllerProvider.notifier)
        .createWithdrawal(request);

    if (!mounted) return;

    setState(() {
      _isSubmitting = false;
    });

    if (created != null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('تم إرسال طلب السحب بنجاح'),
          backgroundColor: AppColors.success,
        ),
      );
      Navigator.of(context).pushReplacement(
        MaterialPageRoute(
          builder: (_) => WithdrawalDetailsPage(
            withdrawalId: created.id,
            initialWithdrawal: created,
          ),
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = ref.watch(withdrawalControllerProvider);
    final isBusy = _isSubmitting || state is WithdrawalLoading;

    return Scaffold(
      appBar: AppBar(
        title: const Text('طلب سحب'),
        centerTitle: true,
      ),
      body: Directionality(
        textDirection: TextDirection.rtl,
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(16),
          child: Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 560),
              child: Form(
                key: _formKey,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    if (state is WithdrawalError) ...[
                      _buildErrorCard(context, state),
                      const SizedBox(height: 14),
                    ],
                    Card(
                      elevation: 0,
                      margin: EdgeInsets.zero,
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(16),
                        side: const BorderSide(color: AppColors.border),
                      ),
                      child: Padding(
                        padding: const EdgeInsets.all(16),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            Text(
                              'مبلغ السحب',
                              style: Theme.of(context)
                                  .textTheme
                                  .titleSmall
                                  ?.copyWith(
                                    fontWeight: FontWeight.w700,
                                    color: AppColors.textPrimary,
                                  ),
                            ),
                            const SizedBox(height: 10),
                            TextFormField(
                              key: const ValueKey('withdrawal_amount_field'),
                              controller: _amountController,
                              enabled: !isBusy,
                              keyboardType:
                                  const TextInputType.numberWithOptions(
                                decimal: true,
                              ),
                              inputFormatters: [
                                FilteringTextInputFormatter.allow(
                                  RegExp(r'[0-9.]'),
                                ),
                              ],
                              textDirection: TextDirection.ltr,
                              decoration: const InputDecoration(
                                labelText: 'المبلغ (YER)',
                                hintText: '10000.00',
                                helperText: 'الحد الأدنى للسحب 10,000.00 YER',
                                suffixText: 'YER',
                                border: OutlineInputBorder(),
                              ),
                              validator: WithdrawalFormatters.validateAmount,
                            ),
                          ],
                        ),
                      ),
                    ),
                    const SizedBox(height: 14),
                    Card(
                      elevation: 0,
                      margin: EdgeInsets.zero,
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(16),
                        side: const BorderSide(color: AppColors.border),
                      ),
                      child: Padding(
                        padding: const EdgeInsets.all(16),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            Text(
                              'طريقة السحب',
                              style: Theme.of(context)
                                  .textTheme
                                  .titleSmall
                                  ?.copyWith(
                                    fontWeight: FontWeight.w700,
                                    color: AppColors.textPrimary,
                                  ),
                            ),
                            const SizedBox(height: 12),
                            Wrap(
                              spacing: 8,
                              runSpacing: 8,
                              children: [
                                WithdrawalMethod.bankTransfer,
                                WithdrawalMethod.exchange,
                                WithdrawalMethod.eWallet,
                              ].map((method) {
                                final selected = _selectedMethod == method;
                                return ChoiceChip(
                                  label: Text(
                                    WithdrawalFormatters.methodLabel(method),
                                  ),
                                  selected: selected,
                                  onSelected: isBusy
                                      ? null
                                      : (isSelected) {
                                          if (!isSelected) return;
                                          setState(() {
                                            _selectedMethod = method;
                                          });
                                        },
                                );
                              }).toList(),
                            ),
                            const SizedBox(height: 16),
                            const Divider(height: 1),
                            const SizedBox(height: 16),
                            ..._buildMethodFields(isBusy),
                          ],
                        ),
                      ),
                    ),
                    const SizedBox(height: 20),
                    FilledButton(
                      key: const ValueKey('withdrawal_submit_button'),
                      onPressed: isBusy ? null : _submit,
                      style: FilledButton.styleFrom(
                        minimumSize: const Size.fromHeight(50),
                      ),
                      child: isBusy
                          ? const SizedBox(
                              width: 22,
                              height: 22,
                              child: CircularProgressIndicator(
                                strokeWidth: 2.5,
                                color: Colors.white,
                              ),
                            )
                          : const Text('إرسال طلب السحب'),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  List<Widget> _buildMethodFields(bool isBusy) {
    return switch (_selectedMethod) {
      WithdrawalMethod.bankTransfer => [
          _buildRequiredField(
            fieldKey: const ValueKey('bank_name_field'),
            controller: _bankNameController,
            label: 'اسم البنك',
            enabled: !isBusy,
          ),
          const SizedBox(height: 12),
          _buildRequiredField(
            fieldKey: const ValueKey('bank_holder_field'),
            controller: _accountHolderNameController,
            label: 'اسم صاحب الحساب',
            enabled: !isBusy,
          ),
          const SizedBox(height: 12),
          _buildRequiredField(
            fieldKey: const ValueKey('bank_account_field'),
            controller: _bankAccountNumberController,
            label: 'رقم الحساب',
            enabled: !isBusy,
            isLtr: true,
          ),
        ],
      WithdrawalMethod.exchange => [
          _buildRequiredField(
            fieldKey: const ValueKey('exchange_provider_field'),
            controller: _providerNameController,
            label: 'اسم شركة الصرافة',
            enabled: !isBusy,
          ),
          const SizedBox(height: 12),
          _buildRequiredField(
            fieldKey: const ValueKey('exchange_recipient_field'),
            controller: _exchangeRecipientNameController,
            label: 'اسم المستلم',
            enabled: !isBusy,
          ),
          const SizedBox(height: 12),
          _buildRequiredField(
            fieldKey: const ValueKey('exchange_phone_field'),
            controller: _recipientPhoneOrRefController,
            label: 'رقم هاتف المستلم أو المرجع',
            enabled: !isBusy,
            isLtr: true,
          ),
        ],
      WithdrawalMethod.eWallet => [
          _buildRequiredField(
            fieldKey: const ValueKey('ewallet_provider_field'),
            controller: _walletProviderController,
            label: 'مزود المحفظة الإلكترونية',
            enabled: !isBusy,
          ),
          const SizedBox(height: 12),
          _buildRequiredField(
            fieldKey: const ValueKey('ewallet_account_field'),
            controller: _walletAccountNumberController,
            label: 'رقم الحساب',
            enabled: !isBusy,
            isLtr: true,
          ),
          const SizedBox(height: 12),
          _buildRequiredField(
            fieldKey: const ValueKey('ewallet_recipient_field'),
            controller: _walletRecipientNameController,
            label: 'اسم المستلم',
            enabled: !isBusy,
          ),
        ],
      WithdrawalMethod.unknown => const [],
    };
  }

  Widget _buildRequiredField({
    required Key fieldKey,
    required TextEditingController controller,
    required String label,
    required bool enabled,
    bool isLtr = false,
  }) {
    return TextFormField(
      key: fieldKey,
      controller: controller,
      enabled: enabled,
      textDirection: isLtr ? TextDirection.ltr : null,
      decoration: InputDecoration(
        labelText: label,
        border: const OutlineInputBorder(),
      ),
      validator: (value) {
        if (value == null || value.trim().isEmpty) {
          return 'يرجى إدخال $label.';
        }
        return null;
      },
    );
  }

  Widget _buildErrorCard(BuildContext context, WithdrawalError error) {
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: AppColors.error.withValues(alpha: 0.1),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: AppColors.error.withValues(alpha: 0.3)),
      ),
      child: Row(
        children: [
          const Icon(Icons.error_outline, color: AppColors.error, size: 20),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              error.message,
              style: const TextStyle(
                color: AppColors.error,
                fontWeight: FontWeight.w600,
              ),
            ),
          ),
          if (error.errorType == WithdrawalErrorType.unauthorized)
            TextButton(
              onPressed: () {
                ref.read(authControllerProvider.notifier).logout();
              },
              child: const Text('تسجيل الدخول'),
            ),
        ],
      ),
    );
  }
}
