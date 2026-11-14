# تقرير المرحلة الخامسة — Orders & Order Lifecycle

## 1. النطاق

تم تنفيذ نظام الطلبات ودورة الحياة فقط بعد اعتماد وإغلاق المرحلة الرابعة. لم يتم إنشاء Commission أو Wallet أو Ledger أو Withdrawals أو Payouts أو Payment gateway أو Referral commission أو أي جداول مالية لاحقة، كما لم يتم تنفيذ كميات المخزون أو المستودعات أو FIFO أو inventory movements.

## 2. Schema وmigration

أضيفت `database/migrations/0003_orders.sql` ومخطط `database/schema/orders.ts`. كما أضيفت `0004_order_permissions.sql` لمنح `system_manager` صلاحية `orders:manage`، وتم تصحيح migration runner ليقرأ كل ملفات SQL الرقمية المرتبة ويطبق كل ملف مرة واحدة عبر `schema_migrations` بدل الاقتصار على migration واحد:

- `orders`: UUID، `user_id`، رقم طلب unique، `status`، المبالغ، العملة، customer snapshots، التواريخ، أسباب الرفض/الإلغاء، actor fields، وحقول idempotency.
- `order_items`: product reference، اسم المنتج snapshot، unit price snapshot، quantity، line total، وتاريخ الإنشاء.

تستخدم المبالغ PostgreSQL `numeric`، وتفرض SQL checks عدم السلبية، عملة `YER` فقط، quantity موجبة، line total مطابقًا للـ unit price مضروبًا في quantity، وإجمالي الطلب مطابقًا لـ subtotal - discount + shipping. `discount_amount` و`shipping_amount` يبدآن بصفر server-side.

يوجد unique constraint على `(user_id, idempotency_key)`، وunique order number مستقل عن UUID primary key. لا يوجد DELETE endpoint أو حذف مباشر مصمم للطلبات.

## 3. إنشاء الطلب وprice snapshot

`POST /api/orders` يقبل `items` فقط: `productId` و`quantity`، مع `Idempotency-Key` header. لا يقبل price أو line total أو subtotal أو total أو discount أو shipping أو commission أو balance.

داخل transaction:

1. يتحقق من idempotency key الموجود سابقًا.
2. يطبع العناصر ويجمع الكميات المتكررة لنفس المنتج.
3. يقفل المنتج بـ `FOR SHARE` ويشترط `active + available`.
4. يقرأ السعر الحالي من `product_price_versions` ولا يثق بأي قيمة من العميل.
5. يحول المبلغ إلى cents عبر `BigInt` ويحسب line totals وsubtotal دون floating point.
6. ينشئ order number من sequence.
7. يحفظ `product_name_snapshot` و`unit_price_snapshot` و`quantity` و`line_total`.
8. يحفظ discount وshipping بصفر وtotal محسوبًا على الخادم.

تغيير اسم أو سعر المنتج بعد إنشاء الطلب لا يعيد كتابة snapshots الموجودة في order items.

يوجد في orders حقلا `customer_name_snapshot` و`customer_address_snapshot`، ويُحفظ `customer_phone_snapshot` من المستخدم. مخطط المصادقة الحالي لا يحتوي بعد على name/address profile fields، لذلك تبقى حقولا الاسم والعنوان nullable حتى إضافة profile module لاحقًا، دون قبول قيم مالية أو تاريخية غير موثوقة من body الطلب.

## 4. Idempotency والتزامن

يحصل كل طلب على `request_fingerprint` من العناصر normalized والمرتبة، إضافة إلى unique idempotency key لكل مستخدم. إعادة نفس المفتاح ونفس fingerprint تعيد الطلب الأصلي ولا تسجل `order.created` مرة ثانية. إعادة المفتاح مع payload مختلف ترفض العملية.

يوجد race-safe database uniqueness داخل transaction. عند حدوث unique violation نتيجة إنشاء متزامن، يقوم `DatabaseService.transaction` أولًا بعمل `ROLLBACK` وإعادة الخطأ، ثم يمسك `OrderRepository` الخطأ خارج transaction ويعيد تحميل الطلب الفائز من pool connection نظيف. لذلك لا ينفذ SELECT داخل transaction aborted. إذا اختلف `request_fingerprint` يُرفض الطلب الثاني، وإذا تطابق يُعاد نفس order ID وorder number.

## 5. State machine

الحالات:

- `PENDING`
- `APPROVED`
- `REJECTED`
- `COMPLETED`
- `CANCELLED`

الانتقالات المسموحة:

- `PENDING -> APPROVED`
- `PENDING -> REJECTED`
- `PENDING -> CANCELLED`
- `APPROVED -> COMPLETED`
- `APPROVED -> CANCELLED`

يمنع service الانتقالات العشوائية مثل `REJECTED -> APPROVED` و`COMPLETED -> PENDING` و`COMPLETED -> CANCELLED`. يتطلب الرفض والإلغاء سببًا، وتحدث transition داخل transaction مع `FOR UPDATE`.

عند `APPROVED -> COMPLETED` يسجل النظام `completed_at` وaudit event واضحًا. لا يتم تشغيل أي commission.

## 6. API

### User API

- `POST /api/orders`: إنشاء طلب للمستخدم المصادق عليه.
- `GET /api/orders`: عرض طلبات المستخدم الحالي فقط.
- `GET /api/orders/:id`: عرض طلب للمستخدم الحالي فقط.

### Admin API

المسارات محمية بـ `SessionGuard` و`RolesGuard`، وتقبل الأدوار `order_employee` و`system_manager` و`system_owner` فقط:

- `GET /api/admin/orders`
- `POST /api/admin/orders/:id/approve`
- `POST /api/admin/orders/:id/reject`
- `POST /api/admin/orders/:id/complete`
- `POST /api/admin/orders/:id/cancel`

لا يملك `user` أو `finance_employee` أو `product_manager` صلاحيات إدارة الطلبات.

## 7. IDOR وvalidation

الاستعلامات الخاصة بالمستخدم تستخدم `WHERE id = $1 AND user_id = $2`، لذلك لا يكفي معرفة UUID لقراءة طلب مستخدم آخر. الـ admin API منفصل ومحمٍ بالأدوار.

يستخدم DTO validation وglobal whitelist/forbid unknown behavior. quantity يجب أن تكون integer موجبة، والقائمة غير فارغة، ورفض/إلغاء يتطلبان reason. لا توجد حقول مالية أو commission أو balance في DTO إنشاء الطلب.

## 8. Audit Log

أضيفت الأحداث:

- `order.created`
- `order.approved`
- `order.rejected`
- `order.completed`
- `order.cancelled`

كل event يحتوي actor وentity وrequest context عند توفره، ولا يسجل password أو OTP أو session token أو secrets.

## 9. الاختبارات والنتائج

أضيفت `apps/api/test/orders.test.ts` وتغطي:

- الإنشاء وIdempotency-Key.
- منع الإنشاء دون idempotency key.
- إعادة النتيجة الأصلية دون audit مكرر.
- رفض الحقول المالية وcommission وbalance والـ empty/invalid DTO boundaries.
- منع IDOR عبر user scope.
- انتقالات PENDING الصحيحة.
- APPROVED إلى COMPLETED.
- رفض الانتقالات غير الصحيحة.
- إلزام أسباب الرفض والإلغاء.
- RBAC للأدوار الستة ذات الصلة.

أضيف `apps/api/test/orders-postgres.integration.test.ts` لاختبار PostgreSQL حقيقي عند تشغيله بـ `RUN_POSTGRES_INTEGRATION=true` أو عبر `pnpm --filter @referralshop/api test:postgres`. الاختبار ينفذ طلبين متزامنين فعليًا بنفس المفتاح ويتحقق من order واحد وitem واحد وaudit event واحد، ثم يختبر رفض payload مختلف بنفس المفتاح. الاختبار متخطى افتراضيًا في Sandbox لعدم توفر PostgreSQL.

نتائج التحقق:

- `pnpm build` — نجح.
- `pnpm typecheck` — نجح.
- `pnpm format:check` — نجح.
- `pnpm test` — نجح؛ 54 اختبار API ناجحًا إضافة إلى اختبارات بقية workspace.
- API smoke check: DI وOrderModule نجحا، `/api/health` و`/docs` نجحا، و`GET /api/orders` أعاد 401 بدون session كما هو مطلوب.

## 10. القيود المعروفة

- PostgreSQL غير متاح في Sandbox؛ لم يتم تطبيق migration أو اختبار unique constraints وforeign keys وtransactions وrow locks والتزامن فعليًا.
- customer profile الحالي في المرحلة السابقة يحتوي phone فقط؛ لذلك name/address snapshots nullable إلى أن تُبنى وحدة profile مستقلة، مع بقاء الحقول محفوظة في schema من الآن.
- لم تنفذ آلية خصم أو شحن فعلية؛ كلاهما صفر server-side.
- لم يتم تنفيذ commission eligibility أو commission calculation، وفقًا لنطاق المرحلة.

## 11. الملفات المهمة

```text
database/migrations/0003_orders.sql
database/schema/orders.ts
database/schema/index.ts
apps/api/src/orders/order.dto.ts
apps/api/src/orders/order.types.ts
apps/api/src/orders/order.repository.ts
apps/api/src/orders/order.service.ts
apps/api/src/orders/order.controller.ts
apps/api/src/orders/order.module.ts
apps/api/test/orders.test.ts
```

## 12. ما لم ينفذ والتوقف

لم تنفذ Commission أو Wallet أو Ledger أو Withdrawals أو Payouts أو Payment gateway أو Referral commission أو inventory quantities أو Warehouses أو FIFO أو inventory movements أو Purchase inventory أو أي مرحلة لاحقة.

تم التوقف بعد المرحلة الخامسة بانتظار المراجعة والاعتماد، ولن تبدأ المرحلة السادسة تلقائيًا.
