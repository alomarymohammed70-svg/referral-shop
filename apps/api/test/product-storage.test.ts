import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  BadRequestException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RolesGuard } from '../src/auth/roles.guard.js';
import { ProductAdminController } from '../src/products/product.controller.js';
import {
  LocalObjectStorage,
  ProductStorageService,
  ProductionObjectStorage,
  validateImageBuffer,
  validateStorageKey,
} from '../src/products/product-storage.js';
import { ProductService } from '../src/products/product.service.js';

const PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);
const JPEG_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
const WEBP_BYTES = Buffer.from([
  0x52, 0x49, 0x46, 0x46, 0x12, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
]);

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'referralshop-storage-'));
  tempDirs.push(dir);
  return dir;
}

function makeConfig(values: Record<string, unknown>): ConfigService {
  return {
    get: <T>(key: string, defaultValue?: T) =>
      (key in values ? values[key] : defaultValue) as T,
  } as ConfigService;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await fs.rm(dir, { recursive: true, force: true });
  }
});

describe('P0-5B — Product Image Storage & Security', () => {
  describe('Image validation & security', () => {
    it('accepts valid PNG, JPEG, and WebP magic bytes with matching MIME', () => {
      expect(validateImageBuffer({ buffer: PNG_BYTES, mimeType: 'image/png' })).toEqual({
        contentType: 'image/png',
        extension: 'png',
        sizeBytes: PNG_BYTES.length,
      });
      expect(validateImageBuffer({ buffer: JPEG_BYTES, mimeType: 'image/jpeg' })).toEqual({
        contentType: 'image/jpeg',
        extension: 'jpg',
        sizeBytes: JPEG_BYTES.length,
      });
      expect(validateImageBuffer({ buffer: WEBP_BYTES, mimeType: 'image/webp' })).toEqual({
        contentType: 'image/webp',
        extension: 'webp',
        sizeBytes: WEBP_BYTES.length,
      });
    });

    it('rejects invalid MIME types, SVG/HTML payloads, and MIME/content mismatches', () => {
      const svgBuffer = Buffer.from('<svg onload="alert(1)"></svg>', 'utf8');
      expect(() =>
        validateImageBuffer({ buffer: svgBuffer, mimeType: 'image/svg+xml' }),
      ).toThrow(BadRequestException);

      expect(() =>
        validateImageBuffer({ buffer: PNG_BYTES, mimeType: 'image/jpeg' }),
      ).toThrow(BadRequestException);

      expect(() =>
        validateImageBuffer({ buffer: Buffer.alloc(0), mimeType: 'image/png' }),
      ).toThrow(BadRequestException);
    });

    it('rejects oversized images', () => {
      const oversized = Buffer.concat([PNG_BYTES, Buffer.alloc(2048)]);
      expect(() =>
        validateImageBuffer({ buffer: oversized, mimeType: 'image/png' }, 1024),
      ).toThrow(BadRequestException);
    });

    it('rejects path traversal and malicious storage keys', () => {
      const maliciousKeys = [
        '../etc/passwd',
        'products/../../secret.jpg',
        'products\\p1\\evil.jpg',
        '/etc/passwd',
        'products/p1/file\0.jpg',
        'https://evil.example.com/x.jpg',
        'products//p1.jpg',
        'single-segment.jpg',
        '   ',
      ];
      for (const key of maliciousKeys) {
        expect(() => validateStorageKey(key)).toThrow(BadRequestException);
      }
    });

    it('ignores malicious client filenames and generates unpredictable unique keys', async () => {
      const dir = await makeTempDir();
      const storage = new ProductStorageService(
        makeConfig({ NODE_ENV: 'test', STORAGE_PROVIDER: 'local', STORAGE_LOCAL_DIR: dir }),
      );

      const first = await storage.putProductImage({
        productId: 'prod-1',
        buffer: PNG_BYTES,
        mimeType: 'image/png',
        originalFilename: '../../evil.php.exe',
      });
      const second = await storage.putProductImage({
        productId: 'prod-1',
        buffer: PNG_BYTES,
        mimeType: 'image/png',
        originalFilename: '../../evil.php.exe',
      });

      expect(first.storageKey).toMatch(/^products\/prod-1\/[0-9a-f-]+\.png$/);
      expect(second.storageKey).toMatch(/^products\/prod-1\/[0-9a-f-]+\.png$/);
      expect(first.storageKey).not.toBe(second.storageKey);
      expect(first.storageKey).not.toContain('evil');
      expect(first.storageKey).not.toContain('php');
      expect(first.url).toBe(`/media/${first.storageKey}`);
      expect(first.url).not.toContain(dir);
    });
  });

  describe('LocalObjectStorage', () => {
    it('stores, generates safe URLs, and idempotently deletes files without leaking paths', async () => {
      const dir = await makeTempDir();
      const backend = new LocalObjectStorage({
        rootDir: dir,
        publicBaseUrl: 'https://cdn.local.test/assets/',
      });
      await backend.assertReady();

      const key = 'products/p1/sample.png';
      await backend.putObject({ key, body: PNG_BYTES, contentType: 'image/png' });

      const diskPath = path.join(dir, key);
      const written = await fs.readFile(diskPath);
      expect(written.equals(PNG_BYTES)).toBe(true);
      expect(backend.getReadUrl(key)).toBe('https://cdn.local.test/assets/products/p1/sample.png');

      // Duplicate write to same key must not overwrite
      await expect(
        backend.putObject({ key, body: JPEG_BYTES, contentType: 'image/jpeg' }),
      ).rejects.toThrow(ServiceUnavailableException);

      await backend.deleteObject(key);
      await expect(fs.stat(diskPath)).rejects.toThrow();

      // Retry delete is idempotent
      await expect(backend.deleteObject(key)).resolves.toBeUndefined();
    });
  });

  describe('ProductionObjectStorage & config validation', () => {
    it('forbids local storage provider in production', () => {
      expect(
        () =>
          new ProductStorageService(
            makeConfig({ NODE_ENV: 'production', STORAGE_PROVIDER: 'local' }),
          ),
      ).toThrow(ServiceUnavailableException);
    });

    it('rejects missing S3 credentials and non-HTTPS endpoints in production', async () => {
      const unconfigured = new ProductStorageService(
        makeConfig({ NODE_ENV: 'production' }),
      );
      await expect(unconfigured.assertKeyAvailable('products/p1/img.png')).rejects.toThrow(
        ServiceUnavailableException,
      );

      const insecureEndpoint = new ProductionObjectStorage({
        nodeEnv: 'production',
        bucket: 'prod-bucket',
        endpoint: 'http://s3.insecure.internal',
        region: 'us-east-1',
        accessKey: 'ak_test',
        secretKey: 'sk_super_secret_do_not_leak',
        timeoutMs: 5000,
      });
      await expect(insecureEndpoint.assertReady()).rejects.toThrow(
        ServiceUnavailableException,
      );
    });

    it('signs S3-compatible requests, generates public URLs, and masks secrets on failure', async () => {
      const calls: Array<{ url: string; method: string; headers: Record<string, string> }> = [];
      const transport = vi.fn(async (url: string, init: any) => {
        calls.push({ url, method: init.method, headers: init.headers });
        return { ok: true, status: 200 };
      });

      const storage = new ProductStorageService(
        makeConfig({
          NODE_ENV: 'production',
          STORAGE_PROVIDER: 's3',
          STORAGE_BUCKET: 'shop-media',
          STORAGE_ENDPOINT: 'https://s3.example.com',
          STORAGE_REGION: 'eu-central-1',
          STORAGE_ACCESS_KEY: 'AKIA_TEST_KEY',
          STORAGE_SECRET_KEY: 'SUPER_SECRET_KEY_VALUE',
          STORAGE_PUBLIC_BASE_URL: 'https://cdn.example.com',
        }),
        transport,
      );

      const stored = await storage.putProductImage({
        productId: 'prod-99',
        buffer: JPEG_BYTES,
        mimeType: 'image/jpeg',
      });

      expect(calls).toHaveLength(1);
      expect(calls[0]!.method).toBe('PUT');
      expect(calls[0]!.url).toMatch(/^https:\/\/s3\.example\.com\/shop-media\/products\/prod-99\/.+\.jpg$/);
      expect(calls[0]!.headers.authorization).toContain('AWS4-HMAC-SHA256');
      expect(stored.url).toBe(`https://cdn.example.com/${stored.storageKey}`);

      // Failure must throw ServiceUnavailableException without leaking secretKey
      const failingStorage = new ProductStorageService(
        makeConfig({
          NODE_ENV: 'production',
          STORAGE_PROVIDER: 's3',
          STORAGE_BUCKET: 'shop-media',
          STORAGE_ENDPOINT: 'https://s3.example.com',
          STORAGE_REGION: 'eu-central-1',
          STORAGE_ACCESS_KEY: 'AKIA_TEST_KEY',
          STORAGE_SECRET_KEY: 'SUPER_SECRET_KEY_VALUE',
        }),
        async () => ({ ok: false, status: 503 }),
      );

      let caughtError: unknown;
      try {
        await failingStorage.putProductImage({
          productId: 'prod-99',
          buffer: PNG_BYTES,
          mimeType: 'image/png',
        });
      } catch (err) {
        caughtError = err;
      }
      expect(caughtError).toBeInstanceOf(ServiceUnavailableException);
      expect(String((caughtError as Error).message)).not.toContain('SUPER_SECRET_KEY_VALUE');
      expect(String((caughtError as Error).message)).not.toContain('AKIA_TEST_KEY');
    });
  });

  describe('Consistency, failure handling, and RBAC', () => {
    it('cleans up uploaded object when DB insert fails after upload', async () => {
      const dir = await makeTempDir();
      const storage = new ProductStorageService(
        makeConfig({ NODE_ENV: 'test', STORAGE_PROVIDER: 'local', STORAGE_LOCAL_DIR: dir }),
      );
      const deleteSpy = vi.spyOn(storage, 'deleteObject');

      const repository: any = {
        findById: vi.fn(async () => ({ id: 'prod-1' })),
        addImage: vi.fn(async () => {
          throw new Error('DB insert failed');
        }),
      };
      const audit = { record: vi.fn(async () => undefined) };
      const service = new ProductService(repository, audit as any, storage);

      await expect(
        service.uploadAndAddImage(
          'prod-1',
          { buffer: PNG_BYTES, mimeType: 'image/png', isPrimary: true },
          'manager-1',
          {},
        ),
      ).rejects.toThrow('DB insert failed');

      expect(deleteSpy).toHaveBeenCalledTimes(1);
      const deletedKey = deleteSpy.mock.calls[0]![0];
      await expect(fs.stat(path.join(dir, deletedKey))).rejects.toThrow();
      expect(audit.record).not.toHaveBeenCalled();
    });

    it('keeps DB consistent and does not fail request if storage delete fails after DB delete', async () => {
      const repository: any = {
        removeImage: vi.fn(async () => ({
          id: 'img-1',
          productId: 'prod-1',
          storageKey: 'products/prod-1/file.png',
          isPrimary: false,
          sortOrder: 0,
          createdAt: new Date(),
        })),
      };
      const storage: any = {
        deleteObject: vi.fn(async () => {
          throw new ServiceUnavailableException('Storage unreachable');
        }),
      };
      const audit = { record: vi.fn(async () => undefined) };
      const service = new ProductService(repository, audit as any, storage);

      const res = await service.removeImage('prod-1', 'img-1', 'manager-1', {});
      expect(res).toEqual({ success: true });
      expect(storage.deleteObject).toHaveBeenCalledWith('products/prod-1/file.png');
      expect(audit.record).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'product.image_removed', entityId: 'img-1' }),
      );
    });

    it('prevents deleting an image belonging to another product', async () => {
      const repository: any = {
        removeImage: vi.fn(async () => {
          throw new NotFoundException('Product image not found');
        }),
      };
      const storage = { deleteObject: vi.fn() };
      const audit = { record: vi.fn() };
      const service = new ProductService(repository, audit as any, storage as any);

      await expect(
        service.removeImage('other-product', 'img-1', 'manager-1', {}),
      ).rejects.toThrow(NotFoundException);
      expect(storage.deleteObject).not.toHaveBeenCalled();
    });

    it('enforces admin-only RBAC for product image upload/add and delete', async () => {
      const reflector = {
        getAllAndOverride: vi.fn(() => ['product_manager', 'system_manager', 'system_owner']),
      };
      const guard = new RolesGuard(reflector as any, {} as any);

      for (const role of ['user', 'order_employee', 'finance_employee']) {
        await expect(
          guard.canActivate({
            getHandler: () => ProductAdminController.prototype.addImage,
            getClass: () => ProductAdminController,
            switchToHttp: () => ({ getRequest: () => ({ user: { roles: [role] } }) }),
          } as any),
        ).rejects.toThrow();

        await expect(
          guard.canActivate({
            getHandler: () => ProductAdminController.prototype.removeImage,
            getClass: () => ProductAdminController,
            switchToHttp: () => ({ getRequest: () => ({ user: { roles: [role] } }) }),
          } as any),
        ).rejects.toThrow();
      }
    });
  });
});
