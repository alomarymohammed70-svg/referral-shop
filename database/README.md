# PostgreSQL and migrations

تستخدم بيئة التطوير PostgreSQL عبر `docker-compose.yml`. يحتوي `drizzle.config.ts` على إعداد dialect والاتصال. أضيفت في المرحلة الثالثة migration المصادقة `0001_auth_foundation.sql` للمستخدمين والأدوار وOTP والجلسات وسجل التدقيق.

يشغل `pnpm db:migrate` migration المصادقة مرة واحدة ويسجلها في `schema_migrations`. يجب مراجعة SQL الناتج قبل أي migration لاحق. لا تستخدم أوامر حذف أو إعادة ضبط مدمرة على قاعدة بيانات مشتركة.
