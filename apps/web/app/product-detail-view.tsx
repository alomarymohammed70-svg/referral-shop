'use client';

import React, { useEffect, useState } from 'react';
import { useCart } from './cart';
import {
  ProductDetails,
  formatProductPrice,
  resolveImageUrl,
  getProduct,
  ProductError,
} from './products';


export interface ProductDetailPageProps {
  params?: Promise<{ id: string }> | { id: string } | undefined;
  productId?: string | undefined;
  initialProduct?: ProductDetails | null | undefined;
  initialLoading?: boolean | undefined;
  initialError?: string | null | undefined;
  initialNotFound?: boolean | undefined;
}

export function ProductDetailView({
  params,
  productId: directProductId,
  initialProduct = null,
  initialLoading,
  initialError = null,
  initialNotFound = false,
}: ProductDetailPageProps) {
  const [resolvedId, setResolvedId] = useState<string | null>(directProductId ?? null);
  const [product, setProduct] = useState<ProductDetails | null>(initialProduct);
  const [loading, setLoading] = useState<boolean>(
    initialLoading ?? (initialProduct === null && !initialNotFound && initialError === null),
  );
  const [notFound, setNotFound] = useState<boolean>(initialNotFound);
  const [error, setError] = useState<string | null>(initialError);
  const [selectedImageIndex, setSelectedImageIndex] = useState<number>(0);
  const [quantity, setQuantity] = useState<number>(1);
  const [added, setAdded] = useState<boolean>(false);
  const cart = useCart();


  // Resolve ID from params if not passed directly
  useEffect(() => {
    if (directProductId) {
      setResolvedId(directProductId);
      return;
    }
    if (params) {
      if (typeof (params as Promise<{ id: string }>).then === 'function') {
        void (params as Promise<{ id: string }>).then((p) => {
          if (p?.id) setResolvedId(p.id);
        });
      } else {
        const syncParams = params as { id: string };
        if (syncParams?.id) setResolvedId(syncParams.id);
      }
    }
  }, [params, directProductId]);

  const loadProduct = React.useCallback(async (id: string) => {
    setLoading(true);
    setError(null);
    setNotFound(false);
    try {
      const data = await getProduct(id);
      setProduct(data);
      setSelectedImageIndex(0);
    } catch (err: unknown) {
      if (err instanceof ProductError && err.statusCode === 404) {
        setNotFound(true);
      } else {
        const msg =
          err instanceof Error && err.message
            ? err.message
            : 'تعذر تحميل تفاصيل المنتج حاليًا. حاول مرة أخرى.';
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialProduct !== null || initialNotFound || initialError !== null) {
      return;
    }
    if (resolvedId) {
      void loadProduct(resolvedId);
    }
  }, [resolvedId, initialProduct, initialNotFound, initialError, loadProduct]);

  if (loading) {
    return (
      <main className="product-details-shell shell" dir="rtl">
        <div className="state-card text-center" role="status">
          <div className="spinner" />
          <p>جارٍ تحميل تفاصيل المنتج…</p>
        </div>
      </main>
    );
  }

  if (notFound) {
    return (
      <main className="product-details-shell shell" dir="rtl">
        <div className="card text-center not-found-card" role="alert">
          <div className="empty-icon" style={{ fontSize: '3rem', marginBottom: 12 }}>
            🔍
          </div>
          <h2>المنتج غير موجود أو لم يعد متاحًا.</h2>
          <p style={{ color: '#4b5563', margin: '12px 0 24px' }}>
            تأكد من صحة الرابط أو تصفح الكتالوج لاختيار منتج آخر متاح.
          </p>
          <a href="/" className="btn btn-primary">
            العودة إلى الكتالوج
          </a>
        </div>
      </main>
    );
  }

  if (error) {
    return (
      <main className="product-details-shell shell" dir="rtl">
        <div className="card text-center" role="alert">
          <div className="alert-error" style={{ marginBottom: 16 }}>
            {error}
          </div>
          <p style={{ color: '#4b5563', marginBottom: 20 }}>
            تعذر تحميل تفاصيل المنتج حاليًا. حاول مرة أخرى.
          </p>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center' }}>
            {resolvedId && (
              <button
                type="button"
                onClick={() => void loadProduct(resolvedId)}
                className="btn btn-secondary"
              >
                إعادة المحاولة
              </button>
            )}
            <a href="/" className="btn btn-link">
              العودة إلى الكتالوج
            </a>
          </div>
        </div>
      </main>
    );
  }

  if (!product) {
    return null;
  }

  const sortedImages = [...product.images].sort((a, b) => {
    if (a.isPrimary && !b.isPrimary) return -1;
    if (!a.isPrimary && b.isPrimary) return 1;
    return a.sortOrder - b.sortOrder;
  });

  const activeImage = sortedImages[selectedImageIndex] ?? sortedImages[0];
  const activeImageUrl = resolveImageUrl(activeImage?.storageKey);
  const isAvailable = product.availabilityStatus === 'available';
  const priceDisplay = formatProductPrice(product.currentPrice);

  return (
    <div className="product-details-page" dir="rtl">
      <header className="details-nav-header">
        <a href="/" className="back-link">
          → العودة إلى كتالوج المنتجات
        </a>
      </header>

      <main className="product-details-container card">
        <div className="product-details-grid">
          {/* Gallery Section */}
          <section className="product-gallery">
            <div className="gallery-main-view">
              {activeImageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={activeImageUrl}
                  alt={product.name}
                  className="gallery-main-img"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                    const fallback = e.currentTarget.nextElementSibling as HTMLElement | null;
                    if (fallback) fallback.style.display = 'flex';
                  }}
                />
              ) : null}
              <div
                className="gallery-fallback"
                style={{ display: activeImageUrl ? 'none' : 'flex' }}
                aria-label="صورة المنتج غير متوفرة"
              >
                <span className="fallback-icon">🛍️</span>
              </div>
            </div>

            {sortedImages.length > 1 && (
              <div className="gallery-thumbnails">
                {sortedImages.map((img, index) => {
                  const thumbUrl = resolveImageUrl(img.storageKey);
                  return (
                    <button
                      key={img.id}
                      type="button"
                      className={`thumb-btn ${selectedImageIndex === index ? 'active' : ''}`}
                      onClick={() => setSelectedImageIndex(index)}
                      title={`صورة ${index + 1}`}
                    >
                      {thumbUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={thumbUrl} alt="" className="thumb-img" />
                      ) : (
                        <span className="thumb-fallback">🛍️</span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Info Section */}
          <section className="product-info-panel">
            <div className="info-header">
              <div className="badges-row">
                <span
                  className={`badge ${
                    isAvailable ? 'badge-available' : 'badge-unavailable'
                  }`}
                >
                  {isAvailable ? 'متاح للطلب' : 'غير متاح حاليًا'}
                </span>
                <span className="badge badge-status">
                  {product.status === 'active' ? 'نشط' : product.status}
                </span>
              </div>
              <h1 className="product-detail-title">{product.name}</h1>
            </div>

            <div className="price-box">
              <span className="price-box-label">السعر المعتمد:</span>
              <div className="price-box-value">
                <strong className="amount-text">{priceDisplay}</strong>
                <small className="currency-note">(الريال اليمني - YER)</small>
              </div>
            </div>

            <div className="description-section">
              <h3>وصف المنتج:</h3>
              <p className="description-text">
                {product.description || 'لا يوجد وصف تفصيلي متوفر لهذا المنتج.'}
              </p>
            </div>

            <div className="order-note-box">
              <span className="note-icon">ℹ️</span>
              <p>
                الأسعار معتمدة ومحدثة من النظام المركزي. إتمام الطلبات يتطلب تسجيل الدخول.
              </p>
            </div>

            <div className="details-actions" style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
              <div className="qty-picker" style={{ display: 'flex', alignItems: 'center', gap: 6, background: '#f1f5f9', borderRadius: 8, padding: '4px 8px' }}>
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  className="qty-btn"
                  title="تقليل الكمية"
                >
                  -
                </button>
                <span style={{ fontWeight: 700, minWidth: 24, textAlign: 'center' }}>{quantity}</span>
                <button
                  type="button"
                  onClick={() => setQuantity((q) => q + 1)}
                  className="qty-btn"
                  title="زيادة الكمية"
                >
                  +
                </button>
              </div>

              <button
                type="button"
                className="btn btn-primary"
                disabled={!isAvailable}
                onClick={() => {
                  cart.addItem(product, quantity);
                  setAdded(true);
                  setTimeout(() => setAdded(false), 2000);
                }}
              >
                {added ? 'تمت الإضافة للسلة ✓' : 'إضافة إلى السلة'}
              </button>

              <a href="/cart" className="btn btn-secondary">
                عرض السلة
              </a>

              <a href="/" className="btn btn-link">
                العودة إلى الكتالوج
              </a>
            </div>

          </section>
        </div>
      </main>
    </div>
  );
}
