'use client';

import { useEffect, useState } from 'react';

type Section =
  | 'dashboard'
  | 'users'
  | 'orders'
  | 'products'
  | 'commissions'
  | 'wallets'
  | 'withdrawals'
  | 'audit'
  | 'notifications';
const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api';

async function api(path: string, init?: RequestInit) {
  const response = await fetch(`${API}${path}`, {
    ...init,
    credentials: 'include',
    headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) },
  });
  if (!response.ok) throw new Error((await response.text()) || `HTTP ${response.status}`);
  return response.json();
}

export default function AdminPanel({ initialSection = 'dashboard' }: { initialSection?: Section }) {
  const [section, setSection] = useState<Section>(initialSection);
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const sections: { id: Section; label: string; path: string }[] = [
    { id: 'dashboard', label: 'نظرة عامة', path: '/dashboard' },
    { id: 'users', label: 'المستخدمون', path: '/users' },
    { id: 'products', label: 'المنتجات', path: '/products' },
    { id: 'orders', label: 'الطلبات', path: '/orders' },
    { id: 'commissions', label: 'العمولات', path: '/commissions' },
    { id: 'wallets', label: 'المحافظ والـ Ledger', path: '/wallets' },
    { id: 'withdrawals', label: 'السحوبات', path: '/withdrawals' },
    { id: 'audit', label: 'سجل التدقيق', path: '/audit' },
    { id: 'notifications', label: 'التنبيهات', path: '/notifications' },
  ];
  useEffect(() => {
    void load(section);
  }, [section]);
  async function load(target: Section, query = '') {
    setLoading(true);
    setError('');
    try {
      const path =
        target === 'dashboard'
          ? '/admin/dashboard'
          : target === 'products'
            ? '/products'
            : target === 'audit'
              ? '/admin/audit'
              : target === 'notifications'
                ? '/admin/notifications'
                : `/admin/${target}${target === 'users' && query ? `?search=${encodeURIComponent(query)}` : ''}`;
      setData(await api(path));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر تحميل البيانات');
    } finally {
      setLoading(false);
    }
  }
  async function updateUser(id: string, status: 'active' | 'suspended') {
    const reason = window.prompt(status === 'active' ? 'سبب التفعيل' : 'سبب التعطيل');
    if (!reason) return;
    try {
      await api(`/admin/users/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status, reason }),
      });
      await load('users', search);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر تنفيذ العملية');
    }
  }
  async function markRead(id: string) {
    await api(`/admin/notifications/${id}/read`, { method: 'POST' });
    await load('notifications');
  }
  return (
    <main className="admin-shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark">RS</span>
          <div>
            <strong>Referral Shop</strong>
            <small>مركز العمليات</small>
          </div>
        </div>
        <nav>
          {sections.map((item) => (
            <a
              key={item.id}
              href={item.path}
              className={section === item.id ? 'nav-item active' : 'nav-item'}
            >
              {item.label}
            </a>
          ))}
        </nav>
        <div className="security-note">
          الوصول محمي بالجلسة وRBAC
          <br />
          <small>لا توجد تعديلات مباشرة على Ledger</small>
        </div>
      </aside>
      <section className="workspace">
        <header className="topbar">
          <div>
            <span className="kicker">لوحة تحكم الإدارة</span>
            <h1>{sections.find((x) => x.id === section)?.label}</h1>
          </div>
          <span className="status-pill">● اتصال API</span>
        </header>
        <div className="content">
          {error && <div className="alert error">{error}</div>}
          {section === 'users' && (
            <div className="toolbar">
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="بحث بالهاتف أو referral code"
              />
              <button onClick={() => void load('users', search)}>بحث</button>
            </div>
          )}
          {loading ? (
            <div className="state">جارٍ تحميل البيانات…</div>
          ) : (
            <RenderSection
              section={section}
              data={data}
              onUserStatus={updateUser}
              onRead={markRead}
            />
          )}
        </div>
      </section>
    </main>
  );
}

function RenderSection({
  section,
  data,
  onUserStatus,
  onRead,
}: {
  section: Section;
  data: any;
  onUserStatus: (id: string, status: 'active' | 'suspended') => void;
  onRead: (id: string) => void;
}) {
  if (!data) return <div className="state">لا توجد بيانات بعد.</div>;
  const pagedRows: any[] = Array.isArray(data) ? data : (data.items ?? []);
  if (section === 'dashboard') {
    const m = data.metrics ?? {};
    return (
      <>
        <div className="metric-grid">
          {[
            ['المستخدمون', m.users],
            ['المنتجات النشطة', m.products],
            ['طلبات معلقة', m.pending],
            ['طلبات مكتملة', m.completed],
            ['سحوبات قيد المعالجة', m.withdrawals],
            ['مبالغ السحب', `${m.withdrawal_amount ?? '0'} YER`],
            ['إجمالي العمولات', `${m.commissions ?? '0'} YER`],
          ].map(([label, value]) => (
            <div className="metric" key={String(label)}>
              <span>{label}</span>
              <strong>{String(value ?? 0)}</strong>
            </div>
          ))}
        </div>
        <Panel title="آخر العمليات">
          <Table rows={data.recent ?? []} columns={['action', 'entity_type', 'created_at']} />
        </Panel>
      </>
    );
  }
  if (section === 'notifications')
    return (
      <Panel title="التنبيهات">
        <Table
          rows={pagedRows}
          columns={['type', 'title', 'is_read', 'created_at']}
          action={(row: any) =>
            !row.is_read && (
              <button className="link" onClick={() => onRead(row.id)}>
                تحديد كمقروء
              </button>
            )
          }
        />
      </Panel>
    );
  if (section === 'users')
    return (
      <Panel title="دليل المستخدمين">
        <Table
          rows={pagedRows}
          columns={[
            'phone_number_e164',
            'status',
            'referral_code',
            'sponsor_referral_code',
            'referral_count',
            'created_at',
          ]}
          action={(row: any) => (
            <button
              className="link"
              onClick={() => onUserStatus(row.id, row.status === 'active' ? 'suspended' : 'active')}
            >
              {row.status === 'active' ? 'تعطيل' : 'تفعيل'}
            </button>
          )}
        />
      </Panel>
    );
  if (section === 'wallets')
    return (
      <Panel title="الأرصدة المسقطة من Ledger">
        <Table
          rows={pagedRows}
          columns={['phone_number_e164', 'available_balance', 'currency', 'updated_at']}
        />
      </Panel>
    );
  if (section === 'audit')
    return (
      <Panel title="سجل التدقيق غير القابل للتعديل">
        <Table
          rows={pagedRows}
          columns={['phone_number_e164', 'action', 'entity_type', 'created_at']}
        />
      </Panel>
    );
  const rows = pagedRows;
  const columns =
    section === 'products'
      ? ['name', 'status', 'availability_status', 'created_at']
      : section === 'orders'
        ? ['order_number', 'phone_number_e164', 'status', 'total_amount', 'created_at']
        : section === 'commissions'
          ? ['beneficiary_phone', 'source_phone', 'level', 'rate', 'amount', 'status']
          : ['withdrawal_number', 'phone_number_e164', 'amount', 'method', 'status', 'created_at'];
  return (
    <Panel title={sectionsLabel(section)}>
      <Table rows={rows} columns={columns} />
    </Panel>
  );
}
function sectionsLabel(section: Section) {
  return (
    (
      {
        products: 'كتالوج المنتجات',
        orders: 'قائمة الطلبات',
        commissions: 'مراجعة العمولات',
        withdrawals: 'طلبات السحب',
      } as Record<string, string>
    )[section] ?? section
  );
}
function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="panel">
      <div className="panel-head">
        <h2>{title}</h2>
        <span className="muted">بيانات حقيقية من API</span>
      </div>
      {children}
    </section>
  );
}
function Table({
  rows,
  columns,
  action,
}: {
  rows: any[];
  columns: string[];
  action?: (row: any) => React.ReactNode;
}) {
  if (!rows.length) return <div className="empty">لا توجد سجلات مطابقة.</div>;
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c}>{columnLabel(c)}</th>
            ))}
            {action && <th>إجراء</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={row.id ?? index}>
              {columns.map((c) => (
                <td key={c}>
                  {typeof row[c] === 'object' ? JSON.stringify(row[c]) : String(row[c] ?? '—')}
                </td>
              ))}
              {action && <td>{action(row)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
function columnLabel(value: string) {
  return (
    (
      {
        phone_number_e164: 'الهاتف',
        status: 'الحالة',
        referral_code: 'كود الإحالة',
        sponsor_referral_code: 'Sponsor',
        referral_count: 'الإحالات',
        created_at: 'التاريخ',
        action: 'الحدث',
        entity_type: 'الهدف',
        title: 'العنوان',
        is_read: 'مقروء',
        name: 'الاسم',
        availability_status: 'التوفر',
        order_number: 'رقم الطلب',
        total_amount: 'الإجمالي',
        beneficiary_phone: 'المستفيد',
        source_phone: 'المصدر',
        level: 'المستوى',
        rate: 'النسبة',
        amount: 'المبلغ',
        withdrawal_number: 'رقم السحب',
        method: 'الطريقة',
      } as Record<string, string>
    )[value] ?? value
  );
}
