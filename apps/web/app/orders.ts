import { API_BASE, apiClient, AuthError } from './auth';

export type OrderStatus =
  | 'PENDING'
  | 'APPROVED'
  | 'REJECTED'
  | 'COMPLETED'
  | 'CANCELLED';

export interface CreateOrderItem {
  productId: string;
  quantity: number;
}

export interface CreateOrderRequest {
  items: CreateOrderItem[];
}

export interface OrderItemRecord {
  id: string;
  orderId: string;
  productId: string;
  productNameSnapshot: string;
  unitPriceSnapshot: string;
  quantity: number;
  lineTotal: string;
  createdAt?: string | undefined;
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
  customerPhoneSnapshot: string;
  rejectionReason: string | null;
  cancellationReason: string | null;
  createdAt: string;
  updatedAt?: string | undefined;
  approvedAt?: string | null | undefined;
  completedAt?: string | null | undefined;
  rejectedAt?: string | null | undefined;
  cancelledAt?: string | null | undefined;
  items: OrderItemRecord[];
}

export class OrderError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
    public readonly details?: unknown | undefined,
  ) {
    super(message);
    this.name = 'OrderError';
  }
}

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  PENDING: 'قيد المراجعة',
  APPROVED: 'تمت الموافقة',
  REJECTED: 'مرفوض',
  COMPLETED: 'مكتمل',
  CANCELLED: 'ملغي',
};

export function getOrderStatusLabel(status: OrderStatus): string {
  return ORDER_STATUS_LABELS[status] ?? status;
}

export function getOrderStatusBadgeClass(status: OrderStatus): string {
  switch (status) {
    case 'PENDING':
      return 'badge-pending';
    case 'APPROVED':
      return 'badge-approved';
    case 'COMPLETED':
      return 'badge-completed';
    case 'REJECTED':
      return 'badge-rejected';
    case 'CANCELLED':
      return 'badge-cancelled';
    default:
      return 'badge-default';
  }
}

/**
 * Formats monetary amounts consistently with standard thousands separators in Arabic RTL context (e.g. "25,000 ر.ي").
 */
export function formatOrderAmount(amount: string | number | null | undefined): string {
  if (amount === null || amount === undefined || amount === '') return '0 ر.ي';
  const str = String(amount);
  const parts = str.split('.');
  const intPart = parts[0]!.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const formatted = parts.length > 1 && parseInt(parts[1]!, 10) > 0 ? `${intPart}.${parts[1]}` : intPart;
  return `${formatted} ر.ي`;
}


/**
 * Generates a unique, RFC4122-compliant UUID for idempotency.
 */
export function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'idem-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 11);
}

/**
 * Validates incoming order record to protect against malformed API responses.
 */
export function validateOrderRecord(data: unknown): OrderRecord {
  if (!data || typeof data !== 'object') {
    throw new OrderError(400, 'بيانات الطلب غير صالحة');
  }
  const obj = data as Record<string, unknown>;

  if (typeof obj.id !== 'string' || !obj.id.trim()) {
    throw new OrderError(400, 'معرف الطلب id غير صالح');
  }
  if (typeof obj.orderNumber !== 'string' || !obj.orderNumber.trim()) {
    throw new OrderError(400, 'رقم الطلب orderNumber غير صالح');
  }

  const validStatuses: OrderStatus[] = [
    'PENDING',
    'APPROVED',
    'REJECTED',
    'COMPLETED',
    'CANCELLED',
  ];
  if (!validStatuses.includes(obj.status as OrderStatus)) {
    throw new OrderError(400, `حالة الطلب غير صالحة: ${String(obj.status)}`);
  }

  if (obj.currency !== 'YER') {
    throw new OrderError(400, `عملة الطلب غير مدعومة: ${String(obj.currency)} (يجب أن تكون YER)`);
  }

  if (!Array.isArray(obj.items)) {
    throw new OrderError(400, 'قائمة عناصر الطلب غير صالحة');
  }

  const items: OrderItemRecord[] = obj.items.map((item: unknown, idx: number) => {
    if (!item || typeof item !== 'object') {
      throw new OrderError(400, `عنصر الطلب رقم ${idx + 1} غير صالح`);
    }
    const itemObj = item as Record<string, unknown>;
    return {
      id: String(itemObj.id ?? ''),
      orderId: String(itemObj.orderId ?? obj.id),
      productId: String(itemObj.productId ?? ''),
      productNameSnapshot: String(itemObj.productNameSnapshot ?? 'منتج'),
      unitPriceSnapshot: String(itemObj.unitPriceSnapshot ?? '0.00'),
      quantity: Number(itemObj.quantity ?? 1),
      lineTotal: String(itemObj.lineTotal ?? '0.00'),
      createdAt: itemObj.createdAt ? String(itemObj.createdAt) : undefined,
    };
  });

  return {
    id: obj.id,
    userId: String(obj.userId ?? ''),
    orderNumber: obj.orderNumber,
    idempotencyKey: String(obj.idempotencyKey ?? ''),
    status: obj.status as OrderStatus,
    subtotal: String(obj.subtotal ?? '0.00'),
    discountAmount: String(obj.discountAmount ?? '0.00'),
    shippingAmount: String(obj.shippingAmount ?? '0.00'),
    totalAmount: String(obj.totalAmount ?? '0.00'),
    currency: 'YER',
    customerPhoneSnapshot: String(obj.customerPhoneSnapshot ?? ''),
    rejectionReason: obj.rejectionReason ? String(obj.rejectionReason) : null,
    cancellationReason: obj.cancellationReason ? String(obj.cancellationReason) : null,
    createdAt: String(obj.createdAt ?? new Date().toISOString()),
    updatedAt: obj.updatedAt ? String(obj.updatedAt) : undefined,
    approvedAt: obj.approvedAt ? String(obj.approvedAt) : null,
    completedAt: obj.completedAt ? String(obj.completedAt) : null,
    rejectedAt: obj.rejectedAt ? String(obj.rejectedAt) : null,
    cancelledAt: obj.cancelledAt ? String(obj.cancelledAt) : null,
    items,
  };
}

export function validateOrderList(data: unknown): OrderRecord[] {
  if (!Array.isArray(data)) {
    throw new OrderError(400, 'استجابة قائمة الطلبات غير صالحة');
  }
  return data.map((item) => validateOrderRecord(item));
}

/**
 * Creates an order via POST /api/orders.
 * Server is the sole authority for prices, line totals, and user ownership.
 * Only { items: [{ productId, quantity }] } is sent.
 */
export async function createOrder(
  request: CreateOrderRequest,
  idempotencyKey: string = generateIdempotencyKey(),
  apiBase = API_BASE,
): Promise<OrderRecord> {
  if (!request?.items || !Array.isArray(request.items) || request.items.length === 0) {
    throw new OrderError(400, 'يجب أن يحتوي الطلب على منتج واحد على الأقل');
  }
  const key = idempotencyKey.trim();
  if (!key || key.length > 128) {
    throw new OrderError(400, 'مفتاح Idempotency-Key غير صالح');
  }

  // Whitelist items with only productId and integer quantity >= 1
  const sanitizedItems = request.items.map((it) => {
    if (!it.productId || typeof it.productId !== 'string' || !it.productId.trim()) {
      throw new OrderError(400, 'معرف المنتج غير صالح');
    }
    const qty = Math.floor(Number(it.quantity));
    if (isNaN(qty) || qty < 1) {
      throw new OrderError(400, 'كمية المنتج يجب أن تكون 1 أو أكثر');
    }
    return {
      productId: it.productId.trim(),
      quantity: qty,
    };
  });

  try {
    const raw = await apiClient<unknown>(
      '/orders',
      {
        method: 'POST',
        headers: {
          'idempotency-key': key,
        },
        body: JSON.stringify({ items: sanitizedItems }),
      },
      apiBase,
    );
    return validateOrderRecord(raw);
  } catch (err: unknown) {
    if (err instanceof AuthError) {
      if (err.statusCode === 400) {
        throw new OrderError(400, err.message || 'بيانات الطلب غير صالحة');
      }
      if (err.statusCode === 401) {
        throw new OrderError(401, 'انتهت الجلسة أو يجب تسجيل الدخول للمتابعة');
      }
      if (err.statusCode === 403) {
        throw new OrderError(403, 'ليس لديك صلاحية لتنفيذ هذا الطلب');
      }
      if (err.statusCode === 409) {
        throw new OrderError(409, 'تم إرسال هذا الطلب مسبقًا أو حدث تعارض في الطلب');
      }
      throw new OrderError(err.statusCode, err.message);
    }
    if (err instanceof OrderError) throw err;
    const msg = err instanceof Error ? err.message : 'تعذر إنشاء الطلب حاليًا. حاول مرة أخرى.';
    throw new OrderError(500, msg);
  }
}

/**
 * Lists the authenticated user's orders via GET /api/orders.
 */
export async function listOrders(apiBase = API_BASE): Promise<OrderRecord[]> {
  try {
    const raw = await apiClient<unknown>('/orders', { method: 'GET' }, apiBase);
    return validateOrderList(raw);
  } catch (err: unknown) {
    if (err instanceof AuthError) {
      if (err.statusCode === 401) {
        throw new OrderError(401, 'انتهت الجلسة أو يجب تسجيل الدخول للمتابعة');
      }
      throw new OrderError(err.statusCode, err.message);
    }
    if (err instanceof OrderError) throw err;
    const msg = err instanceof Error ? err.message : 'تعذر تحميل قائمة الطلبات حاليًا. حاول مرة أخرى.';
    throw new OrderError(500, msg);
  }
}

/**
 * Retrieves a specific order belonging to the authenticated user via GET /api/orders/:id.
 */
export async function getOrder(id: string, apiBase = API_BASE): Promise<OrderRecord> {
  if (!id || !id.trim()) {
    throw new OrderError(400, 'معرف الطلب مطلوب');
  }
  const cleanId = encodeURIComponent(id.trim());
  try {
    const raw = await apiClient<unknown>(`/orders/${cleanId}`, { method: 'GET' }, apiBase);
    return validateOrderRecord(raw);
  } catch (err: unknown) {
    if (err instanceof AuthError) {
      if (err.statusCode === 404) {
        throw new OrderError(404, 'الطلب غير موجود أو لم يعد متاحًا');
      }
      if (err.statusCode === 401) {
        throw new OrderError(401, 'انتهت الجلسة أو يجب تسجيل الدخول للمتابعة');
      }
      if (err.statusCode === 403) {
        throw new OrderError(403, 'ليس لديك صلاحية لعرض هذا الطلب');
      }
      throw new OrderError(err.statusCode, err.message);
    }
    if (err instanceof OrderError) throw err;
    const msg = err instanceof Error ? err.message : 'تعذر تحميل تفاصيل الطلب حاليًا. حاول مرة أخرى.';
    throw new OrderError(500, msg);
  }
}
