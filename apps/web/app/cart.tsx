'use client';

import React, { createContext, useContext, useState, useEffect } from 'react';
import {
  CreateOrderItem,
  createOrder,
  generateIdempotencyKey,
  OrderRecord,
  OrderError,
  getOrderStatusLabel,
  getOrderStatusBadgeClass,
  formatOrderAmount,
} from './orders';

import { ProductDetails, formatProductPrice, getPrimaryImage, resolveImageUrl } from './products';

export interface CartItem {
  productId: string;
  name: string;
  priceAmount: string | null;
  currency: 'YER';
  quantity: number;
  imageUrl?: string | null | undefined;
}

export interface CartContextType {
  items: CartItem[];
  addItem: (product: ProductDetails, quantity?: number) => void;
  updateQuantity: (productId: string, quantity: number) => void;
  removeItem: (productId: string) => void;
  clearCart: () => void;
  totalItems: number;
}

const CartContext = createContext<CartContextType | null>(null);

export function CartProvider({
  children,
  initialItems = [],
}: {
  children: React.ReactNode;
  initialItems?: CartItem[] | undefined;
}) {
  const [items, setItems] = useState<CartItem[]>(initialItems);

  const addItem = React.useCallback((product: ProductDetails, quantity = 1) => {
    const qty = Math.max(1, Math.floor(quantity));
    setItems((prev) => {
      const existing = prev.find((i) => i.productId === product.id);
      if (existing) {
        return prev.map((i) =>
          i.productId === product.id ? { ...i, quantity: i.quantity + qty } : i,
        );
      }
      const primary = getPrimaryImage(product.images);
      const imageUrl = resolveImageUrl(primary?.storageKey);
      return [
        ...prev,
        {
          productId: product.id,
          name: product.name,
          priceAmount: product.currentPrice?.amount ?? null,
          currency: 'YER',
          quantity: qty,
          imageUrl,
        },
      ];
    });
  }, []);

  const updateQuantity = React.useCallback((productId: string, quantity: number) => {
    const qty = Math.floor(quantity);
    if (qty <= 0) {
      setItems((prev) => prev.filter((i) => i.productId !== productId));
    } else {
      setItems((prev) =>
        prev.map((i) => (i.productId === productId ? { ...i, quantity: qty } : i)),
      );
    }
  }, []);

  const removeItem = React.useCallback((productId: string) => {
    setItems((prev) => prev.filter((i) => i.productId !== productId));
  }, []);

  const clearCart = React.useCallback(() => {
    setItems([]);
  }, []);

  const totalItems = items.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <CartContext.Provider
      value={{
        items,
        addItem,
        updateQuantity,
        removeItem,
        clearCart,
        totalItems,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart(): CartContextType {
  const ctx = useContext(CartContext);
  if (!ctx) {
    // Graceful fallback for isolated component renders or unit tests
    return {
      items: [],
      addItem: () => {},
      updateQuantity: () => {},
      removeItem: () => {},
      clearCart: () => {},
      totalItems: 0,
    };
  }
  return ctx;
}

export interface CheckoutViewProps {
  initialItems?: CartItem[] | undefined;
  onOrderCreated?: ((order: OrderRecord) => void) | undefined;
}

export function CheckoutView({
  initialItems,
  onOrderCreated,
}: CheckoutViewProps) {
  const cart = useCart();
  const items = initialItems ?? cart.items;

  const [submitting, setSubmitting] = useState(false);
  const [createdOrder, setCreatedOrder] = useState<OrderRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [authRequired, setAuthRequired] = useState(false);

  const totalItemCount = items.reduce((acc, it) => acc + it.quantity, 0);

  // Approximate sum for preview only; backend is server-authoritative
  const estimatedSubtotal = items.reduce((acc, it) => {
    const val = it.priceAmount ? parseFloat(it.priceAmount) : 0;
    return acc + (isNaN(val) ? 0 : val * it.quantity);
  }, 0);

  async function handleConfirmOrder() {
    if (submitting || items.length === 0) return;

    setSubmitting(true);
    setError(null);
    setAuthRequired(false);

    const idempotencyKey = generateIdempotencyKey();
    const payloadItems: CreateOrderItem[] = items.map((it) => ({
      productId: it.productId,
      quantity: it.quantity,
    }));

    try {
      const order = await createOrder({ items: payloadItems }, idempotencyKey);
      setCreatedOrder(order);
      cart.clearCart();
      if (onOrderCreated) {
        onOrderCreated(order);
      }
    } catch (err: unknown) {
      if (err instanceof OrderError && err.statusCode === 401) {
        setAuthRequired(true);
        setError('يجب تسجيل الدخول أولاً لتتمكن من إنشاء وتأكيد الطلب.');
      } else if (err instanceof OrderError && err.statusCode === 403) {
        setError('ليس لديك صلاحية لتنفيذ هذا الطلب.');
      } else if (err instanceof OrderError && err.statusCode === 409) {
        setError('حدث تعارض أو تم إرسال هذا الطلب مسبقًا.');
      } else {
        const msg =
          err instanceof Error && err.message
            ? err.message
            : 'تعذر إنشاء الطلب حاليًا. حاول مرة أخرى.';
        setError(msg);
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (createdOrder) {
    return (
      <div className="order-success-box card text-center" dir="rtl">
        <div className="success-icon" style={{ fontSize: '3.5rem', marginBottom: 12 }}>
          ✅
        </div>
        <h2>تم إنشاء طلبك بنجاح!</h2>
        <p style={{ color: '#4b5563', fontSize: '1rem', marginBottom: 20 }}>
          تم استلام طلبك وتوثيقه في النظام المركزي.
        </p>

        <div className="order-summary-pill card" style={{ background: '#f8fafc', margin: '0 auto 24px', maxWidth: 440 }}>
          <div className="summary-row" style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0' }}>
            <span>رقم الطلب:</span>
            <strong dir="ltr">{createdOrder.orderNumber}</strong>
          </div>
          <div className="summary-row" style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0' }}>
            <span>الحالة:</span>
            <span className={`badge ${getOrderStatusBadgeClass(createdOrder.status)}`}>
              {getOrderStatusLabel(createdOrder.status)}
            </span>
          </div>
          <div className="summary-row" style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0' }}>
            <span>المبلغ الإجمالي المعتمد:</span>
            <strong style={{ color: '#0f766e', fontSize: '1.2rem' }}>
              {formatOrderAmount(createdOrder.totalAmount)}
            </strong>
          </div>

        </div>

        <div className="success-actions" style={{ display: 'flex', gap: 12, justifyContent: 'center' }}>
          <a href={`/orders/${createdOrder.id}`} className="btn btn-primary">
            عرض تفاصيل الطلب
          </a>
          <a href="/orders" className="btn btn-secondary">
            قائمة طلباتي
          </a>
          <a href="/" className="btn btn-link">
            متابعة التسوق
          </a>
        </div>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="cart-empty card text-center" dir="rtl">
        <div className="empty-icon" style={{ fontSize: '3rem', marginBottom: 12 }}>
          🛒
        </div>
        <h3>السلة فارغة حاليًا.</h3>
        <p style={{ color: '#6b7280', margin: '8px 0 24px' }}>
          لم تقم بإضافة أي منتجات إلى سلة المشتريات بعد.
        </p>
        <a href="/" className="btn btn-primary">
          تصفح كتالوج المنتجات
        </a>
      </div>
    );
  }

  return (
    <div className="checkout-view" dir="rtl">
      <div className="checkout-grid">
        {/* Items List */}
        <div className="cart-items-section card">
          <div className="section-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
            <h3 style={{ margin: 0 }}>محتويات السلة ({totalItemCount})</h3>
            <button
              type="button"
              onClick={() => cart.clearCart()}
              className="btn-clear-cart"
              style={{ background: 'transparent', border: 0, color: '#ef4444', cursor: 'pointer', fontSize: '0.88rem' }}
            >
              تفريغ السلة
            </button>
          </div>

          <div className="items-table">
            {items.map((item) => (
              <div key={item.productId} className="cart-item-row" data-testid={`cart-item-${item.productId}`}>
                <div className="item-details">
                  <h4 className="item-name">{item.name}</h4>
                  <span className="item-unit-price">
                    {item.priceAmount
                      ? formatOrderAmount(item.priceAmount)
                      : 'السعر غير متاح حاليًا'}
                  </span>
                </div>


                <div className="quantity-controls">
                  <button
                    type="button"
                    onClick={() => cart.updateQuantity(item.productId, item.quantity - 1)}
                    className="qty-btn"
                    title="تقليل الكمية"
                    aria-label="تقليل الكمية"
                  >
                    -
                  </button>
                  <span className="qty-value">{item.quantity}</span>
                  <button
                    type="button"
                    onClick={() => cart.updateQuantity(item.productId, item.quantity + 1)}
                    className="qty-btn"
                    title="زيادة الكمية"
                    aria-label="زيادة الكمية"
                  >
                    +
                  </button>
                </div>

                <div className="item-actions">
                  <button
                    type="button"
                    onClick={() => cart.removeItem(item.productId)}
                    className="btn-remove-item"
                    title="حذف المنتج من السلة"
                  >
                    حذف
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Order Review & Submit */}
        <div className="order-review-section card">
          <h3 style={{ marginTop: 0, marginBottom: 16 }}>ملخص ومراجعة الطلب</h3>

          <div className="review-summary">
            <div className="summary-line">
              <span>عدد العناصر:</span>
              <strong>{totalItemCount}</strong>
            </div>
            <div className="summary-line">
              <span>الإجمالي التقديري:</span>
              <strong className="estimated-price">
                {estimatedSubtotal > 0
                  ? formatOrderAmount(estimatedSubtotal)
                  : 'حسب النظام'}
              </strong>
            </div>

          </div>

          <div className="server-notice-box" style={{ margin: '18px 0', padding: 12, background: '#eff6ff', borderRadius: 8, fontSize: '0.85rem', color: '#1e40af' }}>
            ℹ️ ملاحظة: الأسعار والمبالغ الإجمالية المعتمدة يتم احتسابها وتأكيدها حصريًا من النظام المركزي عند إرسال الطلب.
          </div>

          {error && (
            <div className="alert-error" role="alert" style={{ marginBottom: 16 }}>
              {error}
              {authRequired && (
                <div style={{ marginTop: 10 }}>
                  <a href="/login" className="btn btn-primary btn-block">
                    تسجيل الدخول للمتابعة
                  </a>
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={handleConfirmOrder}
            disabled={submitting || items.length === 0}
            className="btn btn-primary btn-block btn-confirm-order"
            style={{ padding: '14px 20px', fontSize: '1.05rem' }}
          >
            {submitting ? 'جارٍ إرسال وإنشاء الطلب…' : 'تأكيد وإرسال الطلب'}
          </button>
        </div>
      </div>
    </div>
  );
}
