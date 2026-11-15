# Phase 8 Implementation Report — Withdrawal System

## 1. Files changed

تمت إضافة migration `database/migrations/0007_withdrawals.sql` وschema `database/schema/withdrawals.ts`، مع تحديث `database/schema/ledger.ts` و`database/schema/index.ts` لدعم قيود وربط withdrawals.

في API أضيفت الملفات التالية: `apps/api/src/withdrawals/withdrawal.dto.ts`، `withdrawal.service.ts`، `withdrawal.controller.ts`، و`withdrawal.module.ts`. تم تسجيل `WithdrawalModule` في `apps/api/src/app.module.ts`، وتحديث script `apps/api/package.json` لإضافة PostgreSQL integration test.

أضيفت الاختبارات `apps/api/test/withdrawal.test.ts` و`apps/api/test/withdrawals-postgres.integration.test.ts`.

## 2. Database وLedger integration

تنشئ migration جدول `withdrawals` بالمعلومات المالية الأساسية، رقم سحب فريد، المستخدم، المبلغ، العملة، الرسوم، `net_amount`، طريقة السحب، `payout_details_snapshot`، الحالة، مفاتيح idempotency، أوقات الانتقالات، actors، ومرجع التحويل.

القيود داخل PostgreSQL تفرض `YER`، الحد الأدنى `10,000.00`، رسوم `0`، صافي المبلغ الدقيق، طرق السحب الثلاث (`BANK_TRANSFER`, `EXCHANGE`, `E_WALLET`)، الحالات المسموحة، uniqueness لمفتاح إنشاء السحب لكل مستخدم، وuniqueness لمفتاح تأكيد التحويل.

يوجد trigger يمنع تعديل الحقول المالية أو طريقة السحب أو payout snapshot أو request fingerprint بعد الإنشاء. أما status وحقول المعالجة التشغيلية فتتغير فقط عبر state machine داخل services ومع row lock.

تم توسيع Ledger Phase 7 بشكل متوافق: أصبح `commission_id` nullable، وأضيف `withdrawal_id`. يسمح ledger الآن بسجلات `WITHDRAWAL` من نوع `DEBIT` أو `CREDIT`، مع constraint يفرض أن كل withdrawal ledger entry مرتبط بـ withdrawal صحيح، وكل commission entry يبقى commission credit صحيحًا. بقيت سجلات ledger immutable عبر trigger السابق.

## 3. Withdrawal state machine

الانتقالات المسموحة هي:

```text
PENDING -> APPROVED
PENDING -> REJECTED
APPROVED -> TRANSFERRED
APPROVED -> FAILED
```

لا يستطيع المستخدم تغيير الحالة. لا توجد انتقالات عكسية أو إعادة معالجة لحالة نهائية. الموافقة والتأكيد والفشل والرفض محمية بـ `SELECT ... FOR UPDATE` وشرط الحالة المتوقع.

## 4. Accounting model والحجز

عند إنشاء طلب سحب ناجح، ينفذ النظام داخل transaction واحدة:

```text
lock wallet row
validate projection مقابل ledger-derived balance
validate amount and available funds
create withdrawal with immutable payout snapshot
create WITHDRAWAL DEBIT ledger entry
decrease wallet projection
write withdrawal.created and withdrawal.reservation_created audit
COMMIT
```

الـ debit هنا هو reservation/pending debit. لذلك ينخفض الرصيد المتاح فورًا، ولا يمكن لطلب آخر استعمال الأموال نفسها. عند `REJECTED` أو `FAILED` ينشئ النظام `WITHDRAWAL CREDIT` تعويضية مرتبطة بنفس withdrawal، ويرفع projection atomically ويسجل `withdrawal.reservation_released`. لا يتم تعديل أو حذف الـ debit الأصلي. حالة `FAILED` متاحة فقط من `APPROVED`، ومعناها أن التحويل لم يكتمل؛ أما `TRANSFERRED` فحالة نهائية لا يمكن تحويلها إلى `FAILED` ولا تحريرها بهذه الآلية.

عند `TRANSFERRED` لا ينشئ النظام debit ثانيًا؛ يتم فقط تثبيت حالة التحويل ووقت التنفيذ والموظف ومرجع التحويل مع audit. وبذلك لا يحدث double debit.

الرصيد المستخدم للحجز هو الرصيد المشتق من ledger بعد مطابقته مع `wallet_accounts.available_balance`. commissions بحالة `HELD` لا توجد لها ledger credits، وبالتالي لا تدخل الرصيد المتاح.

## 5. Concurrency وdouble-spend

إنشاء السحب يقفل صف wallet باستخدام `FOR UPDATE`، ويقارن projection مع ledger-derived balance، ثم يستخدم شرطًا ذريًا في PostgreSQL:

```sql
UPDATE wallet_accounts
SET available_balance = available_balance - amount
WHERE user_id = $1 AND available_balance >= amount
```

بالإضافة إلى ذلك يوجد unique reference في ledger وunique idempotency على مستوى قاعدة البيانات. لذلك طلبان متزامنان بمبلغ `15,000` من رصيد `20,000` لا يستطيعان كلاهما النجاح؛ transaction واحدة تحصل على القفل وتنجح، والأخرى ترى الرصيد المتبقي وترفض.

إجراءات الرفض والفشل والتأكيد تقفل withdrawal نفسه. لذلك لا يمكن تنفيذ انتقالين متعارضين أو تحرير reservation مرتين.

## 6. Idempotency

إنشاء السحب يتطلب `Idempotency-Key`، ويخزن request fingerprint مشتقًا من المبلغ والطريقة وpayout details. إعادة الطلب بنفس المفتاح ونفس fingerprint تعيد نفس withdrawal، وإعادة استخدامه مع payload مختلف ترفض بـ conflict. المعالجة database-backed عبر unique index و`INSERT ... ON CONFLICT DO NOTHING`، وليست ذاكرة مؤقتة.

تأكيد التحويل يتطلب مفتاحًا آخر، ويخزن fingerprint لمرجع التحويل. إعادة التأكيد بنفس المفتاح والpayload بعد `TRANSFERRED` تعيد النتيجة الأصلية دون debit أو ledger جديد، بينما اختلاف المفتاح أو payload يرفض.

## 7. RBAC وownership

واجهات المستخدم محمية بـ `SessionGuard` وتستعمل session user فقط:

- `POST /api/withdrawals`
- `GET /api/withdrawals`
- `GET /api/withdrawals/:id`

القراءة محصورة بسحوبات المستخدم الحالي، ما يمنع IDOR.

واجهات الإدارة محمية بـ `SessionGuard` و`RolesGuard` وتتطلب واحدًا من:

```text
finance_employee
system_manager
system_owner
```

وتشمل listing والموافقة والرفض وتأكيد التحويل والفشل. لا تمنح أدوار المستخدم أو موظف الطلب أو مدير المنتجات صلاحيات مالية.

## 8. Security review

تم تطبيق validation للحد الأدنى، العملة، المبلغ العشري ذي منزلتين، الطرق، وحقول payout المطلوبة حسب الطريقة. الرسوم وnet amount والحالة والرصيد لا تأتي من العميل كمصدر حقيقة. payout details تُنسخ إلى snapshot وقت الإنشاء ولا تعتمد المعالجة اللاحقة على profile متغير.

لا توجد endpoint لتعديل ledger أو wallet مباشرة، ولا توجد endpoint للمستخدم لتغيير status أو actor أو transfer state. السجلات المالية التاريخية لا تعدل أو تحذف؛ rejection/failure يستخدمان compensating credit. بيانات payout لا تظهر إلا في قراءة المستخدم لطلبه أو واجهات الإدارة المصادق عليها.

## 9. Tests

أضيفت unit tests تغطي إنشاء reservation debit، minimum validation، mismatch/held funds، idempotent retry، payload mismatch، row locking، وdatabase balance guard.

أضيف PostgreSQL integration test جاهز يغطي إنشاء debit، concurrent withdrawals، idempotency، payload mismatch، rejection release، دورة الرصيد الكاملة بعد الرفض ثم التحويل، `APPROVED -> FAILED`، منع الرفض المزدوج، ومنع تحرير `TRANSFERRED`. كما تم تحديث أمر `test:postgres` ليشمل هذا الملف.

## 10. PostgreSQL status

تم تشغيل الأمر:

```text
pnpm --filter @referralshop/api test:postgres
```

والنتيجة الفعلية:

```text
SKIPPED — PostgreSQL/DATABASE_URL unavailable
```

لذلك لم أعتبر concurrency أو migration constraints أو trigger اختبارًا ناجحًا فعليًا في هذه البيئة. اختبارات unit واختبارات workspace نفذت فعليًا.

## 11. Validation commands

النتائج الفعلية:

- `pnpm format`: نجح.
- `pnpm format:check`: نجح.
- `pnpm typecheck`: نجح.
- `pnpm test`: نجح؛ اختبارات workspace مرّت، وPostgreSQL suites skipped بوضوح.
- API unit tests: `78 passed`، وPostgreSQL integration داخل API: `17 skipped` تشمل اختبارات Phase 8 الجديدة وتكاملات المراحل السابقة.
- `pnpm build`: نجح لجميع workspace packages.
- `pnpm --filter @referralshop/api test:postgres`: `17 skipped`، ولم تدّعَ PASS.
- `git diff --check`: نجح.

## 12. Known limitations

لا يوجد PostgreSQL حقيقي متاح في Sandbox، ولذلك لم تُثبت concurrency أو constraints وtriggers عبر قاعدة فعلية في هذه الجلسة. لا يوجد bank API أو payment gateway؛ تأكيد التحويل يدوي بواسطة موظف مالي كما تنص مواصفات Phase 8.

تم تنفيذ رسوم السحب كصفر ثابت، ولم تتم إضافة حدود يومية أو تقارير مالية أو reversal workflow مستقل خارج compensating credit المطلوب لتحرير reservation. لم تبدأ Phase 9.

## 13. Commit

تم تسجيل التنفيذ الأساسي في commit `1123b30`، والتصحيح المالي في commit `6b41f36` (`fix: verify withdrawal accounting lifecycle`). سيتوقف العمل بانتظار مراجعة المستخدم.
