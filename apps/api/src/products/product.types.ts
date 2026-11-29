export type AvailabilityStatus = 'available' | 'unavailable';
export type ProductStatus = 'active' | 'paused' | 'archived';

export interface ProductRecord {
  id: string;
  name: string;
  description: string | null;
  availabilityStatus: AvailabilityStatus;
  status: ProductStatus;
  createdBy: string;
  updatedBy: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface ProductImageRecord {
  id: string;
  productId: string;
  storageKey: string;
  url?: string;
  isPrimary: boolean;
  sortOrder: number;
  createdAt: Date;
}

export interface ProductPriceRecord {
  id: string;
  productId: string;
  amount: string;
  currency: 'YER';
  validFrom: Date;
  validTo: Date | null;
  createdBy: string;
  createdAt: Date;
}

export interface ProductDetails extends ProductRecord {
  images: ProductImageRecord[];
  currentPrice: ProductPriceRecord | null;
}
