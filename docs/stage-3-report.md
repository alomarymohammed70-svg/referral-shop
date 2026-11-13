# تقرير المرحلة الثالثة — المصادقة والحسابات والصلاحيات

## 1. نطاق المرحلة

تم تنفيذ المرحلة الثالثة لتأسيس المصادقة والحسابات وRBAC وسجل التدقيق فقط. لم يتم بدء المنتجات أو الطلبات أو العمولات أو المحفظة أو الـ Ledger أو السحب أو المخزون أو لوحة الإدارة التشغيلية الكاملة.

## 2. مخطط المستخدمين والصلاحيات

أضيفت الجداول التالية في `database/migrations/0001_auth_foundation.sql`، مع تمثيلها في `database/schema/auth.ts`:

- `users`: الهاتف بصيغة E.164، حالة الحساب، hash كلمة المرور، حالة توثيق الهاتف، referral code، ومرجع الراعي.
- `roles` و`permissions`: تعريف الأدوار والصلاحيات دون استخدام `is_admin`.
- `user_roles` و`role_permissions`: ربط المستخدمين بالأدوار وربط الأدوار بالصلاحيات.
- `otp_challenges`: تحديات OTP ذات مدة ومحاولات وحالة استهلاك وإبطال.
- `sessions`: جلسات opaque مع hash للتوكن، انتهاء وإبطال وبيانات سياقية.
- `audit_logs`: أحداث أمنية مع actor وentity وmetadata وIP وrequest ID.

تزرع الـ migration الأدوار: `user`، `order_employee`، `finance_employee`، `product_manager`، `system_manager`، `system_owner`. ولا يتيح التسجيل العام اختيار دور أو status أو referral code خاص بالحساب؛ يتم إنشاء referral code من الخادم ويمنح التسجيل دور `user` فقط.

تفرض قاعدة البيانات صيغة الهاتف، صيغة referral code، uniqueness للهاتف والكود، منع self-referral، ومفتاحًا أجنبيًا يمنع sponsor غير موجود. تغيير sponsor أو role أو status ليس endpoint عامًا في هذه المرحلة.

## 3. Migration وتشغيل قاعدة البيانات

أضيف migration يدوي idempotent باسم `0001_auth_foundation.sql`، ويضيف `pgcrypto` وUUIDs والفهارس والقيود والبيانات الأولية للأدوار والصلاحيات. أضيف أيضًا migration runner فعلي يستخدم جدول `schema_migrations` ويطبق كل ملف مرة واحدة.

تم تصحيح `database/drizzle.config.ts` ليستخدم مسارات workspace الصحيحة عند تشغيل أوامر Drizzle من `apps/api`. PostgreSQL غير متاح في Sandbox، لذلك لم يتم تطبيق migration أو إجراء تسجيل فعلي على قاعدة بيانات حقيقية في هذه الجلسة.

## 4. OTP

التنفيذ في `apps/api/src/auth/otp.service.ts` و`otp.provider.ts` يحقق الآتي:

- OTP عشوائي من 6 أرقام.
- مدة الصلاحية الافتراضية 300 ثانية/5 دقائق.
- حد أقصى 5 محاولات للتحقق.
- منع إعادة الاستخدام بعد `consumedAt`.
- إبطال التحديات السابقة قبل إنشاء تحدٍ جديد.
- تخزين HMAC-SHA256 باستخدام `OTP_HASH_SECRET` فقط، دون حفظ OTP plaintext.
- حد 3 طلبات خلال 15 دقيقة.
- cooldown مدته 60 ثانية بين الإرسالات.
- استجابة قبول عامة تقلل enumeration قدر الإمكان.
- تسجيل طلب OTP والتحقق الناجح والفاشل في audit log.

`DevelopmentOtpProvider` مخصص للتطوير والاختبارات فقط. يمنع `validateEnv` تشغيله عندما يكون `NODE_ENV=production`؛ مزود SMS الحقيقي مطلوب قبل الإنتاج.

## 5. التسجيل

`POST /api/auth/register` يتحقق من الهاتف وOTP وكلمة المرور، يفحص duplicate phone، يتحقق من referral code الاختياري، يمنع self-referral، ينشئ referral code من الخادم، يخزن كلمة المرور بصيغة scrypt، ينشئ المستخدم، يمنحه `user` فقط، يستهلك OTP، ويسجل الحدث. يتم إنشاء session بعد اكتمال transaction بنجاح، لتجنب session يشير إلى مستخدم غير committed.

يستخدم `ValidationPipe` مع whitelist ورفض الخصائص غير المعروفة؛ و`RegisterDto` لا يحتوي حقول role/status/sponsor/user ID، ما يمنع mass assignment عبر واجهة التسجيل.

## 6. تسجيل الدخول

`POST /api/auth/login` يستخدم phone + password، يطبق تطبيع وصيغة E.164، يتحقق من status ومن hash كلمة المرور، ويعيد رسالة فشل عامة `Invalid credentials` دون كشف هل الهاتف غير موجود أو كلمة المرور خاطئة أو الحساب غير صالح. يسجل النجاح والفشل، ويحد محاولات الفشل إلى 10 لكل IP خلال 15 دقيقة في `AuthRateLimitService`، إضافة إلى Fastify global rate limit.

## 7. استراتيجية الجلسات

تم اختيار Secure HTTP-only opaque cookie بدل JWT قابل للقراءة في المتصفح:

- اسم cookie الافتراضي: `webdev_app_session`.
- التوكن عشوائي ولا يخزن plaintext في قاعدة البيانات.
- يخزن SHA-256 hash في `sessions`.
- TTL الافتراضي 30 يومًا.
- يدعم `Secure` و`SameSite` من البيئة؛ إعداد الإنتاج النموذجي يستخدم `Secure=true` و`SameSite=none`.
- `SessionGuard` يتحقق من وجود cookie، hash، عدم الانتهاء وعدم الإبطال، ثم يحمّل المستخدم وأدواره.
- logout يلغي session ويمسح cookie.

## 8. RBAC والحراس

أضيف `SessionGuard` للمصادقة و`RolesGuard` لفرض الأدوار عبر `@Roles(...)`. endpoint الفحص الأمني الحالي:

- `GET /api/admin/security/check`: محمي بدور `system_owner` فقط، وهو endpoint أمني للتحقق من RBAC وليس لوحة إدارة تشغيلية.

لا يعتمد التنفيذ على `is_admin=true`. تم اختبار قبول `system_owner` ورفض `user` ورفض الطلب غير المصادق عليه.

## 9. سجل التدقيق

تسجل طبقة audit الأحداث التالية ضمن حدود المرحلة:

- `auth.otp_requested`
- `auth.otp_verified`
- `auth.otp_failed`
- `auth.registration_succeeded`
- `auth.registration_failed`
- `auth.login_succeeded`
- `auth.login_failed`
- `auth.logout`

البنية جاهزة لأحداث status changes وrole assignment/revocation عند بناء endpoints الإدارة في مرحلة لاحقة. لا يسجل النظام كلمة المرور أو OTP plaintext أو session token plaintext أو secrets.

## 10. إجراءات الحماية

- `scrypt` مع salt عشوائي لكلمات المرور، بصيغة تخزين `scrypt$N$r$p$salt$hash`.
- تحقق بيئة صارم، مع secrets بطول أدنى 32 حرفًا.
- منع Development OTP في production.
- DTO validation ورفض الخصائص غير المعرفة.
- Helmet وCORS وFastify rate limiting الموروثة من المرحلة الثانية.
- rate limiting إضافي لتسجيل الدخول.
- opaque sessions مع hash وrevocation وexpiration.
- قيود SQL وunique indexes وforeign keys.
- عدم منح صلاحيات إدارية من التسجيل العام.

## 11. Endpoints الحالية

- `POST /api/auth/otp/request`
- `POST /api/auth/register`
- `POST /api/auth/login`
- `POST /api/auth/logout`
- `GET /api/auth/me`
- `GET /api/admin/security/check`
- `GET /api/health`
- `/docs` لـ Swagger/OpenAPI

## 12. الاختبارات والتحقق

تم تنفيذ الاختبارات النهائية التالية بنجاح:

- `pnpm build`: نجح لكل التطبيقات والحزم.
- `pnpm format:check`: نجح.
- `pnpm test`: نجح؛ 20 اختبارًا في API، إضافة إلى اختبارات web/admin/worker/config/contracts.
- `pnpm typecheck`: نجح لكل workspace.
- تشغيل API فعليًا في development: نجح DI startup، وتم تحميل `DatabaseModule` و`AuditModule` و`AuthModule` دون أخطاء.
- `GET /api/health`: استجاب بنجاح.
- `GET /docs`: استجاب HTTP 200 وعرض Swagger UI.

اختبارات API تغطي password hashing، E.164، OTP العشوائي والتخزين بالـ hash، الاستهلاك مرة واحدة، المحاولات الخاطئة، الانتهاء، exhaustion، cooldown وwindow، login rate limit، session cookie/hash، registration، duplicate phone، referral boundary، generic login failure، RolesGuard وSessionGuard. كما أن DTOs العامة لا تعرض role/status/sponsor mutation.

## 13. القيود المعروفة

- لا يوجد SMS provider إنتاجي موصول بعد؛ يجب إضافة مزود SMS وإعداد أسرار ومراقبة قبل الإنتاج.
- PostgreSQL وDocker غير متاحين في Sandbox؛ لم يمكن تطبيق migration أو تنفيذ registration/login عبر قاعدة بيانات فعلية هنا. إعداد الاتصال وmigration runner موجودان.
- login failure limiter الحالي process-local؛ عند تشغيل عدة replicas يجب نقله إلى Redis أو مخزن مشترك.
- endpoint الإدارة التشغيلية لتعيين/سحب الأدوار وتغيير status وقراءة audit log ليس جزءًا من هذه المرحلة.

## 14. المنجز وغير المنجز

### منجز

- schema وmigration للمستخدمين والمصادقة وRBAC والجلسات والتدقيق.
- OTP فعلي آمن للتطوير مع سياسات expiry/attempts/reuse/rate limiting.
- registration/login/logout/me والجلسات.
- SessionGuard وRolesGuard والأدوار المعتمدة.
- audit events الأساسية للمصادقة.
- اختبارات الوحدة وحدود الصلاحيات وmass-assignment عبر DTOs.
- build وformat وtypecheck وtest وruntime DI health/docs.

### غير منجز عمدًا

المنتجات، الطلبات، العمولات، المحفظة، Ledger، السحب، المخزون، والتشغيل الكامل للوحة الإدارة.

## 15. اقتراح المرحلة التالية

بعد اعتماد هذه المرحلة، تكون المرحلة الرابعة مخصصة لوحدة المنتجات والمخزون الأساسية فقط، أو حسب قرار المراجعة. يجب عدم بدء الطلبات والعمولات والمحفظة والسحب قبل اعتماد تصميم المنتجات والمخزون ودورة الطلب.

## 16. شجرة الملفات الرئيسية المضافة أو المعدلة

```text
apps/api/src/auth/
  auth.controller.ts
  auth.dto.ts
  auth.module.ts
  auth.repository.ts
  auth.service.ts
  auth-rate-limit.service.ts
  otp.provider.ts
  otp.service.ts
  password.service.ts
  phone.service.ts
  referral-code.service.ts
  roles.decorator.ts
  roles.guard.ts
  security.controller.ts
  session.guard.ts
  session.service.ts
apps/api/src/audit/
  audit.module.ts
  audit.service.ts
apps/api/src/database/
  migrate.ts
  database.service.ts
database/migrations/0001_auth_foundation.sql
database/schema/auth.ts
database/schema/index.ts
database/drizzle.config.ts
apps/api/test/auth.test.ts
apps/api/test/auth-flow.test.ts
apps/api/test/authz.test.ts
```

## 17. أمثلة الطلبات

### طلب OTP

```http
POST /api/auth/otp/request
Content-Type: application/json

{"phoneNumber":"+967771234567"}
```

### التسجيل

```http
POST /api/auth/register
Content-Type: application/json

{
  "phoneNumber": "+967771234567",
  "password": "Correct horse battery staple!",
  "otp": "123456",
  "referralCode": "REF123456"
}
```

ينشئ الخادم cookie للجلسة ولا يقبل `role` أو `status` أو `referredByUserId` أو `referralCode` مخصصًا للحساب الجديد.

### تسجيل الدخول

```http
POST /api/auth/login
Content-Type: application/json

{
  "phoneNumber": "+967771234567",
  "password": "Correct horse battery staple!"
}
```

### endpoint محمي بدور system_owner

```http
GET /api/admin/security/check
Cookie: webdev_app_session=<opaque-session-token>
```

بعد هذا التقرير تتوقف المرحلة الثالثة بانتظار اعتماد المستخدم، ولا تبدأ المرحلة الرابعة تلقائيًا.
