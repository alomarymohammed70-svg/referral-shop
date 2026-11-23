import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ProductCatalog, { ProductCard } from './catalog';
import { ProductDetailView } from './product-detail-view';
import {
  CurrentPrice,
  formatProductPrice,
  getPrimaryImage,
  getProduct,
  listProducts,
  ProductDetails,
  ProductError,
  resolveImageUrl,
  validateProduct,
  validateProductList,
} from './products';

const samplePrice: CurrentPrice = {
  id: 'price-1',
  productId: 'prod-001',
  amount: '12500',
  currency: 'YER',
  validFrom: '2026-01-01T00:00:00Z',
  validTo: null,
};

const sampleProduct: ProductDetails = {
  id: 'prod-001',
  name: 'عسل سدر دوعني ملكي فاخر',
  description: 'عسل يمني طبيعي 100% مستخرج من مناحل حضرموت المعتمدة.',
  availabilityStatus: 'available',
  status: 'active',
  images: [
    {
      id: 'img-1',
      productId: 'prod-001',
      storageKey: 'https://cdn.example.com/products/honey-primary.jpg',
      isPrimary: true,
      sortOrder: 0,
      createdAt: '2026-01-01T00:00:00Z',
    },
    {
      id: 'img-2',
      productId: 'prod-001',
      storageKey: 'https://cdn.example.com/products/honey-side.jpg',
      isPrimary: false,
      sortOrder: 1,
      createdAt: '2026-01-01T00:00:00Z',
    },
  ],
  currentPrice: samplePrice,
};

const sampleProduct2: ProductDetails = {
  id: 'prod-002',
  name: 'بن خولاني حرازي درجة أولى',
  description: 'حبوب بن يمني أصيل محمص بأعلى معايير الجودة.',
  availabilityStatus: 'available',
  status: 'active',
  images: [],
  currentPrice: {
    id: 'price-2',
    productId: 'prod-002',
    amount: '8000',
    currency: 'YER',
    validFrom: '2026-01-01T00:00:00Z',
    validTo: null,
  },
};

describe('INT-003-B — Product Catalog & Details', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  // =========================================================================
  // 1. API Client Tests (1 - 6)
  // =========================================================================
  describe('API Client Contract', () => {
    it('1. listProducts() calls GET /products on backend endpoint', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => [sampleProduct],
      } as Response);

      const products = await listProducts('http://localhost:4000/api');

      expect(globalThis.fetch).toHaveBeenCalledTimes(1);
      const [url, init] = (globalThis.fetch as any).mock.calls[0];
      expect(url).toBe('http://localhost:4000/api/products');
      expect(init.method).toBe('GET');
      expect(products).toHaveLength(1);
      expect(products[0]?.id).toBe('prod-001');
    });

    it('2. getProduct(id) calls GET /products/:id with encoded id', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => sampleProduct,
      } as Response);

      const product = await getProduct('prod-001', 'http://localhost:4000/api');

      expect(globalThis.fetch).toHaveBeenCalledTimes(1);
      const [url, init] = (globalThis.fetch as any).mock.calls[0];
      expect(url).toBe('http://localhost:4000/api/products/prod-001');
      expect(init.method).toBe('GET');
      expect(product.name).toBe('عسل سدر دوعني ملكي فاخر');
    });

    it('3. verifies credentials: "include" is always sent without client-stored tokens', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => [sampleProduct],
      } as Response);

      await listProducts('http://localhost:4000/api');

      const [, init] = (globalThis.fetch as any).mock.calls[0];
      expect(init.credentials).toBe('include');
    });

    it('4. handles HTTP errors gracefully and throws ProductError with Arabic message', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 500,
        json: async () => ({ message: 'Internal server error' }),
      } as Response);

      await expect(listProducts('http://localhost:4000/api')).rejects.toThrow(ProductError);
    });

    it('5. rejects invalid product responses missing required fields', () => {
      const corruptData = { id: 'prod-99', name: '' }; // missing availabilityStatus, status, images
      expect(() => validateProduct(corruptData)).toThrow('اسم المنتج name غير صالح');

      const invalidList = { notAnArray: true };
      expect(() => validateProductList(invalidList)).toThrow(ProductError);
    });

    it('6. strictly rejects unsupported currencies or non-decimal price amounts', () => {
      const corruptCurrency = {
        ...sampleProduct,
        currentPrice: { ...samplePrice, currency: 'USD' },
      };
      expect(() => validateProduct(corruptCurrency)).toThrow('عملة السعر currency غير مدعومة');

      const nonDecimalAmount = {
        ...sampleProduct,
        currentPrice: { ...samplePrice, amount: 'invalid-price' },
      };
      expect(() => validateProduct(nonDecimalAmount)).toThrow('قيمة السعر amount غير صالحة');
    });
  });

  // =========================================================================
  // 2. Catalog UI Tests (7 - 18)
  // =========================================================================
  describe('Product Catalog UI', () => {
    it('7. renders loading state with Arabic message and spinner', () => {
      const html = renderToStaticMarkup(<ProductCatalog initialLoading={true} />);

      expect(html).toContain('جارٍ تحميل المنتجات…');
      expect(html).toContain('spinner');
      expect(html).toContain('role="status"');
    });

    it('8. renders success state with products grid', () => {
      const html = renderToStaticMarkup(
        <ProductCatalog initialProducts={[sampleProduct, sampleProduct2]} initialLoading={false} />,
      );

      expect(html).toContain('products-grid');
      expect(html).toContain('عسل سدر دوعني ملكي فاخر');
      expect(html).toContain('بن خولاني حرازي درجة أولى');
    });

    it('9. displays product name inside product card heading', () => {
      const html = renderToStaticMarkup(<ProductCard product={sampleProduct} />);

      expect(html).toContain('<h4 class="product-title">عسل سدر دوعني ملكي فاخر</h4>');
    });

    it('10. displays formatted product price with thousands separator', () => {
      const html = renderToStaticMarkup(<ProductCard product={sampleProduct} />);

      expect(html).toContain('12,500 ر.ي');
    });

    it('11. displays currency symbol in Arabic (ر.ي) derived from verified YER', () => {
      const html = renderToStaticMarkup(<ProductCard product={sampleProduct} />);

      expect(html).toContain('ر.ي');
      expect(html).not.toContain('$');
      expect(html).not.toContain('SAR');
    });

    it('12. displays product image when a valid URL is provided', () => {
      const html = renderToStaticMarkup(<ProductCard product={sampleProduct} />);

      expect(html).toContain('src="https://cdn.example.com/products/honey-primary.jpg"');
      expect(html).toContain('alt="عسل سدر دوعني ملكي فاخر"');
    });

    it('13. displays visual fallback icon when image is missing or non-HTTP', () => {
      const html = renderToStaticMarkup(<ProductCard product={sampleProduct2} />);

      expect(html).toContain('product-image-fallback');
      expect(html).toContain('🛍️');
    });

    it('14. renders empty state when no products are available', () => {
      const html = renderToStaticMarkup(
        <ProductCatalog initialProducts={[]} initialLoading={false} />,
      );

      expect(html).toContain('لا توجد منتجات متاحة حاليًا.');
      expect(html).toContain('📦');
    });

    it('15. renders error state on failure without exposing raw stack trace or JSON', () => {
      const html = renderToStaticMarkup(
        <ProductCatalog initialError="تعذر تحميل المنتجات حاليًا. حاول مرة أخرى." initialLoading={false} />,
      );

      expect(html).toContain('تعذر تحميل المنتجات حاليًا. حاول مرة أخرى.');
      expect(html).toContain('إعادة المحاولة');
      expect(html).not.toContain('stack');
      expect(html).not.toContain('Trace:');
    });

    it('16. displays retry button when in error state', () => {
      const html = renderToStaticMarkup(
        <ProductCatalog initialError="خطأ في الشبكة" initialLoading={false} />,
      );

      expect(html).toContain('إعادة المحاولة');
      expect(html).toContain('button');
    });

    it('17. renders multiple product cards in grid', () => {
      const html = renderToStaticMarkup(
        <ProductCatalog initialProducts={[sampleProduct, sampleProduct2]} initialLoading={false} />,
      );

      expect(html).toContain('data-testid="product-card-prod-001"');
      expect(html).toContain('data-testid="product-card-prod-002"');
    });

    it('18. verifies all card data is dynamic and no hardcoded product items exist', () => {
      const dynamicProduct: ProductDetails = {
        id: 'prod-dyn-999',
        name: 'منتج مخصص رقم 999',
        description: 'وصف اختباري مخصص',
        availabilityStatus: 'available',
        status: 'active',
        images: [],
        currentPrice: {
          id: 'price-dyn',
          productId: 'prod-dyn-999',
          amount: '99000',
          currency: 'YER',
          validFrom: '2026-01-01T00:00:00Z',
          validTo: null,
        },
      };

      const html = renderToStaticMarkup(
        <ProductCatalog initialProducts={[dynamicProduct]} initialLoading={false} />,
      );

      expect(html).toContain('منتج مخصص رقم 999');
      expect(html).toContain('99,000 ر.ي');
      expect(html).toContain('وصف اختباري مخصص');
    });
  });

  // =========================================================================
  // 3. Product Details UI Tests (19 - 25)
  // =========================================================================
  describe('Product Details Page', () => {
    it('19. renders loading state for product details', () => {
      const html = renderToStaticMarkup(<ProductDetailView initialLoading={true} />);

      expect(html).toContain('جارٍ تحميل تفاصيل المنتج…');
      expect(html).toContain('spinner');
      expect(html).toContain('role="status"');
    });

    it('20. renders full product details on success', () => {
      const html = renderToStaticMarkup(
        <ProductDetailView initialProduct={sampleProduct} initialLoading={false} />,
      );

      expect(html).toContain('عسل سدر دوعني ملكي فاخر');
      expect(html).toContain('عسل يمني طبيعي 100% مستخرج من مناحل حضرموت المعتمدة.');
      expect(html).toContain('متاح للطلب');
      expect(html).toContain('نشط');
      expect(html).toContain('12,500 ر.ي');
    });

    it('21. renders image gallery with primary image and thumbnail list', () => {
      const html = renderToStaticMarkup(
        <ProductDetailView initialProduct={sampleProduct} initialLoading={false} />,
      );

      expect(html).toContain('gallery-main-view');
      expect(html).toContain('src="https://cdn.example.com/products/honey-primary.jpg"');
      expect(html).toContain('gallery-thumbnails');
      expect(html).toContain('thumb-btn');
    });

    it('22. displays verified price in YER with official disclaimer', () => {
      const html = renderToStaticMarkup(
        <ProductDetailView initialProduct={sampleProduct} initialLoading={false} />,
      );

      expect(html).toContain('السعر المعتمد:');
      expect(html).toContain('12,500 ر.ي');
      expect(html).toContain('(الريال اليمني - YER)');
      expect(html).toContain('الأسعار معتمدة ومحدثة من النظام المركزي.');
    });

    it('23. renders 404 Not Found state with clear Arabic message and link to catalog', () => {
      const html = renderToStaticMarkup(
        <ProductDetailView initialNotFound={true} initialLoading={false} />,
      );

      expect(html).toContain('المنتج غير موجود أو لم يعد متاحًا.');
      expect(html).toContain('href="/"');
      expect(html).toContain('العودة إلى الكتالوج');
    });

    it('24. renders API Error state with retry and catalog back links', () => {
      const html = renderToStaticMarkup(
        <ProductDetailView
          initialError="تعذر تحميل تفاصيل المنتج حاليًا. حاول مرة أخرى."
          productId="prod-001"
          initialLoading={false}
        />,
      );

      expect(html).toContain('تعذر تحميل تفاصيل المنتج حاليًا. حاول مرة أخرى.');
      expect(html).toContain('إعادة المحاولة');
      expect(html).toContain('العودة إلى الكتالوج');
    });

    it('25. provides secure navigation links between Catalog and Details via product.id', () => {
      const cardHtml = renderToStaticMarkup(<ProductCard product={sampleProduct} />);
      expect(cardHtml).toContain('href="/products/prod-001"');

      const detailsHtml = renderToStaticMarkup(
        <ProductDetailView initialProduct={sampleProduct} initialLoading={false} />,
      );
      expect(detailsHtml).toContain('href="/"');
      expect(detailsHtml).toContain('العودة إلى كتالوج المنتجات');
    });
  });

  // =========================================================================
  // 4. Security & Contract Boundaries (26 - 33)
  // =========================================================================
  describe('Security & Contract Boundaries', () => {
    it('26. does not access or store data in localStorage during catalog or details operations', async () => {
      const mockStorage = {
        getItem: vi.fn(),
        setItem: vi.fn(),
        removeItem: vi.fn(),
        clear: vi.fn(),
        key: vi.fn(),
        length: 0,
      };
      (globalThis as any).localStorage = mockStorage;

      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => [sampleProduct],
      } as Response);

      await listProducts('http://localhost:4000/api');

      expect(mockStorage.getItem).not.toHaveBeenCalled();
      expect(mockStorage.setItem).not.toHaveBeenCalled();
    });

    it('27. does not access or store data in sessionStorage', async () => {
      const mockStorage = {
        getItem: vi.fn(),
        setItem: vi.fn(),
        removeItem: vi.fn(),
        clear: vi.fn(),
        key: vi.fn(),
        length: 0,
      };
      (globalThis as any).sessionStorage = mockStorage;

      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => sampleProduct,
      } as Response);

      await getProduct('prod-001', 'http://localhost:4000/api');

      expect(mockStorage.getItem).not.toHaveBeenCalled();
      expect(mockStorage.setItem).not.toHaveBeenCalled();
    });

    it('28. does not send Authorization token header (relies purely on HTTP-only cookie)', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => [sampleProduct],
      } as Response);

      await listProducts('http://localhost:4000/api');

      const [, init] = (globalThis.fetch as any).mock.calls[0];
      expect(init.headers['authorization']).toBeUndefined();
      expect(init.headers['Authorization']).toBeUndefined();
    });

    it('29. does not invoke /api/admin/* endpoints from public product client', async () => {
      globalThis.fetch = vi.fn().mockImplementation(async (url: string) => {
        if (url.endsWith('/products')) {
          return {
            ok: true,
            json: async () => [sampleProduct],
          } as Response;
        }
        return {
          ok: true,
          json: async () => sampleProduct,
        } as Response;
      });

      await listProducts('http://localhost:4000/api');
      await getProduct('prod-001', 'http://localhost:4000/api');

      const calls = (globalThis.fetch as any).mock.calls;
      for (const [url] of calls) {
        expect(url).not.toContain('/admin');
      }
    });

    it('30. strictly issues GET requests without sending financial or mutation payloads', async () => {
      globalThis.fetch = vi.fn().mockImplementation(async (url: string) => {
        if (url.endsWith('/products')) {
          return {
            ok: true,
            json: async () => [sampleProduct],
          } as Response;
        }
        return {
          ok: true,
          json: async () => sampleProduct,
        } as Response;
      });

      await listProducts('http://localhost:4000/api');
      await getProduct('prod-001', 'http://localhost:4000/api');

      const calls = (globalThis.fetch as any).mock.calls;
      for (const [, init] of calls) {
        expect(init.method).toBe('GET');
        expect(init.body).toBeUndefined();
      }
    });


    it('31. preserves exact price amount and does not execute client-side calculation mutations', () => {
      expect(formatProductPrice({ ...samplePrice, amount: '12500' })).toBe('12,500 ر.ي');
      expect(formatProductPrice({ ...samplePrice, amount: '350.75' })).toBe('350.75 ر.ي');
      expect(formatProductPrice(null)).toBe('السعر غير متاح حالياً');
      expect(formatProductPrice(undefined)).toBe('السعر غير متاح حالياً');
    });

    it('32. handles products with null currentPrice safely without throwing or inventing fake price', () => {
      const productNoPrice: ProductDetails = {
        ...sampleProduct,
        currentPrice: null,
      };

      const html = renderToStaticMarkup(<ProductCard product={productNoPrice} />);

      expect(html).toContain('السعر غير متاح حالياً');
      expect(html).not.toContain('0 ر.ي');
    });

    it('33. image selection helper respects isPrimary priority then lowest sortOrder', () => {
      const imgLowSort = {
        id: 'i1',
        productId: 'p1',
        storageKey: 'key1',
        isPrimary: false,
        sortOrder: 2,
        createdAt: '',
      };
      const imgPrimary = {
        id: 'i2',
        productId: 'p1',
        storageKey: 'key2',
        isPrimary: true,
        sortOrder: 5,
        createdAt: '',
      };

      expect(getPrimaryImage([imgLowSort, imgPrimary])?.id).toBe('i2');
      expect(getPrimaryImage([imgLowSort])?.id).toBe('i1');
      expect(getPrimaryImage([])).toBeNull();
      expect(resolveImageUrl('opaque/key.jpg')).toBeNull();
      expect(resolveImageUrl('https://example.com/pic.jpg')).toBe('https://example.com/pic.jpg');
    });
  });
});
