'use client';

import React from 'react';
import { ProductDetailView } from '../../product-detail-view';

export default function ProductDetailPage(props: { params: Promise<{ id: string }> }) {
  return <ProductDetailView params={props.params} />;
}
