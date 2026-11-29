import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  ProductActionButtons,
  ProductImagesPanel,
  archiveProductAction,
  deleteProductImageAction,
  setPrimaryProductImageAction,
  uploadProductImageAction,
} from './admin-panel';

describe('AdminPanel P1-6 Product Images & Archive UI', () => {
  it('renders ProductImagesPanel with image preview, primary badge, and mutation controls', () => {
    const product = {
      id: 'prod-1',
      name: 'هاتف ذكي',
      status: 'active',
      images: [
        {
          id: 'img-1',
          storageKey: 'products/prod-1/a.jpg',
          url: 'https://cdn.example.com/products/prod-1/a.jpg',
          isPrimary: true,
        },
        {
          id: 'img-2',
          storageKey: 'products/prod-1/b.png',
          url: 'https://cdn.example.com/products/prod-1/b.png',
          isPrimary: false,
        },
      ],
    };

    const html = renderToStaticMarkup(
      <ProductImagesPanel
        product={product}
        canManage={true}
        onClose={vi.fn()}
        onUpload={vi.fn()}
        onSetPrimary={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    expect(html).toContain('صور المنتج: هاتف ذكي');
    expect(html).toContain('https://cdn.example.com/products/prod-1/a.jpg');
    expect(html).toContain('الصورة الأساسية');
    expect(html).toContain('تعيين كأساسية');
    expect(html).toContain('حذف');
    expect(html).toContain('رفع صورة');
  });

  it('disables mutation controls in ProductActionButtons and ProductImagesPanel when archived', () => {
    const archivedProduct = {
      id: 'prod-arch',
      name: 'منتج مؤرشف',
      status: 'archived',
      availabilityStatus: 'unavailable',
      images: [
        {
          id: 'img-1',
          storageKey: 'products/prod-arch/a.jpg',
          isPrimary: true,
        },
      ],
    };

    const buttonsHtml = renderToStaticMarkup(
      <ProductActionButtons product={archivedProduct} canManage={true} />,
    );
    expect(buttonsHtml).toContain('مؤرشف');
    expect(buttonsHtml).not.toContain('>أرشفة<');

    const panelHtml = renderToStaticMarkup(
      <ProductImagesPanel
        product={archivedProduct}
        canManage={true}
        onClose={vi.fn()}
        onUpload={vi.fn()}
        onSetPrimary={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    expect(panelHtml).toContain('هذا المنتج مؤرشف ولا يمكن رفع أو تعديل أو حذف صوره');
    expect(panelHtml).not.toContain('رفع صورة');
    expect(panelHtml).not.toContain('>حذف<');
  });

  it('uploads FormData without Content-Type: application/json and calls image/archive endpoints', async () => {
    const fetchMock = vi.fn(async () => {
      return new Response(
        JSON.stringify({ id: 'img-new', storageKey: 'products/p1/x.png', isPrimary: true }),
        { status: 201, headers: { 'content-type': 'application/json' } },
      );
    });
    const file = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'pic.png', {
      type: 'image/png',
    });

    const uploadRes = await uploadProductImageAction(
      'prod-1',
      file,
      true,
      fetchMock as unknown as typeof fetch,
    );
    expect(uploadRes.success).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain('/admin/products/prod-1/images/upload');
    expect(init.method).toBe('POST');
    expect(init.credentials).toBe('include');
    expect(init.body).toBeInstanceOf(FormData);
    expect((init as { headers?: unknown }).headers).toBeUndefined();

    const fetcher = vi.fn(async () => ({ id: 'prod-1', status: 'archived' }));
    await setPrimaryProductImageAction('prod-1', 'img-1', fetcher);
    expect(fetcher).toHaveBeenCalledWith('/admin/products/prod-1/images/img-1/primary', {
      method: 'POST',
    });

    await deleteProductImageAction('prod-1', 'img-1', fetcher);
    expect(fetcher).toHaveBeenCalledWith('/admin/products/prod-1/images/img-1', {
      method: 'DELETE',
    });

    await archiveProductAction('prod-1', fetcher);
    expect(fetcher).toHaveBeenCalledWith('/admin/products/prod-1', {
      method: 'PATCH',
      body: JSON.stringify({ status: 'archived' }),
    });
  });
});
