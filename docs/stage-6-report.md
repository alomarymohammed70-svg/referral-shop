# تقرير المرحلة السادسة — Commission Engine & Referral Tree

## 1. النطاق

نُفذت المرحلة السادسة فقط بعد اعتماد المرحلة الخامسة. أضيف محرك عمولات entitlement records مرتبط بالطلبات المكتملة، وسلسلة الإحالة الفعلية من `users.referred_by_user_id`. لم تُنفذ Wallet أو Ledger أو Withdrawals أو Payouts أو Payments أو أي توزيع مالي لاحق، ولا يوجد public commission-creation endpoint.

## 2. Schema وmigration

أضيفت `database/migrations/0005_commissions.sql` وجدول `commissions`، كما أضيف `database/schema/commissions.ts` إلى فهرس Drizzle.

السجل يحفظ `order_id` و`beneficiary_user_id` و`source_user_id` و`level` و`rate` و`eligible_base_amount` و`commission_amount` و`currency` و`status` و`completed_at` و`eligible_at` و`reversed_at`. العملة محصورة في `YER`، والحالة محصورة في `HELD` و`ELIGIBLE` و`REVERSED`، مع دعم schema للحالة المستقبلية `REVERSED` دون workflow reversal عام.

تفرض قاعدة البيانات foreign keys للطلب والمشتري والمستفيد، ومستويات 1–3، ومبالغ غير سالبة، وrate بين 0 و1. وتفرض unique constraint نهائيًا على `(order_id, beneficiary_user_id, level)`، مع فهارس البحث حسب المستفيد والحالة والاستحقاق والطلب. لا توجد أي جداول Wallet أو Ledger أو Withdrawals أو Payouts أو Payments.

## 3. النسب والحساب

النسب مركزية server-side في `commission.policy.ts` وليست جزءًا من DTO أو مدخلات العميل:

| المستوى | النسبة |
| ------: | -----: |
|       1 |    20% |
|       2 |    10% |
|       3 |     5% |

تُحسب المبالغ بوحدة cents عبر `BigInt`، ثم تُخزن كـ PostgreSQL `numeric`. قاعدة العمولة هي:

`eligible_base_amount = subtotal - discount_amount`

ولا يدخل `shipping_amount` في الحساب. المثال `subtotal=12000` و`discount=2000` و`shipping=1000` ينتج base قدره `10000`، ثم عمولات `2000` و`1000` و`500` عند توفر المستويات الثلاثة.

كل سجل يحفظ snapshot للمصدر والمستفيد والمستوى والنسبة والقاعدة والمبلغ والعملة وتواريخ completion/eligibility؛ لذلك لا يعاد احتساب السجل التاريخي عند تغيير السعر أو النسبة أو sponsor chain لاحقًا.

## 4. Referral traversal

يتتبع `CommissionService.loadSponsors()` الحقل `users.referred_by_user_id` بدءًا من مشتري الطلب، وبحد أقصى ثلاثة مستويات. لا يُنشأ referral tree موازٍ ولا توجد public sponsor mutation.

المستويات المفقودة لا تُستبدل ولا يعاد توزيعها؛ يتوقف traversal عند غياب sponsor. المشتري يبدأ ضمن visited set، وتُرفض الدورة المرجعية إن ظهرت. لا يُنشأ beneficiary وهمي، ولا يمكن للمشتري أن يحصل على عمولة من نفسه. المستفيدون يجب أن يكونوا users موجودين بسبب foreign keys.

## 5. Eligibility وstate machine

`distributeForCompletedOrder()` يقفل الطلب داخل transaction، ويرفض أي حالة غير `COMPLETED` أو أي طلب بلا `completed_at`. عند إنشاء السجل تكون الحالة `HELD`، و`eligible_at` يحسب في SQL من `completed_at + interval '7 days'`.

`releaseEligibleCommissions()` وظيفة واضحة قابلة للاستدعاء من worker مستقبلي، لكنها لا تنشئ scheduler الآن. تستخدم `eligible_at <= now()` داخل PostgreSQL، فتنتقل السجلات المستحقة فقط من `HELD` إلى `ELIGIBLE`. لا يمكنها إعادة إصدار event لسجل أصبح `ELIGIBLE` لأن شرط التحديث يقتصر على `HELD`. لا توجد عملية حذف للسجلات.

## 6. Idempotency والتزامن

التوزيع كله داخل `DatabaseService.transaction`. وعند إكمال الطلب يستخدم `OrderRepository.transitionWithCallback()` transaction واحدة تبدأ بقفل الطلب، ثم تحدثه إلى `COMPLETED`، ثم تحسب referral chain وتنشئ commission records وتكتب audit events قبل `COMMIT`. الإدراج يستخدم:

`ON CONFLICT (order_id, beneficiary_user_id, level) DO NOTHING`

وبذلك تعيد إعادة معالجة الطلب نتيجة فارغة للسجلات الموجودة ولا تنشئ duplicate commission. كما أن unique constraint في PostgreSQL هو الحماية النهائية، وليس application check فقط. الطلب نفسه يُقفل بـ `FOR UPDATE` قبل قراءة حالته وسلسلة المصدر. إذا فشل commission insert أو referral traversal أو commission audit، يرمي callback الخطأ، وينفذ `DatabaseService` rollback للطلب والعمولات وaudit معًا؛ فلا يبقى `COMPLETED` بلا commissions ولا commissions بعد فشل completion.

انتقال الطلب إلى `COMPLETED` يستدعي التوزيع داخليًا من `OrderService`، ولا توجد نقطة API عامة لإنشاء أو تعديل commission. إذا لم توجد sponsors فلن تُنشأ سجلات، وإذا وجدت مستويات فعلية فلكل مستوى سجل مستقل. transaction التوزيع atomic لكل سجلات العمولة، لكن transition الطلب نفسه يسبق استدعاء التوزيع؛ لذلك يبقى ربط transition والتوزيع عبر transaction موحدة تحسينًا لاحقًا إذا أصبح هذا الضمان مطلوبًا.

## 7. Audit وRBAC/security

أضيفت الأحداث:

- `commission.created`
- `commission.held`
- `commission.eligible`

يوفر `AuditService.recordWithClient()` مسارًا يمرر نفس `PoolClient` إلى `AuthRepository.insertAudit()`. لذلك `commission.created` و`commission.held` يدخلان نفس transaction مع commission insert، كما يدخل `commission.eligible` نفس transaction مع transition eligibility. لا يُرسل `commission.eligible` إلا بعد transition حقيقي من `HELD`. لا يحتوي metadata على secrets أو session data. إنشاء العمولات عملية داخلية عبر service فقط؛ العميل لا يرسل commission amount أو rate أو beneficiary أو level أو base أو status أو wallet amount. لا توجد صلاحيات أو controller عام جديد يتيح إنشاء أو تعديل العمولة.

تمنع قيود التطبيق وقاعدة البيانات عمولة الطلبات غير المكتملة، والمستويات فوق 3، والعملة غير المدعومة، والمبالغ السالبة، والمستفيدين غير الموجودين، والتكرار، والدورات المرجعية. Sponsor source remains the immutable existing `referred_by_user_id` relation.

## 8. الاختبارات والنتائج

أضيفت `apps/api/test/commissions.test.ts` وتغطي مركزية 20/10/5، الحساب بوحدة cents، استبعاد shipping، ومنع القاعدة السالبة أو rate عميل.

أضيفت `apps/api/test/commissions-service.test.ts` وتغطي إنشاء sponsor فعلي فقط، توقف traversal عند المستوى المفقود، رفض `APPROVED` قبل أي insert، idempotency عند تعارض كل الإدخالات، انتقال `HELD` إلى `ELIGIBLE`، واستخدام `now()` في قاعدة البيانات وتسجيل audit transition.

أضيفت `apps/api/test/order-commission-atomicity.test.ts` وتغطي صراحةً فشل commission insert، وفشل commission audit بعد insert، والنجاح الكامل. في سيناريوهات الفشل يبقى الطلب `APPROVED` ولا تبقى commission أو commission audit، وفي النجاح يصبح `COMPLETED` وتوجد السجلات والأحداث المتوقعة.

أضيفت `apps/api/test/commissions-postgres.integration.test.ts` لاختبار PostgreSQL حقيقي عند توفير `DATABASE_URL` وتشغيل `RUN_POSTGRES_INTEGRATION=true`. يغطي الاختبار transaction completion الناجحة، rollback عند فشل referral distribution، rollback عند فشل commission audit بعد insert، وإعادة التوزيع idempotently. الاختبار skipped في Sandbox الحالي لعدم توفر PostgreSQL؛ لذلك لم أدّعِ اختبار transactions أو row locks أو unique constraints فعليًا هنا.

تم تحديث اختبار PostgreSQL ليستخدم `OrderService` و`OrderRepository` و`CommissionService` و`AuditService` الحقيقيين مع transaction قاعدة البيانات، ويغطي completion الناجح، فشل referral distribution بسبب cycle، فشل commission audit بعد insert، وإعادة التوزيع idempotently. في بيئة PostgreSQL حقيقية تثبت سيناريوهات الفشل rollback الفعلي للطلب والcommission والـ audit.

النتائج المحلية حتى الآن:

- `pnpm --filter @referralshop/api test` — نجح، 64 اختبارًا؛ و6 اختبارات PostgreSQL متخطاة لغياب البيئة.
- `pnpm --filter @referralshop/api test:postgres` — SKIPPED فعليًا: اختبارات PostgreSQL الأربعة متخطاة لغياب `DATABASE_URL`.
- `pnpm typecheck` — نجح لكل workspace.
- `pnpm build` — نجح لكل workspace.

تم تشغيل `pnpm format` ثم `pnpm format:check` ثم `pnpm typecheck` ثم `pnpm test` ثم `pnpm build` قبل الـ commit النهائي.

## 9. الملفات المهمة

```text
database/migrations/0005_commissions.sql
database/schema/commissions.ts
database/schema/index.ts
apps/api/src/commissions/commission.policy.ts
apps/api/src/commissions/commission.service.ts
apps/api/src/commissions/commission.module.ts
apps/api/src/audit/audit.service.ts
apps/api/src/orders/order.repository.ts
apps/api/src/orders/order.service.ts
apps/api/src/orders/order.module.ts
apps/api/test/commissions.test.ts
apps/api/test/commissions-service.test.ts
apps/api/test/order-commission-atomicity.test.ts
apps/api/test/commissions-postgres.integration.test.ts
```

## 10. القيود والتوقف

لم تُنفذ آلية reversal الكاملة، ولا scheduler أو worker job فعلي لـ release، ولا Wallet أو Ledger أو Withdrawals أو Payouts أو Payments. `REVERSED` موجود لدعم النموذج المستقبلي فقط. كما لم تُشغّل اختبارات PostgreSQL فعليًا في هذه البيئة لعدم توفر خادم PostgreSQL؛ الاختبارات جاهزة وتُظهر `SKIPPED` بوضوح. Sponsor لا يملك public mutation endpoint؛ فرض immutability على مستوى trigger قاعدة البيانات مؤجل إذا أصبح مطلوبًا لاحقًا.

هذه المرحلة متوقفة بعد محرك العمولات وسجلات الاستحقاق فقط، وبانتظار مراجعة المستخدم. لن تبدأ المرحلة السابعة أو أي مرحلة مالية لاحقة تلقائيًا.
