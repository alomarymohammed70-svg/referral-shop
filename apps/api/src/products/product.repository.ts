import { Injectable, NotFoundException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { pageArgs } from '../common/pagination.js';
import { DatabaseService } from '../database/database.service.js';
import type {
  AddProductImageDto,
  CreateProductDto,
  CreatePriceDto,
  ReorderProductImagesDto,
  UpdateProductDto,
} from './product.dto.js';
import type {
  ProductDetails,
  ProductImageRecord,
  ProductPriceRecord,
  ProductRecord,
} from './product.types.js';

@Injectable()
export class ProductRepository {
  constructor(private readonly database: DatabaseService) {}

  async listPublic(limit = 50, offset = 0): Promise<ProductDetails[]> {
    const page = pageArgs(limit, offset);
    const result = await this.database.query<ProductRow>(
      `SELECT * FROM products
       WHERE status = 'active' AND availability_status = 'available'
       ORDER BY updated_at DESC, id DESC
       LIMIT $1 OFFSET $2`,
      [page.limit, page.offset],
    );
    return this.loadDetailsBatch(result.rows);
  }

  async listAdmin(limit = 50, offset = 0): Promise<ProductDetails[]> {
    const page = pageArgs(limit, offset);
    const result = await this.database.query<ProductRow>(
      `SELECT * FROM products
       ORDER BY updated_at DESC, id DESC
       LIMIT $1 OFFSET $2`,
      [page.limit, page.offset],
    );
    return this.loadDetailsBatch(result.rows);
  }

  async findPublicById(id: string): Promise<ProductDetails | undefined> {
    const result = await this.database.query<ProductRow>(
      `SELECT * FROM products
       WHERE id = $1 AND status = 'active' AND availability_status = 'available'
       LIMIT 1`,
      [id],
    );
    const row = result.rows[0];
    return row ? this.loadDetails(row) : undefined;
  }

  async findById(id: string): Promise<ProductDetails | undefined> {
    const result = await this.database.query<ProductRow>(
      'SELECT * FROM products WHERE id = $1 LIMIT 1',
      [id],
    );
    const row = result.rows[0];
    return row ? this.loadDetails(row) : undefined;
  }

  async createProduct(dto: CreateProductDto, actorUserId: string): Promise<ProductRecord> {
    const result = await this.database.query<ProductRow>(
      `INSERT INTO products
       (name, description, availability_status, status, created_by, updated_by)
       VALUES ($1, $2, $3, 'active', $4, $4)
       RETURNING *`,
      [
        dto.name.trim(),
        dto.description?.trim() ?? null,
        dto.availabilityStatus ?? 'unavailable',
        actorUserId,
      ],
    );
    return mapProduct(result.rows[0]!);
  }

  async updateProduct(
    id: string,
    dto: UpdateProductDto,
    actorUserId: string,
  ): Promise<ProductRecord> {
    const fields: string[] = [];
    const values: unknown[] = [];
    const add = (column: string, value: unknown) => {
      values.push(value);
      fields.push(`${column} = $${values.length}`);
    };
    if (dto.name !== undefined) add('name', dto.name.trim());
    if (dto.description !== undefined) add('description', dto.description.trim());
    if (dto.availabilityStatus !== undefined) add('availability_status', dto.availabilityStatus);
    if (dto.status !== undefined) add('status', dto.status);
    add('updated_by', actorUserId);
    fields.push('updated_at = now()');
    values.push(id);
    const result = await this.database.query<ProductRow>(
      `UPDATE products SET ${fields.join(', ')} WHERE id = $${values.length} RETURNING *`,
      values,
    );
    const row = result.rows[0];
    if (!row) throw new NotFoundException('Product not found');
    return mapProduct(row);
  }

  async createPriceVersion(
    productId: string,
    dto: CreatePriceDto,
    actorUserId: string,
  ): Promise<{ price: ProductPriceRecord; closedPriceId: string | null }> {
    return this.database.transaction(async (client) => {
      await this.assertProduct(client, productId);
      const current = await client.query<PriceRow>(
        `SELECT * FROM product_price_versions
         WHERE product_id = $1 AND valid_to IS NULL
         ORDER BY valid_from DESC LIMIT 1 FOR UPDATE`,
        [productId],
      );
      const previous = current.rows[0];
      const now = new Date();
      if (previous) {
        await client.query('UPDATE product_price_versions SET valid_to = $1 WHERE id = $2', [
          now,
          previous.id,
        ]);
      }
      const result = await client.query<PriceRow>(
        `INSERT INTO product_price_versions
         (product_id, amount, currency, valid_from, created_by)
         VALUES ($1, $2::numeric, 'YER', $3, $4)
         RETURNING *`,
        [productId, dto.amount, now, actorUserId],
      );
      return { price: mapPrice(result.rows[0]!), closedPriceId: previous?.id ?? null };
    });
  }

  async addImage(productId: string, dto: AddProductImageDto): Promise<ProductImageRecord> {
    return this.database.transaction(async (client) => {
      await this.assertProduct(client, productId);
      if (dto.isPrimary) {
        await client.query('UPDATE product_images SET is_primary = false WHERE product_id = $1', [
          productId,
        ]);
      }
      const result = await client.query<ImageRow>(
        `INSERT INTO product_images (product_id, storage_key, is_primary, sort_order)
         VALUES ($1, $2, $3, $4) RETURNING *`,
        [productId, dto.storageKey.trim(), dto.isPrimary ?? false, dto.sortOrder ?? 0],
      );
      return mapImage(result.rows[0]!);
    });
  }

  async removeImage(productId: string, imageId: string): Promise<ProductImageRecord> {
    const result = await this.database.query<ImageRow>(
      'DELETE FROM product_images WHERE id = $1 AND product_id = $2 RETURNING *',
      [imageId, productId],
    );
    if (result.rowCount !== 1 || !result.rows[0]) {
      throw new NotFoundException('Product image not found');
    }
    return mapImage(result.rows[0]);
  }

  async setPrimaryImage(productId: string, imageId: string): Promise<ProductImageRecord> {
    return this.database.transaction(async (client) => {
      await this.assertProduct(client, productId);
      const exists = await client.query<ImageRow>(
        'SELECT * FROM product_images WHERE id = $1 AND product_id = $2 FOR UPDATE',
        [imageId, productId],
      );
      if (!exists.rows[0]) throw new NotFoundException('Product image not found');
      await client.query('UPDATE product_images SET is_primary = false WHERE product_id = $1', [
        productId,
      ]);
      const result = await client.query<ImageRow>(
        'UPDATE product_images SET is_primary = true WHERE id = $1 RETURNING *',
        [imageId],
      );
      return mapImage(result.rows[0]!);
    });
  }

  async reorderImages(
    productId: string,
    dto: ReorderProductImagesDto,
  ): Promise<ProductImageRecord[]> {
    return this.database.transaction(async (client) => {
      await this.assertProduct(client, productId);
      const result = await client.query<ImageRow>(
        'SELECT * FROM product_images WHERE product_id = $1 ORDER BY sort_order, created_at, id',
        [productId],
      );
      const existingIds = new Set(result.rows.map((row) => row.id));
      if (
        dto.imageIds.length !== result.rows.length ||
        new Set(dto.imageIds).size !== dto.imageIds.length ||
        dto.imageIds.some((id) => !existingIds.has(id))
      ) {
        throw new Error('imageIds must contain every image for this product exactly once');
      }
      for (const [sortOrder, imageId] of dto.imageIds.entries()) {
        await client.query(
          'UPDATE product_images SET sort_order = $1 WHERE id = $2 AND product_id = $3',
          [sortOrder, imageId, productId],
        );
      }
      const updated = await client.query<ImageRow>(
        'SELECT * FROM product_images WHERE product_id = $1 ORDER BY sort_order, created_at, id',
        [productId],
      );
      return updated.rows.map(mapImage);
    });
  }

  private async loadDetailsBatch(rows: ProductRow[]): Promise<ProductDetails[]> {
    if (rows.length === 0) return [];
    const productIds = rows.map((row) => row.id);
    const [imagesResult, pricesResult] = await Promise.all([
      this.database.query<ImageRow>(
        `SELECT * FROM product_images
         WHERE product_id = ANY($1::uuid[])
         ORDER BY product_id, sort_order, created_at, id`,
        [productIds],
      ),
      this.database.query<PriceRow>(
        `SELECT DISTINCT ON (product_id) *
         FROM product_price_versions
         WHERE product_id = ANY($1::uuid[])
           AND valid_from <= now()
           AND (valid_to IS NULL OR valid_to > now())
         ORDER BY product_id, valid_from DESC`,
        [productIds],
      ),
    ]);

    const imagesByProduct = new Map<string, ProductImageRecord[]>();
    for (const imageRow of imagesResult.rows) {
      const list = imagesByProduct.get(imageRow.product_id);
      const mapped = mapImage(imageRow);
      if (list) {
        list.push(mapped);
      } else {
        imagesByProduct.set(imageRow.product_id, [mapped]);
      }
    }

    const priceByProduct = new Map<string, ProductPriceRecord>();
    for (const priceRow of pricesResult.rows) {
      priceByProduct.set(priceRow.product_id, mapPrice(priceRow));
    }

    return rows.map((row) => ({
      ...mapProduct(row),
      images: imagesByProduct.get(row.id) ?? [],
      currentPrice: priceByProduct.get(row.id) ?? null,
    }));
  }

  private async loadDetails(row: ProductRow): Promise<ProductDetails> {
    const [details] = await this.loadDetailsBatch([row]);
    return details!;
  }

  private async assertProduct(client: PoolClient, productId: string): Promise<void> {
    const result = await client.query('SELECT id FROM products WHERE id = $1 FOR UPDATE', [
      productId,
    ]);
    if (!result.rows[0]) throw new NotFoundException('Product not found');
  }
}

type ProductRow = {
  id: string;
  name: string;
  description: string | null;
  availability_status: ProductRecord['availabilityStatus'];
  status: ProductRecord['status'];
  created_by: string;
  updated_by: string;
  created_at: Date;
  updated_at: Date;
};
type ImageRow = {
  id: string;
  product_id: string;
  storage_key: string;
  is_primary: boolean;
  sort_order: number;
  created_at: Date;
};
type PriceRow = {
  id: string;
  product_id: string;
  amount: string;
  currency: 'YER';
  valid_from: Date;
  valid_to: Date | null;
  created_by: string;
  created_at: Date;
};

function mapProduct(row: ProductRow): ProductRecord {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    availabilityStatus: row.availability_status,
    status: row.status,
    createdBy: row.created_by,
    updatedBy: row.updated_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapImage(row: ImageRow): ProductImageRecord {
  return {
    id: row.id,
    productId: row.product_id,
    storageKey: row.storage_key,
    isPrimary: row.is_primary,
    sortOrder: row.sort_order,
    createdAt: row.created_at,
  };
}

function mapPrice(row: PriceRow): ProductPriceRecord {
  return {
    id: row.id,
    productId: row.product_id,
    amount: row.amount,
    currency: row.currency,
    validFrom: row.valid_from,
    validTo: row.valid_to,
    createdBy: row.created_by,
    createdAt: row.created_at,
  };
}
