'use client';

import React from 'react';
import { CheckoutView } from '../cart';

export default function CartPage() {
  return (
    <div className="cart-page-layout shell" dir="rtl">
      <header className="page-nav-header" style={{ width: '100%', maxWidth: 960, marginBottom: 20 }}>
        <a href="/" className="back-link">
          → العودة إلى كتالوج المنتجات
        </a>
      </header>

      <main style={{ width: '100%', maxWidth: 960 }}>
        <h2 style={{ marginBottom: 20 }}>سلة المشتريات وإتمام الطلب</h2>
        <CheckoutView />
      </main>
    </div>
  );
}
