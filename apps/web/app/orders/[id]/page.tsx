'use client';

import React from 'react';
import { OrderDetailView } from '../../order-detail-view';

export default function OrderDetailPage(props: { params: Promise<{ id: string }> }) {
  return <OrderDetailView params={props.params} />;
}
