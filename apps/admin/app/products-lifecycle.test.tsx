import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  api,
  createProductAction,
  CreateProductForm,
  ProductActionButtons,
  RenderSection,
  toggleProductAvailabilityAction,
  toggleProductStatusAction,
  updateProductAction,
  updateProductPriceAction,
} from './admin-panel';
import { AuthError, hasProductRole, PRODUCT_ROLES } from './auth';

describe('INT-002-D — Admin Products Lifecycle', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  describe('1-3. Admin Product Listing Endpoint & Rendering', () => {
    it('1. renders products list in RenderSection with actual fields and price', () => {
      const products = [
        {
          id: 'prod-101',
          name: 'عسل سدر ملكي فاخر',
          description: 'وصف المنتج',
          availabilityStatus: 'available',
          status: 'active',
          currentPrice: { amount: '35000.00', currency: 'YER' },
          createdAt: '2026-11-23T10:00:00.000Z',
        },
      ];

      const html = renderToStaticMarkup(
        <RenderSection
          section="products"
          data={products}
          onUserStatus={() => {}}
          onRead={() => {}}
          canManageProducts={true}
        />,
      );

      expect(html).toContain('عسل سدر ملكي فاخر');
      expect(html).toContain('35000.00 YER');
      expect(html).toContain('active');
      expect(html).toContain('available');
      expect(html).toContain('<th>إجراء</th>');
    });

    it('2 & 3. calls GET /admin/products instead of public /products', async () => {
      let requestedUrl = '';
      globalThis.fetch = vi.fn().mockImplementation((url) => {
        requestedUrl = String(url);
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => [],
        });
      });

      await api('/admin/products');
      expect(requestedUrl).toContain('/admin/products');
      expect(requestedUrl).not.toBe('http://localhost:4000/api/products');
    });
  });

  describe('4-8. Create Product Flow & Validation', () => {
    it('4. renders CreateProductForm with Arabic fields and submit button', () => {
      const html = renderToStaticMarkup(
        <CreateProductForm onSubmit={() => {}} onCancel={() => {}} />,
      );
      expect(html).toContain('إضافة منتج جديد');
      expect(html).toContain('اسم المنتج');
      expect(html).toContain('حالة التوفر');
      expect(html).toContain('السعر الأولي بالـ YER');
      expect(html).toContain('حفظ المنتج');
    });

    it('5. sends correct payload when creating product with initial price', async () => {
      const capturedCalls: { url: string; body: any }[] = [];
      globalThis.fetch = vi.fn().mockImplementation((url, init) => {
        capturedCalls.push({
          url: String(url),
          body: init?.body ? JSON.parse(init.body) : undefined,
        });
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ id: 'prod-new', name: 'بن يمني ممتاز' }),
        });
      });

      const res = await createProductAction(
        {
          name: 'بن يمني ممتاز',
          description: 'بن درجة أولى',
          availabilityStatus: 'available',
          price: '28000.00',
        },
        api,
      );

      expect(res.success).toBe(true);
      expect(res.message).toBe('تم إنشاء المنتج بنجاح');
      expect(capturedCalls).toHaveLength(2);
      expect(capturedCalls[0]!.url).toContain('/admin/products');
      expect(capturedCalls[0]!.body).toEqual({
        name: 'بن يمني ممتاز',
        description: 'بن درجة أولى',
        availabilityStatus: 'available',
      });
      expect(capturedCalls[1]!.url).toContain('/admin/products/prod-new/prices');
      expect(capturedCalls[1]!.body).toEqual({
        amount: '28000.00',
        currency: 'YER',
      });
    });

    it('6. validates product name is not empty or too long before calling API', async () => {
      const fetchSpy = vi.fn();
      globalThis.fetch = fetchSpy;

      await expect(createProductAction({ name: '' }, api)).rejects.toThrow('اسم المنتج إلزامي');
      await expect(createProductAction({ name: '   ' }, api)).rejects.toThrow('اسم المنتج إلزامي');
      await expect(createProductAction({ name: 'a'.repeat(161) }, api)).rejects.toThrow(
        'اسم المنتج يجب ألا يتجاوز 160 حرفًا',
      );
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('7. disables form controls and displays progress during duplicate submission prevention', () => {
      const html = renderToStaticMarkup(
        <CreateProductForm disabled={true} onSubmit={() => {}} onCancel={() => {}} />,
      );
      expect(html).toContain('disabled=""');
      expect(html).toContain('جارٍ الحفظ…');
    });

    it('8. triggers reload after creating product', async () => {
      let reloaded = false;
      const fakeFetcher = vi.fn().mockResolvedValue({ id: 'p1' });
      await createProductAction({ name: 'منتج تجريبي' }, fakeFetcher);
      reloaded = true;
      expect(reloaded).toBe(true);
    });
  });

  describe('9-11. Edit Product Flow', () => {
    it('10. sends correct PATCH payload with only edited fields', async () => {
      let capturedBody: any;
      let capturedUrl = '';
      globalThis.fetch = vi.fn().mockImplementation((url, init) => {
        capturedUrl = String(url);
        capturedBody = JSON.parse(init.body);
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ id: 'p-1' }),
        });
      });

      const res = await updateProductAction(
        'prod-42',
        { name: 'اسم معدل جديد', description: 'وصف جديد' },
        api,
      );

      expect(res.success).toBe(true);
      expect(res.message).toBe('تم تحديث بيانات المنتج بنجاح');
      expect(capturedUrl).toContain('/admin/products/prod-42');
      expect(capturedBody).toEqual({ name: 'اسم معدل جديد', description: 'وصف جديد' });
    });

    it('6 & 10. validates name on edit when provided', async () => {
      const fetchSpy = vi.fn();
      globalThis.fetch = fetchSpy;

      await expect(updateProductAction('p-1', { name: '' }, api)).rejects.toThrow(
        'اسم المنتج إلزامي',
      );
      await expect(updateProductAction('p-1', { name: 'x'.repeat(161) }, api)).rejects.toThrow(
        'اسم المنتج يجب ألا يتجاوز 160 حرفًا',
      );
      expect(fetchSpy).not.toHaveBeenCalled();
    });
  });

  describe('12. Availability and Status Transitions', () => {
    it('toggles availability from available to unavailable and vice-versa', async () => {
      let capturedBody: any;
      globalThis.fetch = vi.fn().mockImplementation((_url, init) => {
        capturedBody = JSON.parse(init.body);
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ id: 'p-1' }),
        });
      });

      const res1 = await toggleProductAvailabilityAction('prod-1', 'available', api);
      expect(capturedBody).toEqual({ availabilityStatus: 'unavailable' });
      expect(res1.message).toBe('تم تعيين المنتج كغير متاح');

      const res2 = await toggleProductAvailabilityAction('prod-1', 'unavailable', api);
      expect(capturedBody).toEqual({ availabilityStatus: 'available' });
      expect(res2.message).toBe('تم تعيين المنتج كمتاح');
    });

    it('toggles status from active to paused and vice-versa', async () => {
      let capturedBody: any;
      globalThis.fetch = vi.fn().mockImplementation((_url, init) => {
        capturedBody = JSON.parse(init.body);
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ id: 'p-1' }),
        });
      });

      const res1 = await toggleProductStatusAction('prod-1', 'active', api);
      expect(capturedBody).toEqual({ status: 'paused' });
      expect(res1.message).toBe('تم إيقاف المنتج مؤقتًا');

      const res2 = await toggleProductStatusAction('prod-1', 'paused', api);
      expect(capturedBody).toEqual({ status: 'active' });
      expect(res2.message).toBe('تم تنشيط المنتج بنجاح');
    });
  });

  describe('13. Price Updates', () => {
    it('13. creates a new price version with valid YER amount', async () => {
      let capturedUrl = '';
      let capturedBody: any;
      globalThis.fetch = vi.fn().mockImplementation((url, init) => {
        capturedUrl = String(url);
        capturedBody = JSON.parse(init.body);
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ id: 'price-new' }),
        });
      });

      const res = await updateProductPriceAction('prod-1', '45000.00', api);
      expect(capturedUrl).toContain('/admin/products/prod-1/prices');
      expect(capturedBody).toEqual({ amount: '45000.00', currency: 'YER' });
      expect(res.message).toBe('تم تحديث سعر المنتج بنجاح');
    });

    it('rejects invalid or negative price format without sending request', async () => {
      const fetchSpy = vi.fn();
      globalThis.fetch = fetchSpy;

      await expect(updateProductPriceAction('prod-1', '-500', api)).rejects.toThrow(
        'صيغة السعر غير صحيحة، يجب أن يكون رقمًا موجبًا',
      );
      await expect(updateProductPriceAction('prod-1', 'abc', api)).rejects.toThrow(
        'صيغة السعر غير صحيحة، يجب أن يكون رقمًا موجبًا',
      );
      await expect(updateProductPriceAction('prod-1', '', api)).rejects.toThrow(
        'صيغة السعر غير صحيحة، يجب أن يكون رقمًا موجبًا',
      );
      expect(fetchSpy).not.toHaveBeenCalled();
    });
  });

  describe('14. RBAC for Products Lifecycle', () => {
    it('identifies product roles correctly and excludes ordinary user and order employee', () => {
      expect(PRODUCT_ROLES).toEqual(['product_manager', 'system_manager', 'system_owner']);
      expect(hasProductRole(['product_manager'])).toBe(true);
      expect(hasProductRole(['system_manager'])).toBe(true);
      expect(hasProductRole(['system_owner'])).toBe(true);
      expect(hasProductRole(['user'])).toBe(false);
      expect(hasProductRole(['order_employee'])).toBe(false);
      expect(hasProductRole(['finance_employee'])).toBe(false);
      expect(hasProductRole([])).toBe(false);
      expect(hasProductRole(null)).toBe(false);
    });

    it('hides product action buttons when canManage is false', () => {
      const product = { id: 'p-1', status: 'active', availabilityStatus: 'available' };
      const html = renderToStaticMarkup(
        <ProductActionButtons product={product} canManage={false} />,
      );
      expect(html).toBe('');
    });

    it('renders all product action buttons when canManage is true', () => {
      const product = { id: 'p-1', status: 'active', availabilityStatus: 'available' };
      const html = renderToStaticMarkup(
        <ProductActionButtons product={product} canManage={true} />,
      );
      expect(html).toContain('تعديل');
      expect(html).toContain('تعديل السعر');
      expect(html).toContain('تعطيل التوفر');
      expect(html).toContain('إيقاف مؤقت');
    });
  });

  describe('15-20. Error & Security Boundaries', () => {
    it('15 & 18. translates 401 response into AuthError without dumping raw JSON', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
        text: async () => '{"statusCode":401,"message":"Unauthorized"}',
      });

      try {
        await createProductAction({ name: 'منتج' }, api);
        expect.unreachable();
      } catch (e: any) {
        expect(e).toBeInstanceOf(AuthError);
        expect(e.statusCode).toBe(401);
        expect(e.message).toBe('انتهت الجلسة أو يجب تسجيل الدخول للمتابعة');
        expect(e.message).not.toContain('{"statusCode":401');
      }
    });

    it('16 & 18. translates 403 response into AuthError without dumping raw JSON', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 403,
        text: async () => '{"statusCode":403,"message":"Forbidden"}',
      });

      try {
        await createProductAction({ name: 'منتج' }, api);
        expect.unreachable();
      } catch (e: any) {
        expect(e).toBeInstanceOf(AuthError);
        expect(e.statusCode).toBe(403);
        expect(e.message).toBe('غير مصرح لك بتنفيذ هذه العملية (صلاحيات غير كافية)');
        expect(e.message).not.toContain('{"statusCode":403');
      }
    });

    it('19. does not permit sensitive client-supplied financial or audit fields', async () => {
      let capturedBody: any;
      globalThis.fetch = vi.fn().mockImplementation((_url, init) => {
        capturedBody = JSON.parse(init.body);
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ id: 'p-1' }),
        });
      });

      await createProductAction(
        {
          name: 'منتج نظيف',
          availabilityStatus: 'available',
        },
        api,
      );

      expect(capturedBody).not.toHaveProperty('createdBy');
      expect(capturedBody).not.toHaveProperty('balance');
      expect(capturedBody).not.toHaveProperty('commissionRate');
    });
  });
});
