export type OrderStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'COMPLETED' | 'CANCELLED';

export interface OrderItemRecord {
  id: string;
  orderId: string;
  productId: string;
  productNameSnapshot: string;
  unitPriceSnapshot: string;
  quantity: number;
  lineTotal: string;
  createdAt: Date;
}

export interface OrderRecord {
  id: string;
  userId: string;
  orderNumber: string;
  idempotencyKey: string;
  status: OrderStatus;
  subtotal: string;
  discountAmount: string;
  shippingAmount: string;
  totalAmount: string;
  currency: 'YER';
  customerNameSnapshot: string | null;
  customerPhoneSnapshot: string;
  customerAddressSnapshot: string | null;
  createdAt: Date;
  updatedAt: Date;
  approvedAt: Date | null;
  completedAt: Date | null;
  rejectedAt: Date | null;
  cancelledAt: Date | null;
  rejectionReason: string | null;
  cancellationReason: string | null;
  createdBy: string;
  updatedBy: string;
  items: OrderItemRecord[];
}

export const allowedTransitions: Record<OrderStatus, OrderStatus[]> = {
  PENDING: ['APPROVED', 'REJECTED', 'CANCELLED'],
  APPROVED: ['COMPLETED', 'CANCELLED'],
  REJECTED: [],
  COMPLETED: [],
  CANCELLED: [],
};
