import 'reflect-metadata';
import { ConflictException, Module } from '@nestjs/common';
import { NestFactory, Reflector } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import multipart from '@fastify/multipart';
import { describe, expect, it, vi } from 'vitest';
import { AuditService } from '../src/audit/audit.service.js';
import { AuthRepository } from '../src/auth/auth.repository.js';
import { RolesGuard } from '../src/auth/roles.guard.js';
import { SessionGuard } from '../src/auth/session.guard.js';
import { SessionService } from '../src/auth/session.service.js';
import { HttpErrorFilter } from '../src/common/http-error.filter.js';
import { createGlobalValidationPipe } from '../src/common/validation.pipe.js';
import {
  ProductAdminController,
  ProductPublicController,
} from '../src/products/product.controller.js';
import { ProductRepository } from '../src/products/product.repository.js';
import {
  DEFAULT_IMAGE_MAX_BYTES,
  LocalObjectStorage,
  PRODUCT_IMAGE_STORAGE,
  ProductStorageService,
} from '../src/products/product-storage.js';
import { ProductService } from '../src/products/product.service.js';

const validProductId = '11111111-1111-4111-8111-111111111111';
const validImageId = '22222222-2222-4222-8222-222222222222';
const jpegBytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);

function makeArchivedProduct() {
  return {
    id: validProductId,
    name: 'Archived Product',
    description: null,
    availabilityStatus: 'unavailable' as const,
    status: 'archived' as const,
    createdBy: 'owner-1',
    updatedBy: 'owner-1',
    createdAt: new Date(),
    updatedAt: new Date(),
    images: [],
    currentPrice: null,
  };
}

describe('P1-6 Product Images & Archive (Unit + HTTP)', () => {
  it('enforces archive immutability across all mutations and audits archiving', async () => {
    const archived = makeArchivedProduct();
    const active = { ...archived, status: 'active' as const };
    const repository = {
      findById: vi.fn(async () => archived),
      updateProduct: vi.fn(async () => archived),
      createPriceVersion: vi.fn(),
      addImage: vi.fn(),
      removeImage: vi.fn(),
      setPrimaryImage: vi.fn(),
      reorderImages: vi.fn(),
    };
    const audit = { record: vi.fn().mockResolvedValue(undefined) };
    const storage = {
      assertKeyAvailable: vi.fn(),
      putProductImage: vi.fn(),
      deleteObject: vi.fn(),
      getPublicUrl: vi.fn((k: string) => `https://cdn.example.com/${k}`),
    };
    const service = new ProductService(repository as any, audit as any, storage as any);
    const ctx = { ipAddress: '127.0.0.1', userAgent: 'vitest', requestId: 'req-1' };

    await expect(
      service.update(validProductId, { name: 'New' }, 'owner-1', ctx),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(
      service.update(validProductId, { status: 'active' }, 'owner-1', ctx),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(
      service.createPrice(validProductId, { amount: '100.00', currency: 'YER' }, 'owner-1', ctx),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(
      service.addImage(validProductId, { storageKey: 'products/p1/a.jpg' }, 'owner-1', ctx),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(
      service.uploadAndAddImage(validProductId, { buffer: jpegBytes }, 'owner-1', ctx),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(
      service.removeImage(validProductId, validImageId, 'owner-1', ctx),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(
      service.setPrimaryImage(validProductId, validImageId, 'owner-1', ctx),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(
      service.reorderImages(validProductId, { imageIds: [validImageId] }, 'owner-1', ctx),
    ).rejects.toBeInstanceOf(ConflictException);

    // Archiving an active product succeeds and records product.archived
    repository.findById.mockResolvedValueOnce(active);
    await service.update(validProductId, { status: 'archived' }, 'owner-1', ctx);
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'product.archived', entityId: validProductId }),
    );
  });

  it('handles multipart upload HTTP 201, invalid UUID 400, unauthorized 403, malformed 400, and >5MiB rejection', async () => {
    let currentUser = {
      id: 'pm-1',
      phoneNumberE164: '+967700000001',
      phoneVerifiedAt: new Date(),
      status: 'active',
      referralCode: 'PM1',
      referredByUserId: null,
      roles: ['product_manager'],
    };

    const activeProduct = {
      ...makeArchivedProduct(),
      status: 'active' as const,
      availabilityStatus: 'available' as const,
    };

    const repository = {
      listPublic: vi.fn(async () => [activeProduct]),
      listAdmin: vi.fn(async () => [activeProduct]),
      findPublicById: vi.fn(async () => activeProduct),
      findById: vi.fn(async () => activeProduct),
      addImage: vi.fn(async (_pid: string, dto: any) => ({
        id: validImageId,
        productId: validProductId,
        storageKey: dto.storageKey,
        isPrimary: dto.isPrimary ?? false,
        sortOrder: dto.sortOrder ?? 0,
        createdAt: new Date(),
      })),
    };
    const storage = new ProductStorageService({
      get: (key: string, fallback?: unknown) => {
        if (key === 'NODE_ENV') return 'test';
        if (key === 'STORAGE_PROVIDER') return 'local';
        if (key === 'STORAGE_PUBLIC_BASE_URL') return 'https://cdn.example.com';
        return fallback;
      },
    } as any);
    const service = new ProductService(
      repository as any,
      { record: vi.fn().mockResolvedValue(undefined) } as any,
      storage,
    );

    Reflect.defineMetadata('design:paramtypes', [ProductService], ProductAdminController);
    Reflect.defineMetadata('design:paramtypes', [ProductService], ProductPublicController);
    Reflect.defineMetadata('design:paramtypes', [SessionService], SessionGuard);
    Reflect.defineMetadata('design:paramtypes', [Reflector, AuthRepository], RolesGuard);

    @Module({
      controllers: [ProductPublicController, ProductAdminController],
      providers: [
        { provide: ProductService, useValue: service },
        { provide: Reflector, useValue: new Reflector() },
        { provide: AuthRepository, useValue: {} },
        {
          provide: SessionService,
          useValue: {
            getCookieName: () => 'webdev_app_session',
            resolve: async () => currentUser,
          },
        },
        SessionGuard,
        RolesGuard,
      ],
    })
    class TestProductModule {}

    const app: NestFastifyApplication = await NestFactory.create(
      TestProductModule,
      new FastifyAdapter({ logger: false }),
      { logger: false, abortOnError: false },
    );
    await app.register(multipart, {
      limits: { fileSize: DEFAULT_IMAGE_MAX_BYTES, files: 1 },
    });
    app.setGlobalPrefix('api');
    app.useGlobalPipes(createGlobalValidationPipe());
    app.useGlobalFilters(new HttpErrorFilter());
    await app.init();
    await app.getHttpAdapter().getInstance().ready();

    try {
      // 1. Valid multipart upload -> 201
      const boundary = '----VitestBoundary123';
      const body201 = Buffer.concat([
        Buffer.from(
          `--${boundary}\r\nContent-Disposition: form-data; name="isPrimary"\r\n\r\ntrue\r\n` +
            `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="pic.jpg"\r\nContent-Type: image/jpeg\r\n\r\n`,
        ),
        jpegBytes,
        Buffer.from(`\r\n--${boundary}--\r\n`),
      ]);
      const uploadRes = await app.inject({
        method: 'POST',
        url: `/api/admin/products/${validProductId}/images/upload`,
        headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
        payload: body201,
      });
      expect(uploadRes.statusCode).toBe(201);
      const uploadedJson = uploadRes.json();
      expect(uploadedJson.storageKey).toMatch(
        /^products\/11111111-1111-4111-8111-111111111111\/.+\.jpg$/,
      );
      expect(uploadedJson.url).toMatch(/^https:\/\/cdn\.example\.com\/products\//);

      await storage.deleteObject(uploadedJson.storageKey);

      // 2. Invalid UUID -> 400 (never 500)
      const invalidUuidRes = await app.inject({
        method: 'GET',
        url: '/api/products/not-a-uuid',
      });
      expect(invalidUuidRes.statusCode).toBe(400);

      const invalidAdminUuidRes = await app.inject({
        method: 'DELETE',
        url: `/api/admin/products/${validProductId}/images/bad-uuid`,
      });
      expect(invalidAdminUuidRes.statusCode).toBe(400);

      // 3. Non-multipart malformed request -> 400
      const nonMultipartRes = await app.inject({
        method: 'POST',
        url: `/api/admin/products/${validProductId}/images/upload`,
        headers: { 'content-type': 'application/json' },
        payload: JSON.stringify({}),
      });
      expect(nonMultipartRes.statusCode).toBe(400);

      // 4. Oversized file (> 5 MiB) -> rejected (400 or 413)
      const bigPayload = Buffer.concat([
        Buffer.from(
          `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="big.jpg"\r\nContent-Type: image/jpeg\r\n\r\n`,
        ),
        jpegBytes,
        Buffer.alloc(DEFAULT_IMAGE_MAX_BYTES + 1024, 0),
        Buffer.from(`\r\n--${boundary}--\r\n`),
      ]);
      const bigRes = await app.inject({
        method: 'POST',
        url: `/api/admin/products/${validProductId}/images/upload`,
        headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
        payload: bigPayload,
      });
      expect([400, 413]).toContain(bigRes.statusCode);

      // 5. Unauthorized role -> 403
      currentUser = { ...currentUser, roles: ['user'] };
      const unauthRes = await app.inject({
        method: 'POST',
        url: `/api/admin/products/${validProductId}/images/upload`,
        headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
        payload: body201,
      });
      expect(unauthRes.statusCode).toBe(403);
    } finally {
      await app.close();
    }
  });
});
