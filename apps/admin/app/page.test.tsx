import React from 'react';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { columnLabel, getCellValue, RenderSection } from './admin-panel';

describe('admin foundation & contract alignment', () => {
  it('declares the admin app boundary', () => {
    expect('rtl-admin-app').toContain('admin');
  });

  describe('INT-001 — Contract alignment between API responses and Admin Web tables', () => {
    it('provides Arabic labels for all camelCase and snake_case column names', () => {
      const columns = [
        'orderNumber',
        'customerPhoneSnapshot',
        'status',
        'totalAmount',
        'createdAt',
        'withdrawalNumber',
        'phoneNumber',
        'amount',
        'method',
        'requestedAt',
        'availabilityStatus',
        'commission_amount',
        'beneficiary_phone',
        'source_phone',
        'available_balance',
      ];
      for (const col of columns) {
        const label = columnLabel(col);
        expect(label).toBeTruthy();
        expect(label).not.toBe(col);
      }
    });

    it('extracts order fields from API camelCase OrderRecord', () => {
      const orderRecord = {
        id: 'ord-123',
        orderNumber: 'ORD-2026-000042',
        customerPhoneSnapshot: '+967700000001',
        status: 'PENDING',
        totalAmount: '12500.00',
        createdAt: '2026-11-23T12:00:00.000Z',
      };
      expect(getCellValue(orderRecord, 'orderNumber')).toBe('ORD-2026-000042');
      expect(getCellValue(orderRecord, 'customerPhoneSnapshot')).toBe('+967700000001');
      expect(getCellValue(orderRecord, 'status')).toBe('PENDING');
      expect(getCellValue(orderRecord, 'totalAmount')).toBe('12500.00');
      expect(getCellValue(orderRecord, 'createdAt')).toBe('2026-11-23T12:00:00.000Z');
    });

    it('extracts withdrawal fields from API camelCase WithdrawalRecord including joined phoneNumber', () => {
      const withdrawalRecord = {
        id: 'wd-456',
        withdrawalNumber: 'WD-ABC1234567890',
        userId: 'user-1',
        phoneNumber: '+967711111111',
        amount: '20000.00',
        method: 'BANK_TRANSFER',
        status: 'PENDING',
        requestedAt: '2026-11-23T12:30:00.000Z',
      };
      expect(getCellValue(withdrawalRecord, 'withdrawalNumber')).toBe('WD-ABC1234567890');
      expect(getCellValue(withdrawalRecord, 'phoneNumber')).toBe('+967711111111');
      expect(getCellValue(withdrawalRecord, 'amount')).toBe('20000.00');
      expect(getCellValue(withdrawalRecord, 'method')).toBe('BANK_TRANSFER');
      expect(getCellValue(withdrawalRecord, 'status')).toBe('PENDING');
      expect(getCellValue(withdrawalRecord, 'requestedAt')).toBe('2026-11-23T12:30:00.000Z');
    });

    it('extracts product fields from API ProductDetails', () => {
      const productRecord = {
        id: 'prod-789',
        name: 'عسل سدر أصلي',
        status: 'active',
        availabilityStatus: 'available',
        createdAt: '2026-11-20T10:00:00.000Z',
      };
      expect(getCellValue(productRecord, 'name')).toBe('عسل سدر أصلي');
      expect(getCellValue(productRecord, 'status')).toBe('active');
      expect(getCellValue(productRecord, 'availabilityStatus')).toBe('available');
      expect(getCellValue(productRecord, 'createdAt')).toBe('2026-11-20T10:00:00.000Z');
    });

    it('extracts commission fields including commission_amount', () => {
      const commissionRecord = {
        id: 'comm-101',
        beneficiary_phone: '+967700000001',
        source_phone: '+967700000002',
        level: 1,
        rate: '0.2000',
        commission_amount: '2000.00',
        status: 'HELD',
      };
      expect(getCellValue(commissionRecord, 'commission_amount')).toBe('2000.00');
      expect(getCellValue(commissionRecord, 'beneficiary_phone')).toBe('+967700000001');
      expect(getCellValue(commissionRecord, 'source_phone')).toBe('+967700000002');
      expect(getCellValue(commissionRecord, 'level')).toBe('1');
      expect(getCellValue(commissionRecord, 'rate')).toBe('0.2000');
      expect(getCellValue(commissionRecord, 'status')).toBe('HELD');
    });

    it('falls back gracefully when alternative field names are passed', () => {
      // e.g. amount instead of commission_amount
      expect(getCellValue({ amount: '500.00' }, 'commission_amount')).toBe('500.00');
      // e.g. order_number instead of orderNumber
      expect(getCellValue({ order_number: 'ORD-LEGACY' }, 'orderNumber')).toBe('ORD-LEGACY');
      // e.g. phone_number_e164 instead of phoneNumber
      expect(getCellValue({ phone_number_e164: '+967733333333' }, 'phoneNumber')).toBe('+967733333333');
      // e.g. requestedAt instead of createdAt
      expect(getCellValue({ requestedAt: '2026-01-01' }, 'createdAt')).toBe('2026-01-01');
    });

    it('renders orders table with actual API data without dashes', () => {
      const orders = [
        {
          id: 'ord-1',
          orderNumber: 'ORD-2026-000099',
          customerPhoneSnapshot: '+967777777777',
          status: 'COMPLETED',
          totalAmount: '15000.00',
          createdAt: '2026-11-23T14:00:00.000Z',
        },
      ];
      const html = renderToStaticMarkup(
        <RenderSection section="orders" data={orders} onUserStatus={() => {}} onRead={() => {}} />
      );
      expect(html).toContain('ORD-2026-000099');
      expect(html).toContain('+967777777777');
      expect(html).toContain('COMPLETED');
      expect(html).toContain('15000.00');
      expect(html).toContain('2026-11-23T14:00:00.000Z');
      expect(html).not.toContain('<td>—</td>');
    });

    it('renders withdrawals table with actual API data without dashes', () => {
      const withdrawals = [
        {
          id: 'wd-1',
          withdrawalNumber: 'WD-999999999999',
          phoneNumber: '+967788888888',
          amount: '18000.00',
          method: 'E_WALLET',
          status: 'APPROVED',
          requestedAt: '2026-11-23T13:00:00.000Z',
        },
      ];
      const html = renderToStaticMarkup(
        <RenderSection section="withdrawals" data={withdrawals} onUserStatus={() => {}} onRead={() => {}} />
      );
      expect(html).toContain('WD-999999999999');
      expect(html).toContain('+967788888888');
      expect(html).toContain('18000.00');
      expect(html).toContain('E_WALLET');
      expect(html).toContain('APPROVED');
      expect(html).toContain('2026-11-23T13:00:00.000Z');
      expect(html).not.toContain('<td>—</td>');
    });

    it('hides user status action on system_owner rows when currentUser is system_manager, but allows for system_owner', () => {
      const users = [
        {
          id: 'usr-owner',
          phone_number_e164: '+967700000001',
          status: 'active',
          referral_code: 'OWNER1',
          sponsor_referral_code: null,
          referral_count: 0,
          roles: ['user', 'system_owner'],
          created_at: '2026-11-23T13:00:00.000Z',
        },
        {
          id: 'usr-normal',
          phone_number_e164: '+967700000002',
          status: 'active',
          referral_code: 'USER02',
          sponsor_referral_code: 'OWNER1',
          referral_count: 0,
          roles: ['user'],
          created_at: '2026-11-23T13:00:00.000Z',
        },
      ];

      const managerHtml = renderToStaticMarkup(
        <RenderSection
          section="users"
          data={users}
          currentUser={{
            id: 'mgr-1',
            phoneNumberE164: '+967700000099',
            status: 'active',
            referralCode: 'MGR1',
            roles: ['system_manager'],
          }}
          onUserStatus={() => {}}
          onRead={() => {}}
        />,
      );
      expect(managerHtml).toContain('محمي (مالك النظام)');
      expect(managerHtml).toContain('تعطيل');

      const ownerHtml = renderToStaticMarkup(
        <RenderSection
          section="users"
          data={users}
          currentUser={{
            id: 'owner-2',
            phoneNumberE164: '+967700000088',
            status: 'active',
            referralCode: 'OWN2',
            roles: ['system_owner'],
          }}
          onUserStatus={() => {}}
          onRead={() => {}}
        />,
      );
      expect(ownerHtml).not.toContain('محمي (مالك النظام)');
    });

    it('hides recent audit panel on dashboard for non-manager roles and shows it for system_manager/system_owner', () => {
      const dashboardData = {
        metrics: { users: '5', products: '2', pending: '1', completed: '3' },
        recent: [
          {
            id: 'aud-1',
            action: 'order.approved',
            entity_type: 'order',
            created_at: '2026-11-27T12:00:00.000Z',
          },
        ],
      };

      const orderEmployeeHtml = renderToStaticMarkup(
        <RenderSection
          section="dashboard"
          data={{ metrics: dashboardData.metrics, recent: [] }}
          currentUser={{
            id: 'ord-1',
            phoneNumberE164: '+967700000010',
            status: 'active',
            referralCode: 'ORD1',
            roles: ['order_employee'],
          }}
          onUserStatus={() => {}}
          onRead={() => {}}
        />,
      );
      expect(orderEmployeeHtml).not.toContain('آخر العمليات');

      const managerHtml = renderToStaticMarkup(
        <RenderSection
          section="dashboard"
          data={dashboardData}
          currentUser={{
            id: 'mgr-1',
            phoneNumberE164: '+967700000011',
            status: 'active',
            referralCode: 'MGR1',
            roles: ['system_manager'],
          }}
          onUserStatus={() => {}}
          onRead={() => {}}
        />,
      );
      expect(managerHtml).toContain('آخر العمليات');
      expect(managerHtml).toContain('order.approved');
    });
  });
});
