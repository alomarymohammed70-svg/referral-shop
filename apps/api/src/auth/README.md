# Authentication foundation

المتطلبات التجارية المعتمدة هي رقم الهاتف وكلمة المرور مع OTP. تم تنفيذ دورة المصادقة الأساسية في المرحلة الثالثة.

التنفيذ الحالي يتضمن:

- تطبيع الرقم بصيغة E.164 ومنع التكرار عبر قاعدة البيانات.
- تحديات OTP hash-only بمدة 5 دقائق، خمس محاولات، وثلاث طلبات خلال 15 دقيقة مع cooldown قدره 60 ثانية.
- جلسات opaque مدتها الافتراضية 30 يومًا، مع token hash وrevocation في قاعدة البيانات.
- Cookie HTTP-only باسم `webdev_app_session`، وتصبح `Secure; SameSite=None` في بيئة Preview/الإنتاج.
- حماية المسارات عبر `SessionGuard` و`RolesGuard`.
- RBAC بالأدوار المعتمدة بدل `is_admin`.

في التطوير يستخدم `DevelopmentOtpProvider` عشوائيًا ويطبع الكود في سجل التطوير فقط. يمنع بدء التطبيق بهذا المزود في Production؛ يجب ضبط `OTP_PROVIDER=sms` وربط مزود SMS حقيقي عبر Secret Manager. لا تحفظ رموز OTP بصورتها الصريحة ولا تسجل كلمات المرور أو tokens أو الأسرار.
