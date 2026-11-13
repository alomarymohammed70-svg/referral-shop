# Stage 3 — Authentication, accounts and access control

## Completed

- [x] Schema وmigration لجداول users وroles وpermissions وuser_roles وrole_permissions.
- [x] OTP challenges مع hash HMAC، expiry خمس دقائق، خمس محاولات، منع إعادة الاستخدام، إبطال السابق، cooldown 60 ثانية، وحد 3 طلبات خلال 15 دقيقة.
- [x] Development OTP provider محصور بالتطوير ومنع تشغيله في production.
- [x] Registration باستخدام E.164 وpassword hash وOTP وreferral code اختياري، مع منع duplicate phone وself-referral ومنح user role فقط.
- [x] Login باستخدام phone + password مع status checks ورسالة فشل عامة وlogin failure rate limit.
- [x] Opaque HTTP-only session cookie مع hash في قاعدة البيانات وTTL وإبطال وانتهاء وlogout.
- [x] SessionGuard وRolesGuard والأدوار الستة المعتمدة دون is_admin.
- [x] Audit events الأساسية للمصادقة دون تسجيل الأسرار أو OTP/password plaintext.
- [x] اختبارات OTP وpassword وregistration وlogin وsessions وRBAC وحدود DTO/mass assignment.
- [x] Migration runner فعلي وجدول schema_migrations.
- [x] تحقق runtime من DI و`/api/health` و`/docs`.
- [x] `pnpm build` و`pnpm format:check` و`pnpm test` و`pnpm typecheck`.
- [x] تقرير المرحلة الثالثة في `docs/stage-3-report.md`.

## Known limitations

- [ ] لا يوجد SMS provider إنتاجي موصول بعد؛ Development OTP ممنوع في production.
- [ ] PostgreSQL/Docker غير متاحين في Sandbox؛ لم يتم تطبيق migration أو اختبار التسجيل بقاعدة فعلية.
- [ ] login limiter الحالي process-local ويحتاج Redis أو مخزنًا مشتركًا عند التوسع الأفقي.
- [ ] endpoints الإدارة التشغيلية لتغيير status وتعيين/سحب roles وقراءة audit لم تُنفذ بعد.

## Explicitly deferred

لا تشمل المرحلة الثالثة المنتجات، الطلبات، العمولات، المحفظة، Ledger، السحب، المخزون، أو لوحة الإدارة التشغيلية الكاملة.

يجب التوقف هنا وانتظار اعتماد المرحلة الثالثة قبل بدء المرحلة الرابعة.
