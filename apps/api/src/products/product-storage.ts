import { Injectable } from '@nestjs/common';

export interface ProductImageStorage {
  assertKeyAvailable(storageKey: string): Promise<void>;
}

@Injectable()
export class ProductStorageService implements ProductImageStorage {
  async assertKeyAvailable(storageKey: string): Promise<void> {
    if (!storageKey.trim()) throw new Error('Storage key is required');
  }
}
