import React from 'react';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import AdminPanel, { buildAdminSectionPath } from './admin-panel';

const ownerUser = {
  id: 'owner-1',
  phoneNumberE164: '+967700000001',
  status: 'active',
  referralCode: 'OWNER1',
  roles: ['system_owner'],
};

describe('AdminPanel P1-4 pagination controls & path builder', () => {
  it('builds bounded limit/offset paths for all paginated admin sections', () => {
    expect(buildAdminSectionPath('dashboard', '', 20, 0)).toBe('/admin/dashboard');
    expect(buildAdminSectionPath('orders', '', 20, 0)).toBe('/admin/orders?limit=20&offset=0');
    expect(buildAdminSectionPath('products', '', 20, 40)).toBe(
      '/admin/products?limit=20&offset=40',
    );
    expect(buildAdminSectionPath('withdrawals', '', 50, 100)).toBe(
      '/admin/withdrawals?limit=50&offset=100',
    );
    expect(buildAdminSectionPath('commissions', '', 20, 0)).toBe(
      '/admin/commissions?limit=20&offset=0',
    );
    expect(buildAdminSectionPath('users', '70000', 20, 20)).toBe(
      '/admin/users?limit=20&offset=20&search=70000',
    );
  });

  it('clamps limit to [1, 100] and offset to >= 0 (never exceeds server max)', () => {
    expect(buildAdminSectionPath('orders', '', 500, -10)).toBe('/admin/orders?limit=100&offset=0');
    expect(buildAdminSectionPath('orders', '', 0, -1)).toBe('/admin/orders?limit=1&offset=0');
  });

  it('renders pagination controls for paginated sections and omits them on dashboard', () => {
    const ordersHtml = renderToStaticMarkup(
      <AdminPanel
        initialSection="orders"
        initialUser={ownerUser}
        initialAuthStatus="authenticated"
      />,
    );
    expect(ordersHtml).toContain('التنقل بين الصفحات');
    expect(ordersHtml).toContain('السابق');
    expect(ordersHtml).toContain('التالي');
    expect(ordersHtml).toContain('صفحة 1');
    expect(ordersHtml).toContain('تحديث');
    expect(ordersHtml).toContain('<option value="100">100</option>');
    expect(ordersHtml).not.toContain('<option value="200">');

    const dashboardHtml = renderToStaticMarkup(
      <AdminPanel
        initialSection="dashboard"
        initialUser={ownerUser}
        initialAuthStatus="authenticated"
      />,
    );
    expect(dashboardHtml).not.toContain('التنقل بين الصفحات');
  });
});
