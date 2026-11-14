# Stage 5 — Orders and order lifecycle

## Scope

- [ ] تنفيذ إنشاء الطلب للمستخدم المصادق عليه فقط عبر `POST /api/orders`، مع منع الطلب بدون عناصر.
- [ ] تنفيذ `orders` و`order_items` مع UUID primary key ورقم طلب unique منفصل.
- [ ] قراءة السعر الحالي من قاعدة البيانات فقط وحفظ `product_name_snapshot` و`unit_price_snapshot` و`quantity` و`line_total` داخل عناصر الطلب.
- [ ] حساب `subtotal` و`discount_amount=0` و`shipping_amount=0` و`total_amount` على الخادم باستخدام YER وnumeric/decimal دون floating point.
- [ ] حفظ customer name/phone/address snapshots وعدم إعادة كتابتها عند تغير بيانات المستخدم.
- [ ] رفض المنتج غير الموجود أو archived أو paused أو unavailable، ورفض quantity صفر/سالبة، مع عدم تأثير تغييرات المنتج اللاحقة على الطلب.
- [ ] تنفيذ state machine للحالات `PENDING`, `APPROVED`, `REJECTED`, `COMPLETED`, `CANCELLED` والانتقالات المسموحة فقط.
- [ ] تنفيذ admin order API للأدوار `order_employee`, `system_manager`, `system_owner` للموافقة والرفض والإكمال والإلغاء المسموح.
- [ ] تسجيل أسباب الرفض والإلغاء، والتواريخ والفاعل في سجل التدقيق.
- [ ] إضافة idempotency key unique لكل مستخدم وإنشاء الطلب داخل transaction؛ نفس المفتاح يعيد النتيجة الأصلية.
- [ ] حماية IDOR بحيث يرى المستخدم طلباته فقط، مع منع DELETE للطلبات.
- [ ] رفض price/line total/subtotal/total/discount/shipping/commission/balance من العميل عبر DTO validation وserver-owned calculations.
- [ ] إضافة audit events `order.created`, `order.approved`, `order.rejected`, `order.completed`, `order.cancelled`.
- [ ] إضافة اختبارات state machine وsnapshots وprice tampering وRBAC وIDOR وidempotency boundaries وvalidation.
- [x] إضافة `orders-postgres.integration.test.ts` واختبار PostgreSQL الجاهز للتشغيل عبر `test:postgres`؛ يبقى متخطى في Sandbox عند غياب PostgreSQL.
- [x] تصحيح migration runner ليطبق جميع ملفات SQL المرتبة مرة واحدة عبر `schema_migrations`.
- [ ] تشغيل `pnpm build`, `pnpm typecheck`, `pnpm format:check`, `pnpm test` وAPI smoke checks.
- [ ] كتابة `docs/stage-5-report.md` ثم التوقف قبل المرحلة السادسة.

## Explicitly deferred

لا تنفذ Commission أو Wallet أو Ledger أو Withdrawals أو Payouts أو Payment gateway أو Referral commission أو inventory quantities أو Warehouses أو FIFO أو Inventory movements أو Purchase inventory.
