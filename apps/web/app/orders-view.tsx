'use client';

import React, { useEffect, useState } from 'react';
import {
  OrderRecord,
  listOrders,
  getOrderStatusLabel,
  getOrderStatusBadgeClass,
  formatOrderAmount,
  OrderError,
} from './orders';


export interface OrdersPageProps {
  initialOrders?: OrderRecord[] | undefined;
  initialLoading?: boolean | undefined;
  initialError?: string | null | undefined;
}

export function OrdersView({
  initialOrders,
  initialLoading,
  initialError = null,
}: OrdersPageProps) {
  const [orders, setOrders] = useState<OrderRecord[]>(initialOrders ?? []);
  const [loading, setLoading] = useState<boolean>(
    initialLoading ?? (initialOrders === undefined && initialError === null),
  );
  const [error, setError] = useState<string | null>(initialError);

  const fetchOrders = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await listOrders();
      setOrders(data);
    } catch (err: unknown) {
      if (err instanceof OrderError && err.statusCode === 401) {
        setError('يجب تسجيل الدخول لعرض قائمة طلباتك.');
      } else {
        const msg =
          err instanceof Error && err.message
            ? err.message
            : 'تعذر تحميل قائمة الطلبات حاليًا. حاول مرة أخرى.';
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialOrders !== undefined || initialError !== null) return;
    void fetchOrders();
  }, [initialOrders, initialError, fetchOrders]);

  if (loading) {
    return (
      <main className="orders-shell shell" dir="rtl">
        <div className="state-card text-center" role="status">
          <div className="spinner" />
          <p>جارٍ تحميل قائمة طلباتك…</p>
        </div>
      </main>
    );
  }

  if (error) {
    return (
      <main className="orders-shell shell" dir="rtl">
        <div className="card text-center" role="alert" style={{ maxWidth: 500, width: '100%' }}>
          <div className="alert-error" style={{ marginBottom: 16 }}>
            {error}
          </div>
          <p style={{ color: '#4b5563', marginBottom: 20 }}>
            تعذر تحميل قائمة الطلبات حاليًا. حاول مرة أخرى.
          </p>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center' }}>
            <button
              type="button"
              onClick={() => void fetchOrders()}
              className="btn btn-secondary"
            >
              إعادة المحاولة
            </button>
            <a href="/" className="btn btn-link">
              العودة للرئيسية
            </a>
          </div>
        </div>
      </main>
    );
  }

  if (orders.length === 0) {
    return (
      <main className="orders-shell shell" dir="rtl">
        <div className="card text-center" style={{ maxWidth: 540, width: '100%' }}>
          <div className="empty-icon" style={{ fontSize: '3rem', marginBottom: 12 }}>
            📦
          </div>
          <h2>لا توجد طلبات حتى الآن.</h2>
          <p style={{ color: '#6b7280', margin: '10px 0 24px' }}>
            لم تقم بإنشاء أي طلبات حتى الآن. يمكنك تصفح كتالوج المنتجات وإضافة طلبك الأول.
          </p>
          <a href="/" className="btn btn-primary">
            تصفح المنتجات
          </a>
        </div>
      </main>
    );
  }

  return (
    <div className="orders-page" dir="rtl">
      <header className="page-nav-header">
        <a href="/" className="back-link">
          → العودة إلى الرئيسية
        </a>
      </header>

      <main className="orders-container">
        <div className="orders-header-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
          <div>
            <h1 style={{ margin: 0, fontSize: '1.6rem', color: '#101b31' }}>قائمة طلباتي</h1>
            <p style={{ margin: '4px 0 0', color: '#6b7280', fontSize: '0.92rem' }}>
              تتبع جميع طلباتك وحالاتها وتفاصيلها المعتمدة
            </p>
          </div>
          <a href="/cart" className="btn btn-secondary">
            🛒 سلة المشتريات
          </a>
        </div>

        <div className="orders-list">
          {orders.map((order) => {
            const formattedTotal = formatOrderAmount(order.totalAmount);

            const dateStr = new Date(order.createdAt).toLocaleDateString('ar-YE', {
              year: 'numeric',
              month: 'long',
              day: 'numeric',
            });
            const itemCount = order.items.reduce((acc, i) => acc + i.quantity, 0);

            return (
              <article
                key={order.id}
                className="order-card card"
                data-testid={`order-card-${order.id}`}
                style={{ marginBottom: 16 }}
              >
                <div className="order-card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #f1f5f9', paddingBottom: 12, marginBottom: 12 }}>
                  <div>
                    <span style={{ fontSize: '0.82rem', color: '#64748b', display: 'block' }}>رقم الطلب</span>
                    <strong className="order-number" dir="ltr" style={{ fontSize: '1.1rem', color: '#101b31' }}>
                      {order.orderNumber}
                    </strong>
                  </div>
                  <span className={`badge ${getOrderStatusBadgeClass(order.status)}`}>
                    {getOrderStatusLabel(order.status)}
                  </span>
                </div>

                <div className="order-card-body" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
                  <div className="order-details-meta">
                    <div style={{ fontSize: '0.88rem', color: '#4b5563', marginBottom: 4 }}>
                      تاريخ الطلب: <span>{dateStr}</span>
                    </div>
                    <div style={{ fontSize: '0.88rem', color: '#4b5563' }}>
                      المنتجات: <span>{itemCount} عنصر</span> ({order.items.map((i) => i.productNameSnapshot).join('، ')})
                    </div>
                  </div>

                  <div className="order-amount-col" style={{ textAlign: 'left' }}>
                    <span style={{ fontSize: '0.82rem', color: '#64748b', display: 'block' }}>الإجمالي المعتمد</span>
                    <strong style={{ fontSize: '1.3rem', color: '#0f766e' }}>
                      {formattedTotal}
                    </strong>

                  </div>
                </div>

                <div className="order-card-footer" style={{ borderTop: '1px solid #f1f5f9', paddingTop: 12, marginTop: 12, textAlign: 'left' }}>
                  <a href={`/orders/${order.id}`} className="btn btn-sm btn-primary">
                    عرض التفاصيل والتتبع
                  </a>
                </div>
              </article>
            );
          })}
        </div>
      </main>
    </div>
  );
}
