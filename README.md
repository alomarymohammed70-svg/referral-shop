# Referral Shop

مستودع Monorepo لتطبيق متجر إلكتروني مع إحالات وعمولات ومحفظة داخلية. هذا المستودع في **المرحلة السادسة: Commission Engine & Referral Tree**. سجلات العمولات الحالية entitlement records مؤجلة فقط، وليست Wallet أو Ledger أو Payouts. تفاصيل التنفيذ في [`docs/stage-6-report.md`](docs/stage-6-report.md).

## Stack

التطبيقات مبنية على Next.js/React مع RTL، والـ API على NestJS/Fastify، وقاعدة البيانات المستهدفة PostgreSQL، مع Drizzle لتهيئة migrations، وWorker مستقل للمهام الخلفية. التفاصيل في [`docs/architecture.md`](docs/architecture.md).

## بنية المستودع

```text
apps/
  web/       تطبيق المستخدم RTL
  admin/     لوحة الإدارة RTL
  api/       Backend API وhealth endpoint
  worker/    حد المهام الخلفية
packages/
  config/    أدوات إعداد مشتركة
  contracts/ عقود TypeScript المشتركة
database/    إعداد PostgreSQL وDrizzle وmigrations
docs/        التوثيق
config/env/  قوالب البيئات
```

## التشغيل المحلي

1. ثبّت Node.js 22+ وpnpm 11+.
2. انسخ `.env.example` إلى `.env` وعدّل القيم محليًا فقط.
3. شغّل PostgreSQL محليًا عبر `docker compose up -d postgres` إذا كان Docker متاحًا.
4. نفّذ `pnpm install`.
5. شغّل فحص TypeScript عبر `pnpm typecheck`.
6. شغّل الخدمات عبر `pnpm dev`.

عناوين التطوير المتوقعة هي تطبيق المستخدم على `http://localhost:3000`، لوحة الإدارة على `http://localhost:3001`، والـ API على `http://localhost:4000`، مع health endpoint على `/api/health` وOpenAPI على `/docs`.

## قواعد مهمة

لا تضع كلمات مرور أو مفاتيح API أو بيانات إنتاج في Git. العمولات في هذه المرحلة server-calculated ومربوطة بطلبات `COMPLETED` فقط، مع hold لمدة 7 أيام، ولا يوجد public creation endpoint. Wallet وLedger والسحب وPayouts والمدفوعات خارج النطاق. Development OTP مخصص للتطوير فقط وممنوع في production.
