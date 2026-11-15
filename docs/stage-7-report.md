# تقرير Phase 7 — Wallet & Immutable Ledger

## النطاق والحالة

تم تنفيذ Phase 7 فقط من Referral Shop. أصبحت المعاملات المالية المعتمدة على العمولات `ELIGIBLE` مرتبطة بـ immutable ledger، مع wallet projection وقراءة آمنة وreconciliation. لم يبدأ Phase 8، ولا withdrawals أو payouts أو reversal workflow أو أي مرحلة لاحقة.

## Migration وقيود قاعدة البيانات

أضيفت migration `database/migrations/0006_wallet_ledger.sql` لإنشاء:

- `wallet_accounts` كـ projection لرصيد المستخدم المتاح بعملة `YER`.
- `ledger_entries` كمصدر الحقيقة المالي.
- حصر الإصدار الأول في `YER` و`COMMISSION`، وقيود على `CREDIT`/`DEBIT` مع السماح الفعلي حاليًا بـ commission credit فقط.
- مبالغ `numeric(14,2)` موجبة، دون استخدام floating point في الحسابات التطبيقية.
- ربط entry بعمولة محددة، مع `UNIQUE (reference_type, reference_id, entry_type)` لمنع تكرار credit.
- trigger على PostgreSQL يمنع `UPDATE` و`DELETE` من `ledger_entries`؛ التصحيح المستقبلي يكون عبر reversal workflow، وهو خارج نطاق هذه المرحلة.

## Ledger وCommission → Ledger

أضيفت `LedgerService` و`LedgerModule`. بعد مراجعة قبول Phase 7، أصبح `LedgerService.releaseHeldCommissionInTransaction()` هو المسار authoritative الوحيد الذي يغيّر commission من `HELD` إلى `ELIGIBLE`. لا توجد عملية `UPDATE commissions ... status = 'ELIGIBLE'` أخرى في services أو repositories.

عند تحرير العمولة:

1. تقفل عملية اختيار commission المستحقة باستخدام `FOR UPDATE SKIP LOCKED`.
2. يستعمل المسار authoritative `UPDATE ... WHERE status = 'HELD' AND eligible_at <= now()`؛ وUPDATE نفسه يأخذ قفل الصف ويتحقق من الاستحقاق.
3. ينفذ `LedgerService` إدخال credit بـ `INSERT ... ON CONFLICT DO NOTHING`.
4. يحدث wallet projection ذريًا في نفس `PoolClient`.
5. يسجل `ledger.created` عبر نفس الاتصال.
6. يسجل `commission.eligible` داخل نفس transaction.

لا يوجد endpoint لتغيير commission status، و`LedgerService` لا يضيف credit إلا بعد التحقق من commission صحيحة بحالة `ELIGIBLE` وعملة `YER`. المسار القديم في `CommissionService` لم يعد ينفذ status update مباشرة؛ بل يستدعي المسار authoritative فقط.

إذا فشل ledger أو wallet أو audit، تفشل transaction كاملة وتعود commission إلى حالتها السابقة ولا يبقى ledger credit أو projection جزئي. لا تدخل commissions بحالة `HELD` إلى الرصيد المتاح.

تم الحفاظ على atomicity الموجودة في Phase 6 عند إنشاء commission records وaudits، مع توفير مسار transaction-aware من `CommissionService` يمكن استدعاؤه من transaction مالك العملية.

## Wallet وReconciliation

أضيفت `WalletService` و`WalletController` مع:

- `GET /wallet` لقراءة projection والرصيد المشتق من ledger.
- `GET /wallet/transactions` لقراءة entries الخاصة بالمستخدم المصادق عليه.
- `GET /wallet/reconcile` لتسجيل `wallet.reconciled` وإظهار حالة المطابقة.
- مقارنة دقيقة باستخدام decimal-to-cents/BigInt بدل floating point.
- كشف mismatch دون تصحيح صامت أو تعديل ledger.

كما أضيف `GET /commissions` لعرض commission read model الخاص بالمستخدم المصادق عليه، بما في ذلك order number وledger timestamp عند توفره.

## الأمان وIDOR وRBAC

جميع endpoints الجديدة read-only ومحمية بـ `SessionGuard`. لا تقبل `user_id` من العميل؛ تُستخرج هوية المستخدم من session المصادق عليها. لا توجد endpoints عامة لإنشاء أو تعديل أو حذف ledger أو wallet أو commission. لم تتم إضافة صلاحيات إدارية أو عمليات سحب.

## Idempotency والتزامن

- تكرار معالجة نفس commission محمي بــ unique constraint على مستوى PostgreSQL، ويمنع `ON CONFLICT DO NOTHING` تكرار ledger credit أو تحديث wallet مرة ثانية.
- المعالجة المتزامنة تستخدم `FOR UPDATE SKIP LOCKED` وشرط `status = 'HELD'`، بحيث يعالج عامل واحد الصف، بينما يتخطاه العامل الآخر.
- التحديث المالي والـ audit يستخدمان نفس transaction والاتصال، فلا توجد نتيجة نجاح جزئية.

## الاختبارات

أضيفت:

- `apps/api/test/ledger.test.ts`: المسار authoritative، منع commission غير المستحقة، منع HELD، duplicate processing، rollback propagation عند فشل Ledger أو audit.
- `apps/api/test/wallet.test.ts`: exact decimal reconciliation، mismatch دون تصحيح صامت، وقراءة transactions بنطاق user محدد من الخدمة.
- `apps/api/test/wallet-ledger-postgres.integration.test.ts`: اختبار حقيقي جاهز لـ PostgreSQL يختبر eligible credit، HELD no-credit، concurrent eligibility، rollback عند فشل audit، وimmutable trigger.
- تم تحديث `apps/api/test/commissions-service.test.ts` و`commissions-postgres.integration.test.ts` لحقن `LedgerService`.
- تم تحديث script `apps/api/package.json` لتشغيل اختبارات orders وcommissions وwallet-ledger معًا.

النتائج الفعلية في هذه البيئة:

- `pnpm format`: نجح.
- `pnpm format:check`: نجح.
- `pnpm typecheck`: نجح.
- `pnpm test`: نجح؛ جميع اختبارات workspace مرّت.
- API: بعد هذا التصحيح `73 passed`, و`11 skipped`.
- PostgreSQL integration: `SKIPPED — PostgreSQL/DATABASE_URL unavailable`؛ لذلك لم أدّعِ اختبار row locking/concurrency أو trigger فعليًا في هذه البيئة.
- `pnpm build`: نجح لجميع workspace packages.
- `git diff --check`: لا توجد أخطاء whitespace.

## الملفات الرئيسية

- `database/migrations/0006_wallet_ledger.sql`
- `database/schema/wallet.ts`
- `database/schema/ledger.ts`
- `apps/api/src/ledger/ledger.service.ts`
- `apps/api/src/ledger/ledger.module.ts`
- `apps/api/src/wallet/wallet.service.ts`
- `apps/api/src/wallet/wallet.controller.ts`
- `apps/api/src/wallet/wallet.module.ts`
- `apps/api/src/commissions/commission.service.ts`
- `apps/api/test/ledger.test.ts`
- `apps/api/test/wallet.test.ts`
- `apps/api/test/wallet-ledger-postgres.integration.test.ts`

## الاعتماد والنطاق

Phase 7 جاهزة للمراجعة. تم تسجيل تغييرات التنفيذ في commit `6b6bc22` (`feat: implement wallet ledger foundation`). لم تبدأ Phase 8، ولن يتم تنفيذ Withdrawals أو Payouts أو أي مرحلة لاحقة قبل مراجعة المستخدم.
