'use client';

import React, { useEffect, useState } from 'react';
import {
  OrderRecord,
  getOrder,
  getOrderStatusLabel,
  getOrderStatusBadgeClass,
  formatOrderAmount,
  OrderError,
  OrderStatus,
} from './orders';


export interface OrderDetailPageProps {
  params?: Promise<{ id: string }> | { id: string } | undefined;
  orderId?: string | undefined;
  initialOrder?: OrderRecord | null | undefined;
  initialLoading?: boolean | undefined;
  initialError?: string | null | undefined;
  initialNotFound?: boolean | undefined;
}

export function OrderDetailView({
  params,
  orderId: directOrderId,
  initialOrder = null,
  initialLoading,
  initialError = null,
  initialNotFound = false,
}: OrderDetailPageProps) {
  const [resolvedId, setResolvedId] = useState<string | null>(directOrderId ?? null);
  const [order, setOrder] = useState<OrderRecord | null>(initialOrder);
  const [loading, setLoading] = useState<boolean>(
    initialLoading ?? (initialOrder === null && !initialNotFound && initialError === null),
  );
  const [notFound, setNotFound] = useState<boolean>(initialNotFound);
  const [error, setError] = useState<string | null>(initialError);

  useEffect(() => {
    if (directOrderId) {
      setResolvedId(directOrderId);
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
  }, [params, directOrderId]);

  const loadOrder = React.useCallback(async (id: string) => {
    setLoading(true);
    setError(null);
    setNotFound(false);
    try {
      const data = await getOrder(id);
      setOrder(data);
    } catch (err: unknown) {
      if (err instanceof OrderError && err.statusCode === 404) {
        setNotFound(true);
      } else {
        const msg =
          err instanceof Error && err.message
            ? err.message
            : 'تعذر تحميل تفاصيل الطلب حاليًا. حاول مرة أخرى.';
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialOrder !== null || initialNotFound || initialError !== null) return;
    if (resolvedId) {
      void loadOrder(resolvedId);
    }
  }, [resolvedId, initialOrder, initialNotFound, initialError, loadOrder]);

  if (loading) {
    return (
      <main className="order-details-shell shell" dir="rtl">
        <div className="state-card text-center" role="status">
          <div className="spinner" />
          <p>جارٍ تحميل تفاصيل الطلب…</p>
        </div>
      </main>
    );
  }

  if (notFound) {
    return (
      <main className="order-details-shell shell" dir="rtl">
        <div className="card text-center" role="alert" style={{ maxWidth: 540, width: '100%' }}>
          <div className="empty-icon" style={{ fontSize: '3rem', marginBottom: 12 }}>
            🔍
          </div>
          <h2>الطلب غير موجود أو ليس لديك صلاحية للوصول إليه.</h2>
          <p style={{ color: '#4b5563', margin: '10px 0 24px' }}>
            تأكد من رقم الطلب أو تحقق من قائمة طلباتك المسجلة.
          </p>
          <a href="/orders" className="btn btn-primary">
            العودة إلى طلباتي
          </a>
        </div>
      </main>
    );
  }

  if (error) {
    return (
      <main className="order-details-shell shell" dir="rtl">
        <div className="card text-center" role="alert" style={{ maxWidth: 500, width: '100%' }}>
          <div className="alert-error" style={{ marginBottom: 16 }}>
            {error}
          </div>
          <p style={{ color: '#4b5563', marginBottom: 20 }}>
            تعذر تحميل تفاصيل الطلب حاليًا. حاول مرة أخرى.
          </p>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center' }}>
            {resolvedId && (
              <button
                type="button"
                onClick={() => void loadOrder(resolvedId)}
                className="btn btn-secondary"
              >
                إعادة المحاولة
              </button>
            )}
            <a href="/orders" className="btn btn-link">
              العودة إلى طلباتي
            </a>
          </div>
        </div>
      </main>
    );
  }

  if (!order) return null;

  const dateStr = new Date(order.createdAt).toLocaleDateString('ar-YE', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <div className="order-details-page" dir="rtl">
      <header className="page-nav-header">
        <a href="/orders" className="back-link">
          → العودة إلى قائمة طلباتي
        </a>
      </header>

      <main className="order-details-container card">
        {/* Header */}
        <div className="order-header-box" style={{ borderBottom: '1px solid #e2e8f0', paddingBottom: 20, marginBottom: 24 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
            <div>
              <span style={{ fontSize: '0.85rem', color: '#64748b' }}>تفاصيل وتتبع الطلب</span>
              <h1 style={{ margin: '4px 0 0', fontSize: '1.7rem', color: '#101b31' }}>
                <span dir="ltr">{order.orderNumber}</span>
              </h1>
            </div>
            <span className={`badge ${getOrderStatusBadgeClass(order.status)}`} style={{ fontSize: '1rem', padding: '6px 14px' }}>
              {getOrderStatusLabel(order.status)}
            </span>
          </div>

          <div style={{ marginTop: 12, fontSize: '0.88rem', color: '#64748b' }}>
            تاريخ الإنشاء: <span style={{ color: '#1e293b' }}>{dateStr}</span>
          </div>
        </div>

        {/* Status Alert or Reason */}
        {order.status === 'REJECTED' && order.rejectionReason && (
          <div className="alert-error" role="alert" style={{ marginBottom: 24 }}>
            <strong>سبب الرفض: </strong> {order.rejectionReason}
          </div>
        )}

        {order.status === 'CANCELLED' && order.cancellationReason && (
          <div className="alert-error" role="alert" style={{ marginBottom: 24, background: '#fef2f2', borderColor: '#fca5a5' }}>
            <strong>سبب الإلغاء: </strong> {order.cancellationReason}
          </div>
        )}

        {/* Tracking Flow */}
        <div className="tracking-timeline-card card" style={{ background: '#f8fafc', marginBottom: 24 }}>
          <h3 style={{ margin: '0 0 16px', fontSize: '1.1rem' }}>مسار دورة حياة الطلب</h3>
          <div className="timeline-steps" style={{ display: 'flex', justifyContent: 'space-between', position: 'relative' }}>
            <div className={`step-item ${order.status !== 'REJECTED' && order.status !== 'CANCELLED' ? 'completed' : ''}`}>
              <div className="step-circle">1</div>
              <span className="step-title">تم استلام الطلب</span>
            </div>
            <div className={`step-item ${order.status === 'APPROVED' || order.status === 'COMPLETED' ? 'completed' : ''}`}>
              <div className="step-circle">2</div>
              <span className="step-title">الموافقة والاعتماد</span>
            </div>
            <div className={`step-item ${order.status === 'COMPLETED' ? 'completed' : ''}`}>
              <div className="step-circle">3</div>
              <span className="step-title">اكتمال التنفيذ</span>
            </div>
          </div>
        </div>

        {/* Items Table */}
        <div className="order-items-table-box" style={{ marginBottom: 24 }}>
          <h3 style={{ margin: '0 0 16px', fontSize: '1.15rem' }}>المنتجات في هذا الطلب</h3>
          <div className="items-table card" style={{ padding: 0, overflow: 'hidden' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'right' }}>
              <thead>
                <tr style={{ background: '#f1f5f9', borderBottom: '1px solid #e2e8f0' }}>
                  <th style={{ padding: '12px 16px', fontSize: '0.88rem', color: '#475569' }}>المنتج</th>
                  <th style={{ padding: '12px 16px', fontSize: '0.88rem', color: '#475569' }}>سعر الوحدة</th>
                  <th style={{ padding: '12px 16px', fontSize: '0.88rem', color: '#475569' }}>الكمية</th>
                  <th style={{ padding: '12px 16px', fontSize: '0.88rem', color: '#475569' }}>إجمالي البند</th>
                </tr>
              </thead>
              <tbody>
                {order.items.map((item) => (
                  <tr key={item.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '14px 16px', fontWeight: 600 }}>{item.productNameSnapshot}</td>
                    <td style={{ padding: '14px 16px', color: '#4b5563' }}>
                      {formatOrderAmount(item.unitPriceSnapshot)}
                    </td>
                    <td style={{ padding: '14px 16px' }}>{item.quantity}</td>
                    <td style={{ padding: '14px 16px', fontWeight: 700, color: '#0f766e' }}>
                      {formatOrderAmount(item.lineTotal)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Financial Summary */}
        <div className="order-financial-summary card" style={{ background: '#f0fdfa', borderColor: '#ccfbf1', maxWidth: 460, marginRight: 'auto' }}>
          <h4 style={{ margin: '0 0 12px', color: '#0f766e' }}>ملخص المبالغ المالية (المعتمدة بالريال اليمني)</h4>
          <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', fontSize: '0.92rem' }}>
            <span>المجموع الفرعي:</span>
            <span>{formatOrderAmount(order.subtotal)}</span>
          </div>
          {parseFloat(order.discountAmount) > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', fontSize: '0.92rem', color: '#16a34a' }}>
              <span>الخصم:</span>
              <span>- {formatOrderAmount(order.discountAmount)}</span>
            </div>
          )}
          {parseFloat(order.shippingAmount) > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', fontSize: '0.92rem' }}>
              <span>الشحن:</span>
              <span>{formatOrderAmount(order.shippingAmount)}</span>
            </div>
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '2px dashed #99f6e4', paddingTop: 10, marginTop: 10, fontWeight: 800, fontSize: '1.25rem', color: '#0f766e' }}>
            <span>الإجمالي النهائي:</span>
            <span>{formatOrderAmount(order.totalAmount)}</span>
          </div>

        </div>
      </main>
    </div>
  );
}
