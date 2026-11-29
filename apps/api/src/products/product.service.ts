import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { RequestContext } from '../auth/auth.types.js';
import { pageArgs } from '../common/pagination.js';
import {
  AddProductImageDto,
  CreateProductDto,
  CreatePriceDto,
  ReorderProductImagesDto,
  UpdateProductDto,
} from './product.dto.js';
import { ProductRepository } from './product.repository.js';
import { ProductStorageService, type PutProductImageInput } from './product-storage.js';

@Injectable()
export class ProductService {
  private readonly logger = new Logger(ProductService.name);

  constructor(
    private readonly repository: ProductRepository,
    private readonly audit: AuditService,
    private readonly storage: ProductStorageService,
  ) {}

  listPublic(limit = 50, offset = 0) {
    const page = pageArgs(limit, offset);
    return this.repository.listPublic(page.limit, page.offset);
  }

  listAdmin(limit = 50, offset = 0) {
    const page = pageArgs(limit, offset);
    return this.repository.listAdmin(page.limit, page.offset);
  }

  async listAdminPaged(limit = 50, offset = 0) {
    const page = pageArgs(limit, offset);
    const items = await this.repository.listAdmin(page.limit, page.offset);
    return {
      items,
      limit: page.limit,
      offset: page.offset,
      hasMore: items.length === page.limit,
    };
  }

  async getPublic(id: string) {
    const product = await this.repository.findPublicById(id);
    if (!product) throw new NotFoundException('Product not found');
    return product;
  }

  async create(dto: CreateProductDto, actorUserId: string, context: RequestContext) {
    const product = await this.repository.createProduct(dto, actorUserId);
    await this.audit.record({
      actorUserId,
      action: 'product.created',
      entityType: 'product',
      entityId: product.id,
      metadata: { availabilityStatus: product.availabilityStatus },
      ...context,
    });
    return product;
  }

  async update(id: string, dto: UpdateProductDto, actorUserId: string, context: RequestContext) {
    const before = await this.repository.findById(id);
    if (!before) throw new NotFoundException('Product not found');
    const product = await this.repository.updateProduct(id, dto, actorUserId);
    await this.audit.record({
      actorUserId,
      action: 'product.updated',
      entityType: 'product',
      entityId: id,
      metadata: { changedFields: Object.keys(dto) },
      ...context,
    });
    if (dto.availabilityStatus && dto.availabilityStatus !== before.availabilityStatus) {
      await this.audit.record({
        actorUserId,
        action: 'product.availability_changed',
        entityType: 'product',
        entityId: id,
        metadata: { from: before.availabilityStatus, to: dto.availabilityStatus },
        ...context,
      });
    }
    if (dto.status === 'paused' && before.status !== 'paused') {
      await this.audit.record({
        actorUserId,
        action: 'product.paused',
        entityType: 'product',
        entityId: id,
        ...context,
      });
    }
    if (dto.status === 'archived' && before.status !== 'archived') {
      await this.audit.record({
        actorUserId,
        action: 'product.archived',
        entityType: 'product',
        entityId: id,
        ...context,
      });
    }
    return product;
  }

  async createPrice(
    productId: string,
    dto: CreatePriceDto,
    actorUserId: string,
    context: RequestContext,
  ) {
    const result = await this.repository.createPriceVersion(productId, dto, actorUserId);
    if (result.closedPriceId) {
      await this.audit.record({
        actorUserId,
        action: 'product.price_closed',
        entityType: 'product_price_version',
        entityId: result.closedPriceId,
        metadata: { productId },
        ...context,
      });
    }
    await this.audit.record({
      actorUserId,
      action: 'product.price_created',
      entityType: 'product_price_version',
      entityId: result.price.id,
      metadata: { productId, currency: result.price.currency },
      ...context,
    });
    return result.price;
  }

  async addImage(
    productId: string,
    dto: AddProductImageDto,
    actorUserId: string,
    context: RequestContext,
  ) {
    await this.storage.assertKeyAvailable(dto.storageKey);
    const image = await this.repository.addImage(productId, dto);
    await this.audit.record({
      actorUserId,
      action: 'product.image_added',
      entityType: 'product_image',
      entityId: image.id,
      metadata: { productId, isPrimary: image.isPrimary, sortOrder: image.sortOrder },
      ...context,
    });
    if (image.isPrimary) {
      await this.audit.record({
        actorUserId,
        action: 'product.primary_image_changed',
        entityType: 'product_image',
        entityId: image.id,
        metadata: { productId },
        ...context,
      });
    }
    return image;
  }

  async uploadAndAddImage(
    productId: string,
    input: Omit<PutProductImageInput, 'productId'> & { isPrimary?: boolean; sortOrder?: number },
    actorUserId: string,
    context: RequestContext,
  ) {
    const existing = await this.repository.findById(productId);
    if (!existing) throw new NotFoundException('Product not found');

    const stored = await this.storage.putProductImage({
      productId,
      buffer: input.buffer,
      mimeType: input.mimeType,
      originalFilename: input.originalFilename,
    });

    let image;
    try {
      const addDto: AddProductImageDto = { storageKey: stored.storageKey };
      if (input.isPrimary !== undefined) addDto.isPrimary = input.isPrimary;
      if (input.sortOrder !== undefined) addDto.sortOrder = input.sortOrder;
      image = await this.repository.addImage(productId, addDto);
    } catch (error) {
      try {
        await this.storage.deleteObject(stored.storageKey);
      } catch {
        this.logger.warn(`Failed to clean up orphan product image for product ${productId}`);
      }
      throw error;
    }

    await this.audit.record({
      actorUserId,
      action: 'product.image_added',
      entityType: 'product_image',
      entityId: image.id,
      metadata: { productId, isPrimary: image.isPrimary, sortOrder: image.sortOrder },
      ...context,
    });
    if (image.isPrimary) {
      await this.audit.record({
        actorUserId,
        action: 'product.primary_image_changed',
        entityType: 'product_image',
        entityId: image.id,
        metadata: { productId },
        ...context,
      });
    }
    return { ...image, url: stored.url };
  }

  async removeImage(
    productId: string,
    imageId: string,
    actorUserId: string,
    context: RequestContext,
  ) {
    const deleted = await this.repository.removeImage(productId, imageId);
    if (deleted?.storageKey) {
      try {
        await this.storage.deleteObject(deleted.storageKey);
      } catch {
        this.logger.warn(`Storage cleanup failed after removing product image ${imageId}`);
      }
    }
    await this.audit.record({
      actorUserId,
      action: 'product.image_removed',
      entityType: 'product_image',
      entityId: imageId,
      metadata: { productId },
      ...context,
    });
    return { success: true };
  }

  async setPrimaryImage(
    productId: string,
    imageId: string,
    actorUserId: string,
    context: RequestContext,
  ) {
    const image = await this.repository.setPrimaryImage(productId, imageId);
    await this.audit.record({
      actorUserId,
      action: 'product.primary_image_changed',
      entityType: 'product_image',
      entityId: image.id,
      metadata: { productId },
      ...context,
    });
    return image;
  }

  async reorderImages(
    productId: string,
    dto: ReorderProductImagesDto,
    actorUserId: string,
    context: RequestContext,
  ) {
    const images = await this.repository.reorderImages(productId, dto);
    await this.audit.record({
      actorUserId,
      action: 'product.images_reordered',
      entityType: 'product',
      entityId: productId,
      metadata: { imageIds: dto.imageIds },
      ...context,
    });
    return images;
  }
}
