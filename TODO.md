# Phase 7 — Wallet & Ledger

## Scope

- [x] إنشاء immutable financial ledger يكون مصدر الحقيقة، مع `ledger_entries` يحوي user, type, direction, amount, currency, reference, description وtimestamps.
- [x] حصر v1 في `YER` و`COMMISSION` فقط، مع مبالغ موجبة ودقيقة دون floating point، وقيود PostgreSQL للأنواع والاتجاهات والعلاقات.
- [x] ربط كل ledger credit بـ commission محددة، ومنع تكرار `(reference_type, reference_id, entry_type)` بقاعدة بيانات unique constraint.
- [x] إنشاء wallet/account projection لرصيد `available_balance` وتحديثه ذريًا مع ledger credit، مع بقاء ledger هو source of truth.
- [x] عند `HELD → ELIGIBLE` تنفيذ commission transition وledger CREDIT وتحديث wallet و`ledger.created` audit داخل transaction واحدة.
- [x] عدم إدخال commissions بحالة `HELD` إلى الرصيد المتاح.
- [x] توفير read-only service وendpoint للمستخدم لقراءة commissions الخاصة به فقط مع order, level, rate, amount, status, dates وledger date.
- [x] توفير read-only wallet balance وfinancial transactions للمستخدم الحالي فقط، مع منع IDOR وعدم قبول user_id من العميل.
- [x] منع أي public creation/edit/delete endpoint للـ ledger أو wallet أو commission.
- [x] إضافة reconciliation service/test يثبت `wallet balance == ledger-derived balance` ويكشف mismatch دون تصحيح صامت.
- [x] إضافة `ledger.created` و`wallet.reconciled` audit events دون secrets.
- [x] اختبارات held no credit، eligible credit، duplicate processing، concurrent processing، rollback عند ledger failure، rollback عند audit failure، reconciliation، security/IDOR وfinancial precision.
- [x] إضافة PostgreSQL integration tests حقيقية للقيود، transactions، row locks، concurrent eligibility، duplicate prevention وrollback؛ تكون SKIPPED بوضوح عند غياب PostgreSQL/DATABASE_URL.
- [x] تشغيل `pnpm format`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm build`.
- [x] كتابة تقرير Phase 7 ثم التوقف قبل Phase 8.

## Explicitly deferred

لا تنفذ Withdrawals أو Payouts أو fees أو limits أو bank transfer أو remittance أو e-wallet withdrawal أو admin withdrawal approval أو manual transfer confirmation أو reversal workflow أو scheduler/worker فعلي.
