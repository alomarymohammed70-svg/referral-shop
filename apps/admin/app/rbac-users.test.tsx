import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { RenderSection, UserDetailsPanel } from './admin-panel';
import { ALL_ROLES, hasRoleManageRole } from './auth';

const ownerUser = {
  id: 'owner-1',
  phoneNumberE164: '+967700000001',
  status: 'active',
  referralCode: 'OWNER1',
  roles: ['system_owner'],
};

const managerUser = {
  id: 'mgr-1',
  phoneNumberE164: '+967700000002',
  status: 'active',
  referralCode: 'MGR1',
  roles: ['system_manager'],
};

describe('AdminPanel P1-5 Staff Roles / RBAC UI', () => {
  it('grants role management capability only to system_owner', () => {
    expect(hasRoleManageRole(['system_owner'])).toBe(true);
    expect(hasRoleManageRole(['system_manager'])).toBe(false);
    expect(hasRoleManageRole(['order_employee'])).toBe(false);
    expect(hasRoleManageRole(['user'])).toBe(false);
    expect(ALL_ROLES).toEqual([
      'user',
      'order_employee',
      'finance_employee',
      'product_manager',
      'system_manager',
      'system_owner',
    ]);
  });

  it('renders roles column and role management panel for system_owner, read-only for system_manager', () => {
    const sampleUsers = {
      items: [
        {
          id: 'u-1',
          phone_number_e164: '+967700000099',
          status: 'active',
          roles: ['user', 'order_employee'],
          referral_code: 'REF99',
          sponsor_referral_code: null,
          referral_count: 0,
          created_at: '2026-11-29T10:00:00Z',
        },
      ],
    };

    const ownerHtml = renderToStaticMarkup(
      <RenderSection
        section="users"
        data={sampleUsers}
        currentUser={ownerUser}
        onUserStatus={vi.fn()}
        onRead={vi.fn()}
      />,
    );
    expect(ownerHtml).toContain('الأدوار');
    expect(ownerHtml).toContain('موظف طلبات');
    expect(ownerHtml).toContain('تفاصيل / الأدوار');

    const managerHtml = renderToStaticMarkup(
      <RenderSection
        section="users"
        data={sampleUsers}
        currentUser={managerUser}
        onUserStatus={vi.fn()}
        onRead={vi.fn()}
      />,
    );
    expect(managerHtml).toContain('تفاصيل');
    expect(managerHtml).not.toContain('تفاصيل / الأدوار');
  });

  it('shows add/remove role controls only when canManageRoles is true', () => {
    const profile = {
      user: {
        id: 'u-1',
        phone_number_e164: '+967700000099',
        status: 'active',
        referral_code: 'REF99',
        roles: ['user'],
      },
    };

    const ownerPanel = renderToStaticMarkup(
      <UserDetailsPanel
        profile={profile}
        canManageRoles={true}
        onClose={vi.fn()}
        onAssignRole={vi.fn()}
        onRemoveRole={vi.fn()}
      />,
    );
    expect(ownerPanel).toContain('إضافة دور');
    expect(ownerPanel).toContain('إزالة');
    expect(ownerPanel).toContain('موظف مالي');

    const managerPanel = renderToStaticMarkup(
      <UserDetailsPanel
        profile={profile}
        canManageRoles={false}
        onClose={vi.fn()}
        onAssignRole={vi.fn()}
        onRemoveRole={vi.fn()}
      />,
    );
    expect(managerPanel).not.toContain('إضافة دور');
    expect(managerPanel).toContain('system_owner');
  });
});
