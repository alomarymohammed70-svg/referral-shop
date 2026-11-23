import { API_BASE, apiClient, AuthError } from './auth';

export type AvailabilityStatus = 'available' | 'unavailable';
export type ProductStatus = 'active' | 'paused' | 'archived';

export type ProductImage = {
  id: string;
  productId: string;
  storageKey: string;
  isPrimary: boolean;
  sortOrder: number;
  createdAt: string;
};

export type CurrentPrice = {
  id: string;
  productId: string;
  amount: string;
  currency: 'YER';
  validFrom: string;
  validTo: string | null;
};

export type ProductDetails = {
  id: string;
  name: string;
  description: string | null;
  availabilityStatus: AvailabilityStatus;
  status: ProductStatus;
  images: ProductImage[];
  currentPrice: CurrentPrice | null;
};

export class ProductError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
    public readonly details?: unknown | undefined,
  ) {
    super(message);
    this.name = 'ProductError';
  }
}

/**
 * Validates that an incoming object strictly matches the ProductDetails contract.
 * Rejects corrupt structures or unverified financial fields.
 */
export function validateProduct(data: unknown): ProductDetails {
  if (!data || typeof data !== 'object') {
    throw new ProductError(400, 'بيانات المنتج غير صالحة (ليست كائنًا)');
  }
  const obj = data as Record<string, unknown>;

  if (typeof obj.id !== 'string' || !obj.id.trim()) {
    throw new ProductError(400, 'معرف المنتج id غير صالح');
  }

  if (typeof obj.name !== 'string' || !obj.name.trim()) {
    throw new ProductError(400, 'اسم المنتج name غير صالح');
  }

  if (obj.availabilityStatus !== 'available' && obj.availabilityStatus !== 'unavailable') {
    throw new ProductError(400, 'حالة توفر المنتج availabilityStatus غير صالحة');
  }

  if (obj.status !== 'active' && obj.status !== 'paused' && obj.status !== 'archived') {
    throw new ProductError(400, 'حالة المنتج status غير صالحة');
  }

  let description: string | null = null;
  if (obj.description !== undefined && obj.description !== null) {
    if (typeof obj.description !== 'string') {
      throw new ProductError(400, 'وصف المنتج description غير صالح');
    }
    description = obj.description;
  }

  if (!Array.isArray(obj.images)) {
    throw new ProductError(400, 'قائمة صور المنتج images غير صالحة');
  }

  const images: ProductImage[] = obj.images.map((img: unknown, idx: number) => {
    if (!img || typeof img !== 'object') {
      throw new ProductError(400, `الصورة رقم ${idx + 1} غير صالحة`);
    }
    const imgObj = img as Record<string, unknown>;
    if (typeof imgObj.id !== 'string' || !imgObj.id.trim()) {
      throw new ProductError(400, `معرف الصورة رقم ${idx + 1} غير صالح`);
    }
    if (typeof imgObj.productId !== 'string') {
      throw new ProductError(400, `معرف منتج الصورة رقم ${idx + 1} غير صالح`);
    }
    if (typeof imgObj.storageKey !== 'string') {
      throw new ProductError(400, `مفتاح تخزين الصورة رقم ${idx + 1} غير صالح`);
    }
    if (typeof imgObj.isPrimary !== 'boolean') {
      throw new ProductError(400, `خاصية isPrimary للصورة رقم ${idx + 1} غير صالحة`);
    }
    if (typeof imgObj.sortOrder !== 'number' || isNaN(imgObj.sortOrder)) {
      throw new ProductError(400, `ترتيب الصورة sortOrder رقم ${idx + 1} غير صالح`);
    }
    return {
      id: imgObj.id,
      productId: imgObj.productId,
      storageKey: imgObj.storageKey,
      isPrimary: imgObj.isPrimary,
      sortOrder: imgObj.sortOrder,
      createdAt: String(imgObj.createdAt ?? ''),
    };
  });

  let currentPrice: CurrentPrice | null = null;
  if (obj.currentPrice !== undefined && obj.currentPrice !== null) {
    if (typeof obj.currentPrice !== 'object') {
      throw new ProductError(400, 'بيانات السعر الحالي currentPrice غير صالحة');
    }
    const priceObj = obj.currentPrice as Record<string, unknown>;
    if (typeof priceObj.id !== 'string') {
      throw new ProductError(400, 'معرف السعر id غير صالح');
    }
    if (typeof priceObj.productId !== 'string') {
      throw new ProductError(400, 'معرف منتج السعر productId غير صالح');
    }
    if (typeof priceObj.amount !== 'string' || !/^\d+(\.\d{1,4})?$/.test(priceObj.amount)) {
      throw new ProductError(400, 'قيمة السعر amount غير صالحة أو ليست رقمًا عشريًا');
    }
    if (priceObj.currency !== 'YER') {
      throw new ProductError(400, `عملة السعر currency غير مدعومة: ${String(priceObj.currency)} (يجب أن تكون YER)`);
    }
    currentPrice = {
      id: priceObj.id,
      productId: priceObj.productId,
      amount: priceObj.amount,
      currency: 'YER',
      validFrom: String(priceObj.validFrom ?? ''),
      validTo: priceObj.validTo ? String(priceObj.validTo) : null,
    };
  }

  return {
    id: obj.id,
    name: obj.name,
    description,
    availabilityStatus: obj.availabilityStatus,
    status: obj.status,
    images,
    currentPrice,
  };
}

/**
 * Validates an array of products returned from GET /api/products.
 */
export function validateProductList(data: unknown): ProductDetails[] {
  if (!Array.isArray(data)) {
    throw new ProductError(400, 'استجابة الكتالوج غير صالحة (ليست مصفوفة منتجات)');
  }
  return data.map((item) => validateProduct(item));
}

/**
 * Formats a verified backend price for Arabic RTL UI (e.g. "10,000 ر.ي").
 * Does not perform unauthorized client-side financial calculations.
 */
export function formatProductPrice(currentPrice: CurrentPrice | null | undefined): string {
  if (!currentPrice || !currentPrice.amount) {
    return 'السعر غير متاح حالياً';
  }
  const numeric = parseFloat(currentPrice.amount);
  if (isNaN(numeric) || numeric < 0) {
    return 'السعر غير متاح حالياً';
  }
  const parts = currentPrice.amount.split('.');
  const intPart = parts[0]!.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const formatted = parts.length > 1 && parseInt(parts[1]!, 10) > 0 ? `${intPart}.${parts[1]}` : intPart;
  return `${formatted} ر.ي`;
}

/**
 * Chooses the primary image if flagged, or the image with lowest sortOrder.
 */
export function getPrimaryImage(images: ProductImage[] | undefined): ProductImage | null {
  if (!images || images.length === 0) return null;
  const primary = images.find((img) => img.isPrimary);
  if (primary) return primary;
  const sorted = [...images].sort((a, b) => a.sortOrder - b.sortOrder);
  return sorted[0] ?? null;
}

/**
 * Returns a valid URL for an image if storageKey is an HTTP/HTTPS URL or relative web path.
 * Does not synthesize invented cloud storage hostnames.
 */
export function resolveImageUrl(storageKey: string | undefined): string | null {
  if (!storageKey) return null;
  const trimmed = storageKey.trim();
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('/')) {
    return trimmed;
  }
  return null;
}

/**
 * Fetches public available products from GET /api/products.
 * Uses credentials: 'include' without any sensitive client tokens.
 */
export async function listProducts(apiBase = API_BASE): Promise<ProductDetails[]> {
  try {
    const raw = await apiClient<unknown>('/products', { method: 'GET' }, apiBase);
    return validateProductList(raw);
  } catch (err: unknown) {
    if (err instanceof AuthError) {
      throw new ProductError(err.statusCode, err.message, err.details);
    }
    if (err instanceof ProductError) {
      throw err;
    }
    const message = err instanceof Error ? err.message : 'تعذر تحميل المنتجات حاليًا';
    throw new ProductError(500, message);
  }
}

/**
 * Fetches single product details from GET /api/products/:id.
 * Uses credentials: 'include'.
 */
export async function getProduct(id: string, apiBase = API_BASE): Promise<ProductDetails> {
  if (!id || !id.trim()) {
    throw new ProductError(400, 'معرف المنتج مطلوب');
  }
  const cleanId = encodeURIComponent(id.trim());
  try {
    const raw = await apiClient<unknown>(`/products/${cleanId}`, { method: 'GET' }, apiBase);
    return validateProduct(raw);
  } catch (err: unknown) {
    if (err instanceof AuthError) {
      if (err.statusCode === 404) {
        throw new ProductError(404, 'المنتج غير موجود أو لم يعد متاحًا.');
      }
      throw new ProductError(err.statusCode, err.message, err.details);
    }
    if (err instanceof ProductError) {
      throw err;
    }
    const message = err instanceof Error ? err.message : 'تعذر تحميل تفاصيل المنتج حاليًا';
    throw new ProductError(500, message);
  }
}
