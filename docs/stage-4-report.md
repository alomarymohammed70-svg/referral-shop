# تقرير المرحلة الرابعة — المنتجات والأسعار والصور والتوفر

## 1. النطاق والالتزام

تم تنفيذ المرحلة الرابعة فقط بعد اعتماد وإغلاق المرحلة الثالثة. تشمل المرحلة وحدة المنتجات، صور المنتجات، إصدارات الأسعار، حالة التوفر، صلاحيات إدارة المنتجات، وسجل التدقيق. لم يتم تنفيذ الطلبات أو Checkout أو العمولات أو المحفظة أو Ledger أو السحب أو المدفوعات أو كميات المخزون أو المستودعات أو دفعات المخزون أو FIFO أو دورة الطلب.

المنتج في v1 يملك حالة توفر `available` أو `unavailable` فقط، ولا يوجد مفهوم كميات مخزون.

## 2. Schema وmigration

أضيفت `database/migrations/0002_products_catalog.sql`، وتضم:

- `products`: `id`, `name`, `description`, `availability_status`, `status`, `created_by`, `updated_by`, `created_at`, `updated_at`.
- `product_images`: `id`, `product_id`, `storage_key`, `is_primary`, `sort_order`, `created_at`.
- `product_price_versions`: `id`, `product_id`, `amount`, `currency`, `valid_from`, `valid_to`, `created_by`, `created_at`.

تستخدم الجداول UUIDs وforeign keys إلى المستخدمين والمنتجات. تفرض SQL checks حالات التوفر والمنتج، اسمًا غير فارغ، ترتيب صور غير سالب، عملة `YER` فقط، مبلغًا غير سالب، ونطاق سعر صالح. أضيفت partial unique index تمنع أكثر من صورة رئيسية للمنتج.

أضيف `btree_gist` وExclusion Constraint على `tstzrange` لمنع تداخل إصدارات الأسعار للمنتج نفسه. السعر محفوظ كـ `numeric(12,2)` وليس floating point.

تم تصدير المخطط المقابل في `database/schema/products.ts`.

## 3. المنتجات

ينفذ `ProductRepository` و`ProductService` إنشاء وتعديل المنتجات. ينشئ الخادم `created_by` و`updated_by` من المستخدم المصادق عليه، ولا يأخذهما من body العميل. يمكن تعديل الاسم والوصف وحالة التوفر وحالة المنتج فقط.

حالات المنتج هي `active` و`paused` و`archived`. الحالات متاحة في SQL وDTO، مع events منفصلة عند pause أو archive. المنتجات العامة المعروضة هي فقط `active` و`available`.

## 4. الصور والتخزين

أضيف `ProductImageStorage` abstraction مع `ProductStorageService` كطبقة تحقق مستقلة عن مزود التخزين. يخزن API `storage_key` فقط، ما يسمح لاحقًا بربطه بـ object storage دون تغيير نموذج المنتج.

يدعم API:

- إضافة صورة.
- حذف صورة.
- تعيين الصورة الرئيسية.
- إعادة تعيين الصورة الرئيسية بشكل ذري داخل transaction.
- إعادة ترتيب جميع الصور مع التحقق من أن القائمة تحتوي صور المنتج نفسها مرة واحدة بالضبط.

يضمن partial unique index وعمليات transaction عدم وجود أكثر من صورة رئيسية.

## 5. الأسعار

السعر الحالي ليس مصدرًا من العميل؛ يقرأه الخادم من `product_price_versions`. DTO السعر يقبل amount كسلسلة عشرية غير سالبة بدقة منزلتين كحد أقصى، ويقبل `YER` فقط.

عند إنشاء سعر جديد:

1. يتم قفل المنتج داخل transaction.
2. يتم قفل الإصدار الحالي المفتوح.
3. يغلق الإصدار السابق عند `now()`.
4. ينشئ إصدارًا جديدًا عند الوقت نفسه.
5. يحفظ المبلغ والعملة وتاريخ الصلاحية كسجلات immutable تاريخيًا.

تمنع قاعدة البيانات overlapping ranges عبر Exclusion Constraint، وتعيد استعلامات public السعر الساري حاليًا فقط. تصميم `valid_from` و`valid_to` جاهز لاستخدام price snapshot داخل الطلبات في مرحلة مستقبلية دون إعادة تصميم الأسعار.

## 6. API

### Public

- `GET /api/products`: عرض المنتجات `active` و`available` مع السعر الحالي والصور وحالة التوفر.
- `GET /api/products/:id`: تفاصيل منتج عام مع السعر الحالي والصور.

### Admin

جميع المسارات التالية محمية بـ `SessionGuard` و`RolesGuard`، ومسموح بها للأدوار `product_manager` و`system_manager` و`system_owner` فقط:

- `POST /api/admin/products`
- `PATCH /api/admin/products/:id`
- `POST /api/admin/products/:id/prices`
- `POST /api/admin/products/:id/images`
- `DELETE /api/admin/products/:id/images/:imageId`
- `POST /api/admin/products/:id/images/:imageId/primary`
- `PATCH /api/admin/products/:id/images/reorder`

لا توجد لوحة إدارة كاملة في هذه المرحلة؛ تم تنفيذ API والطبقة الخلفية فقط كما طلبت.

## 7. RBAC وsecurity boundaries

يستخدم التنفيذ الأدوار الموجودة في المرحلة الثالثة دون `is_admin`. الاختبارات تتحقق من رفض `user` و`order_employee` و`finance_employee`، وقبول `product_manager` و`system_manager` و`system_owner`.

DTOs المنتجات لا تتضمن `createdBy` أو `updatedBy` أو role إداري. وتستخدم `ValidationPipe` العام مع whitelist ورفض القيم غير المعروفة. لا يمكن للعميل إرسال price أو commission أو balance كمصدر حقيقة؛ السعر الإداري لا ينشأ إلا عبر endpoint الخادم وبعملة YER.

## 8. Audit Log

أضيفت أحداث التدقيق التالية بحسب العملية:

- `product.created`
- `product.updated`
- `product.availability_changed`
- `product.paused`
- `product.archived`
- `product.price_created`
- `product.price_closed`
- `product.image_added`
- `product.image_removed`
- `product.primary_image_changed`
- `product.images_reordered`

لا تسجل metadata أسرارًا أو كلمات مرور أو OTP أو session tokens. يسجل audit actor وentity وrequest context عبر الخدمة الموجودة في المرحلة الثالثة.

## 9. الاختبارات والنتائج

أضيف `apps/api/test/products.test.ts`، ويغطي:

- إنشاء المنتج وربط actor server-side والتدقيق.
- تعديل المنتج وتغيير availability وpause وarchive events.
- إنشاء price version وإغلاق السابق وتسجيل الأحداث.
- إضافة الصورة وتغيير primary والحذف وإعادة الترتيب.
- رفض المبلغ السالب والدقة العشرية غير المسموحة والعملة غير YER.
- رفض `createdBy` و`updatedBy` و`role` غير المسموحة في DTO.
- RBAC للأدوار الثلاثة الممنوعة والثلاثة المسموحة.

النتائج النهائية:

- `pnpm build` — نجح.
- `pnpm typecheck` — نجح.
- `pnpm format:check` — نجح.
- `pnpm test` — نجح؛ 33 اختبار API ناجحًا، إضافة إلى اختبارات التطبيقات والحزم.
- API smoke check — نجح إقلاع NestJS وDI، ونجح `/api/health` و`/docs`.
- سجل الإقلاع أكد تسجيل public/admin product routes.

## 10. القيود المعروفة

- PostgreSQL غير متاح في Sandbox؛ لذلك لم يتم تطبيق `0002_products_catalog.sql` أو اختبار transactions وExclusion Constraint على PostgreSQL فعليًا في هذه الجلسة.
- طلب `GET /api/products` في smoke check وصل إلى route لكن أعاد خطأ قاعدة البيانات المتوقع بسبب عدم وجود PostgreSQL؛ لم يتم اعتباره نجاحًا وظيفيًا للبيانات.
- `ProductStorageService` abstraction موجود، لكن لا يوجد مزود object storage أو upload flow فعلي في هذه المرحلة؛ API يتعامل مع `storage_key` الموجود.
- السعر الحالي العام يحتاج قاعدة بيانات عاملة لعرض بيانات فعلية.

## 11. الملفات المهمة

```text
database/migrations/0002_products_catalog.sql
database/schema/products.ts
database/schema/index.ts
apps/api/src/products/product.dto.ts
apps/api/src/products/product.types.ts
apps/api/src/products/product-storage.ts
apps/api/src/products/product.repository.ts
apps/api/src/products/product.service.ts
apps/api/src/products/product.controller.ts
apps/api/src/products/product.module.ts
apps/api/test/products.test.ts
```

## 12. ما لم ينفذ

لم تنفذ الطلبات أو Checkout أو العمولات أو المحفظة أو Ledger أو السحب أو المدفوعات أو المخزون أو المستودعات أو inventory batches أو inventory movements أو FIFO أو purchase inventory أو reserved stock أو دورة الطلب أو لوحة الإدارة الكاملة.

تم إيقاف العمل بعد المرحلة الرابعة بانتظار المراجعة والاعتماد، ولن تبدأ المرحلة الخامسة تلقائيًا.
