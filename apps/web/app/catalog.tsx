'use client';

import React, { useEffect, useState } from 'react';
import { useCart } from './cart';
import {
  ProductDetails,
  formatProductPrice,
  getPrimaryImage,
  resolveImageUrl,
  listProducts,
} from './products';

export interface ProductCatalogProps {
  initialProducts?: ProductDetails[] | undefined;
  initialLoading?: boolean | undefined;
  initialError?: string | null | undefined;
  onSelectProduct?: ((product: ProductDetails) => void) | undefined;
  onAddToCart?: ((product: ProductDetails) => void) | undefined;
}

export function ProductCard({
  product,
  onSelect,
  onAddToCart,
}: {
  product: ProductDetails;
  onSelect?: ((product: ProductDetails) => void) | undefined;
  onAddToCart?: ((product: ProductDetails) => void) | undefined;
}) {
  const cart = useCart();
  const [added, setAdded] = useState(false);
  const primaryImage = getPrimaryImage(product.images);
  const imageUrl = resolveImageUrl(primaryImage?.storageKey);
  const isAvailable = product.availabilityStatus === 'available';
  const priceDisplay = formatProductPrice(product.currentPrice);

  function handleAdd() {
    cart.addItem(product, 1);
    if (onAddToCart) {
      onAddToCart(product);
    }
    setAdded(true);
    setTimeout(() => setAdded(false), 2000);
  }

  return (
    <article
      className="product-card card"
      data-testid={`product-card-${product.id}`}
      dir="rtl"
    >
      <div className="product-image-container">
        {imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={imageUrl}
            alt={product.name}
            className="product-img"
            onError={(e) => {
              e.currentTarget.style.display = 'none';
              const fallback = e.currentTarget.nextElementSibling as HTMLElement | null;
              if (fallback) fallback.style.display = 'flex';
            }}
          />
        ) : null}
        <div
          className="product-image-fallback"
          style={{ display: imageUrl ? 'none' : 'flex' }}
          aria-label="صورة المنتج غير متوفرة"
        >
          <span className="fallback-icon">🛍️</span>
        </div>
        <span
          className={`product-availability-badge ${
            isAvailable ? 'badge-available' : 'badge-unavailable'
          }`}
        >
          {isAvailable ? 'متاح للطلب' : 'غير متاح حاليًا'}
        </span>
      </div>

      <div className="product-body">
        <h4 className="product-title">{product.name}</h4>
        {product.description && (
          <p className="product-description">{product.description}</p>
        )}

        <div className="product-pricing">
          <span className="price-label">السعر:</span>
          <strong className="price-val">{priceDisplay}</strong>
        </div>

        <div className="product-actions" style={{ display: 'flex', gap: 8, marginTop: 4 }}>
          <a
            href={`/products/${product.id}`}
            className="btn btn-secondary"
            style={{ flex: 1, textAlign: 'center' }}
            onClick={(e) => {
              if (onSelect) {
                e.preventDefault();
                onSelect(product);
              }
            }}
          >
            عرض التفاصيل
          </a>
          <button
            type="button"
            className="btn btn-primary"
            style={{ flex: 1 }}
            disabled={!isAvailable}
            onClick={handleAdd}
            data-testid={`add-to-cart-${product.id}`}
          >
            {added ? 'تمت الإضافة ✓' : 'إضافة للسلة'}
          </button>
        </div>
      </div>
    </article>
  );
}


export default function ProductCatalog({
  initialProducts,
  initialLoading,
  initialError = null,
  onSelectProduct,
}: ProductCatalogProps) {
  const [products, setProducts] = useState<ProductDetails[]>(initialProducts ?? []);
  const [loading, setLoading] = useState<boolean>(
    initialLoading ?? (initialProducts === undefined && initialError === null),
  );
  const [error, setError] = useState<string | null>(initialError);

  const fetchCatalog = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await listProducts();
      setProducts(data);
    } catch (err: unknown) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'تعذر تحميل المنتجات حاليًا. حاول مرة أخرى.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialProducts !== undefined || initialError !== null) {
      return;
    }
    void fetchCatalog();
  }, [initialProducts, initialError, fetchCatalog]);

  if (loading) {
    return (
      <div className="catalog-loading state-card text-center" role="status" dir="rtl">
        <div className="spinner" />
        <p>جارٍ تحميل المنتجات…</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="catalog-error card text-center" role="alert" dir="rtl">
        <div className="alert-error" style={{ marginBottom: 16 }}>
          {error}
        </div>
        <p style={{ color: '#4b5563', marginBottom: 16 }}>
          تعذر تحميل المنتجات حاليًا. حاول مرة أخرى.
        </p>
        <button
          type="button"
          onClick={() => void fetchCatalog()}
          className="btn btn-secondary"
        >
          إعادة المحاولة
        </button>
      </div>
    );
  }

  if (products.length === 0) {
    return (
      <div className="catalog-empty card text-center" dir="rtl">
        <div className="empty-icon" style={{ fontSize: '2.5rem', marginBottom: 12 }}>
          📦
        </div>
        <h4>لا توجد منتجات متاحة حاليًا.</h4>
        <p style={{ color: '#6b7280' }}>
          يرجى التحقق لاحقًا عند توفر دفعات منتجات جديدة.
        </p>
      </div>
    );
  }

  return (
    <div className="catalog-container" dir="rtl">
      <div className="products-grid">
        {products.map((p) => (
          <ProductCard
            key={p.id}
            product={p}
            onSelect={onSelectProduct}
          />
        ))}
      </div>
    </div>
  );
}
