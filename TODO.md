# Stage 6 — Commission engine and referral tree

## Scope

- [x] استخدام `users.referred_by_user_id` كسلسلة الراعي immutable، مع traversal فعلي لثلاثة مستويات فقط.
- [x] تعريف مركزي server-side للنسب: Level 1 = 20%، Level 2 = 10%، Level 3 = 5%.
- [x] إنشاء commission records مستقلة مرتبطة بطلب `COMPLETED` فقط.
- [x] حساب `eligible_base_amount = subtotal - discount_amount` مع استبعاد shipping، باستخدام YER وdecimal/BigInt دون floating point.
- [x] إنشاء commission لكل sponsor موجود فقط؛ لا مستفيدين وهميين ولا إعادة توزيع للمستويات المفقودة، ولا عمولة للمشتري نفسه.
- [x] حفظ snapshots التاريخية للـ beneficiary/source/level/rate/base/amount/currency.
- [x] فرض unique constraint على `(order_id, beneficiary_user_id, level)`.
- [x] جعل توزيع العمولات idempotent عبر `INSERT ... ON CONFLICT DO NOTHING` داخل transaction all-or-nothing.
- [x] إنشاء `HELD` عند completion و`eligible_at = completed_at + 7 days`، مع `releaseEligibleCommissions()` لـ HELD → ELIGIBLE باستخدام server/database time.
- [x] دعم `REVERSED` في النموذج دون endpoint reversal عام أو حذف السجلات.
- [x] ربط completion بتوزيع العمولات دون إنشاء Wallet أو Ledger أو Withdrawals أو Payouts.
- [x] إضافة audit events `commission.created`, `commission.held`, `commission.eligible` دون تسجيل secrets.
- [x] اختبارات الحساب، المستويات المفقودة، completion gate، hold، shipping exclusion، duplicate/idempotency، referral snapshots، RBAC/security boundaries.
- [x] إضافة PostgreSQL integration test جاهز للتزامن وunique constraint؛ skipped فعليًا لغياب PostgreSQL/DATABASE_URL.
- [x] تشغيل `pnpm build`, `pnpm typecheck`, `pnpm format:check`, `pnpm test`؛ اختبارات PostgreSQL skipped كما هو موثق.
- [x] كتابة `docs/stage-6-report.md` ثم التوقف قبل المرحلة السابعة.

## Explicitly deferred

لا تنفذ Wallet أو Ledger أو Withdrawals أو Payouts أو Payment gateway أو automated payout أو Returns workflow الكامل أو Admin financial dashboard.
