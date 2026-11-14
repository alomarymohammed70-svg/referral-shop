# Stage 4 — Products, prices, images and availability

## Completed

- [x] إنشاء جدول `products` بالحقول المطلوبة، مع حالات availability `available/unavailable` وحالات المنتج `active/paused/archived`.
- [x] منع العميل من تحديد `created_by` أو `updated_by` أو أي صلاحية إدارية؛ يحددها الخادم من session actor.
- [x] إنشاء جدول `product_images` مع `storage_key` و`is_primary` و`sort_order` وforeign key للمنتج.
- [x] إضافة وحذف الصور وتعيين الصورة الرئيسية وإعادة ترتيب الصور.
- [x] ضمان عدم وجود أكثر من صورة رئيسية عبر partial unique index وtransactions.
- [x] إضافة storage abstraction مستقل عن مزود تخزين محدد.
- [x] إنشاء جدول `product_price_versions` مع amount numeric غير سالب، وcurrency `YER` فقط، و`valid_from/valid_to`.
- [x] جعل تاريخ الأسعار immutable وإنشاء version جديدة عند تغيير السعر وإغلاق السابق داخل transaction واحدة.
- [x] منع overlapping price versions عبر PostgreSQL Exclusion Constraint.
- [x] إضافة public API لعرض المنتجات المتاحة وتفاصيل المنتج والسعر الحالي والصور وحالة التوفر.
- [x] إضافة admin API لإدارة المنتجات والأسعار والصور.
- [x] حماية admin API بالأدوار `product_manager` و`system_manager` و`system_owner` فقط.
- [x] إضافة audit events للمنتجات والأسعار والصور والتوفر والحالات.
- [x] إضافة اختبارات حقيقية للمنتجات والأسعار والصور وDTO security boundaries وRBAC.
- [x] تشغيل `pnpm build` و`pnpm typecheck` و`pnpm format:check` و`pnpm test`.
- [x] تنفيذ API smoke check؛ DI و`/api/health` و`/docs` نجحت، بينما بيانات products تحتاج PostgreSQL غير المتاح في Sandbox.
- [x] كتابة `docs/stage-4-report.md`.

## Known limitations

- [ ] PostgreSQL/Docker غير متاحين في Sandbox؛ لم يتم تطبيق migration أو اختبار transaction/Exclusion Constraint على قاعدة حقيقية.
- [ ] لا يوجد object storage provider أو upload flow فعلي؛ يوجد abstraction ويتعامل API مع `storage_key`.

## Explicitly deferred

لا تشمل المرحلة الرابعة Orders أو Checkout أو Commissions أو Wallet أو Ledger أو Withdrawals أو Payments أو stock quantities أو Warehouses أو inventory batches أو inventory movements أو FIFO أو purchase inventory أو reserved stock أو order lifecycle أو لوحة الإدارة الكاملة.

بعد اعتماد المرحلة الرابعة فقط يمكن التخطيط للمرحلة الخامسة. لا يبدأ أي عمل لاحق تلقائيًا.
