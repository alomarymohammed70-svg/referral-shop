import { createHash, createHmac, randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export const STORAGE_HTTP_TRANSPORT = 'STORAGE_HTTP_TRANSPORT';
export const DEFAULT_IMAGE_MAX_BYTES = 5 * 1024 * 1024; // 5 MiB

export type AllowedImageMime = 'image/jpeg' | 'image/png' | 'image/webp';
export type AllowedImageExtension = 'jpg' | 'png' | 'webp';

export interface ValidatedImage {
  contentType: AllowedImageMime;
  extension: AllowedImageExtension;
  sizeBytes: number;
}

export interface PutObjectInput {
  key: string;
  body: Buffer;
  contentType: AllowedImageMime;
}

export interface PutProductImageInput {
  productId: string;
  buffer: Buffer;
  mimeType?: string | undefined;
  originalFilename?: string | undefined;
}

export interface StoredProductImage {
  storageKey: string;
  url: string;
  contentType: AllowedImageMime;
  sizeBytes: number;
}

export interface ObjectStorageBackend {
  putObject(input: PutObjectInput): Promise<void>;
  deleteObject(key: string): Promise<void>;
  assertReady(): Promise<void>;
  getReadUrl(key: string): string;
}

export interface ProductImageStorage {
  assertKeyAvailable(storageKey: string): Promise<void>;
  putProductImage(input: PutProductImageInput): Promise<StoredProductImage>;
  deleteObject(storageKey: string): Promise<void>;
  getPublicUrl(storageKey: string): string;
}

export type StorageHttpTransport = (
  url: string,
  init: {
    method: 'PUT' | 'DELETE' | 'HEAD';
    headers: Record<string, string>;
    body?: Buffer | undefined;
    signal?: AbortSignal | undefined;
  },
) => Promise<{ ok: boolean; status: number }>;

const SAFE_SEGMENT_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/;

export function validateStorageKey(rawKey: string): string {
  const key = rawKey.trim();
  if (!key || key.length > 1024) {
    throw new BadRequestException('Invalid storage key');
  }
  if (
    key.includes('\0') ||
    key.includes('\\') ||
    key.includes('?') ||
    key.includes('#') ||
    key.includes('://') ||
    key.startsWith('/') ||
    key.endsWith('/') ||
    key.includes('//')
  ) {
    throw new BadRequestException('Invalid storage key');
  }
  // Reject control characters (ASCII 0x00-0x1F, 0x7F)
  for (let i = 0; i < key.length; i++) {
    const code = key.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) {
      throw new BadRequestException('Invalid storage key');
    }
  }
  const segments = key.split('/');
  if (segments.length < 2) {
    throw new BadRequestException('Invalid storage key');
  }
  for (const segment of segments) {
    if (!segment || segment === '.' || segment === '..' || !SAFE_SEGMENT_RE.test(segment)) {
      throw new BadRequestException('Invalid storage key');
    }
  }
  return key;
}

export function detectImageTypeFromBytes(buffer: Buffer): {
  contentType: AllowedImageMime;
  extension: AllowedImageExtension;
} | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { contentType: 'image/jpeg', extension: 'jpg' };
  }
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { contentType: 'image/png', extension: 'png' };
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { contentType: 'image/webp', extension: 'webp' };
  }
  return null;
}

export function validateImageBuffer(
  input: { buffer: Buffer; mimeType?: string | undefined },
  maxBytes = DEFAULT_IMAGE_MAX_BYTES,
): ValidatedImage {
  if (!Buffer.isBuffer(input.buffer) || input.buffer.length === 0) {
    throw new BadRequestException('Image file is empty');
  }
  if (input.buffer.length > maxBytes) {
    throw new BadRequestException(`Image exceeds maximum allowed size of ${maxBytes} bytes`);
  }
  const detected = detectImageTypeFromBytes(input.buffer);
  if (!detected) {
    throw new BadRequestException('Unsupported or invalid image format');
  }
  if (input.mimeType) {
    const normalized = input.mimeType.trim().toLowerCase().split(';')[0]?.trim();
    const expected = detected.contentType;
    const isJpgAlias = expected === 'image/jpeg' && normalized === 'image/jpg';
    if (normalized !== expected && !isJpgAlias) {
      throw new BadRequestException('Image MIME type does not match file content');
    }
  }
  return {
    contentType: detected.contentType,
    extension: detected.extension,
    sizeBytes: input.buffer.length,
  };
}

export function generateProductImageKey(
  productId: string,
  extension: AllowedImageExtension,
): string {
  const cleanId = productId.trim();
  if (!cleanId || !SAFE_SEGMENT_RE.test(cleanId) || cleanId === '.' || cleanId === '..') {
    throw new BadRequestException('Invalid product identifier for storage key');
  }
  return validateStorageKey(`products/${cleanId}/${randomUUID()}.${extension}`);
}

export class LocalObjectStorage implements ObjectStorageBackend {
  private readonly rootDir: string;
  private readonly publicBaseUrl: string | undefined;

  constructor(options: { rootDir?: string | undefined; publicBaseUrl?: string | undefined } = {}) {
    this.rootDir = path.resolve(options.rootDir ?? path.join(process.cwd(), '.local-storage'));
    this.publicBaseUrl = options.publicBaseUrl?.replace(/\/+$/, '');
  }

  private resolveSafePath(rawKey: string): string {
    const safeKey = validateStorageKey(rawKey);
    const resolved = path.resolve(this.rootDir, safeKey);
    const relative = path.relative(this.rootDir, resolved);
    if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
      throw new BadRequestException('Invalid storage key');
    }
    return resolved;
  }

  async assertReady(): Promise<void> {
    try {
      await fs.mkdir(this.rootDir, { recursive: true });
    } catch {
      throw new ServiceUnavailableException('Local image storage is unavailable');
    }
  }

  async putObject(input: PutObjectInput): Promise<void> {
    const targetPath = this.resolveSafePath(input.key);
    try {
      await fs.mkdir(path.dirname(targetPath), { recursive: true });
      await fs.writeFile(targetPath, input.body, { flag: 'wx', mode: 0o640 });
    } catch {
      throw new ServiceUnavailableException('Failed to store product image');
    }
  }

  async deleteObject(key: string): Promise<void> {
    const targetPath = this.resolveSafePath(key);
    try {
      await fs.unlink(targetPath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException)?.code === 'ENOENT') {
        return;
      }
      throw new ServiceUnavailableException('Failed to delete product image');
    }
  }

  getReadUrl(key: string): string {
    const safeKey = validateStorageKey(key);
    return this.publicBaseUrl ? `${this.publicBaseUrl}/${safeKey}` : `/media/${safeKey}`;
  }
}

export interface ProductionStorageConfig {
  nodeEnv: string;
  bucket?: string | undefined;
  endpoint?: string | undefined;
  region: string;
  accessKey?: string | undefined;
  secretKey?: string | undefined;
  publicBaseUrl?: string | undefined;
  timeoutMs: number;
}

export class ProductionObjectStorage implements ObjectStorageBackend {
  private readonly logger = new Logger(ProductionObjectStorage.name);
  private readonly transport: StorageHttpTransport;

  constructor(
    private readonly config: ProductionStorageConfig,
    transport?: StorageHttpTransport,
  ) {
    this.transport =
      transport ??
      (async (url, init) => {
        const fetchInit: RequestInit = {
          method: init.method,
          headers: init.headers,
        };
        if (init.body) {
          fetchInit.body = new Uint8Array(init.body);
        }
        if (init.signal) {
          fetchInit.signal = init.signal;
        }
        const response = await fetch(url, fetchInit);
        return { ok: response.ok, status: response.status };
      });
  }

  private getValidatedConfig(): {
    bucket: string;
    endpointUrl: URL;
    region: string;
    accessKey: string;
    secretKey: string;
    publicBaseUrl?: string | undefined;
    timeoutMs: number;
  } {
    const { bucket, endpoint, region, accessKey, secretKey, publicBaseUrl, timeoutMs, nodeEnv } =
      this.config;
    if (!bucket || !endpoint || !accessKey || !secretKey) {
      throw new ServiceUnavailableException('Object storage provider is not configured');
    }
    let endpointUrl: URL;
    try {
      endpointUrl = new URL(endpoint);
    } catch {
      throw new ServiceUnavailableException('Object storage endpoint is invalid');
    }
    if (nodeEnv === 'production' && endpointUrl.protocol !== 'https:') {
      throw new ServiceUnavailableException('Object storage endpoint must use HTTPS in production');
    }
    if (publicBaseUrl) {
      let parsedPublic: URL;
      try {
        parsedPublic = new URL(publicBaseUrl);
      } catch {
        throw new ServiceUnavailableException('Object storage public base URL is invalid');
      }
      if (nodeEnv === 'production' && parsedPublic.protocol !== 'https:') {
        throw new ServiceUnavailableException(
          'Object storage public base URL must use HTTPS in production',
        );
      }
    }
    return {
      bucket: bucket.trim(),
      endpointUrl,
      region: region.trim() || 'us-east-1',
      accessKey,
      secretKey,
      publicBaseUrl: publicBaseUrl?.replace(/\/+$/, ''),
      timeoutMs,
    };
  }

  async assertReady(): Promise<void> {
    this.getValidatedConfig();
  }

  async putObject(input: PutObjectInput): Promise<void> {
    const safeKey = validateStorageKey(input.key);
    await this.sendSignedRequest('PUT', safeKey, input.body, input.contentType);
  }

  async deleteObject(key: string): Promise<void> {
    const safeKey = validateStorageKey(key);
    await this.sendSignedRequest('DELETE', safeKey);
  }

  getReadUrl(key: string): string {
    const safeKey = validateStorageKey(key);
    const cfg = this.getValidatedConfig();
    if (cfg.publicBaseUrl) {
      return `${cfg.publicBaseUrl}/${safeKey}`;
    }
    const base = cfg.endpointUrl.toString().replace(/\/+$/, '');
    return `${base}/${cfg.bucket}/${safeKey}`;
  }

  private async sendSignedRequest(
    method: 'PUT' | 'DELETE' | 'HEAD',
    safeKey: string,
    body?: Buffer,
    contentType?: string,
  ): Promise<void> {
    const cfg = this.getValidatedConfig();
    const basePath = cfg.endpointUrl.pathname.replace(/\/+$/, '');
    const objectPath = `${basePath}/${cfg.bucket}/${safeKey}`;
    const targetUrl = new URL(cfg.endpointUrl.origin);
    targetUrl.pathname = objectPath;

    const now = new Date();
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
    const dateStamp = amzDate.slice(0, 8);
    const payloadHash = sha256Hex(body ?? Buffer.alloc(0));

    const headers: Record<string, string> = {
      host: cfg.endpointUrl.host,
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate,
    };
    if (contentType) {
      headers['content-type'] = contentType;
    }

    const signedHeaderKeys = Object.keys(headers).sort();
    const canonicalHeaders = signedHeaderKeys.map((k) => `${k}:${headers[k]}\n`).join('');
    const signedHeaders = signedHeaderKeys.join(';');
    const canonicalRequest = [
      method,
      objectPath,
      '',
      canonicalHeaders,
      signedHeaders,
      payloadHash,
    ].join('\n');

    const credentialScope = `${dateStamp}/${cfg.region}/s3/aws4_request`;
    const stringToSign = [
      'AWS4-HMAC-SHA256',
      amzDate,
      credentialScope,
      sha256Hex(Buffer.from(canonicalRequest, 'utf8')),
    ].join('\n');

    const signingKey = deriveSigningKey(cfg.secretKey, dateStamp, cfg.region, 's3');
    const signature = createHmac('sha256', signingKey).update(stringToSign).digest('hex');

    headers.authorization = `AWS4-HMAC-SHA256 Credential=${cfg.accessKey}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), cfg.timeoutMs);
    try {
      const response = await this.transport(targetUrl.toString(), {
        method,
        headers,
        body,
        signal: controller.signal,
      });
      if (!response.ok) {
        this.logger.warn(`Object storage ${method} failed with status ${response.status}`);
        throw new ServiceUnavailableException('Object storage operation failed');
      }
    } catch (error) {
      if (error instanceof ServiceUnavailableException) {
        throw error;
      }
      const isTimeout = error instanceof Error && error.name === 'AbortError';
      this.logger.warn(
        isTimeout ? `Object storage ${method} timed out` : `Object storage ${method} failed`,
      );
      throw new ServiceUnavailableException('Object storage operation failed');
    } finally {
      clearTimeout(timer);
    }
  }
}

function sha256Hex(data: Buffer): string {
  return createHash('sha256').update(data).digest('hex');
}

function deriveSigningKey(
  secretKey: string,
  dateStamp: string,
  region: string,
  service: string,
): Buffer {
  const kDate = createHmac('sha256', `AWS4${secretKey}`).update(dateStamp).digest();
  const kRegion = createHmac('sha256', kDate).update(region).digest();
  const kService = createHmac('sha256', kRegion).update(service).digest();
  return createHmac('sha256', kService).update('aws4_request').digest();
}

@Injectable()
export class ProductStorageService implements ProductImageStorage {
  private readonly backend: ObjectStorageBackend;
  private readonly maxBytes: number;
  private readonly nodeEnv: string;
  private readonly providerMode: 'local' | 's3';

  constructor(
    @Optional() config?: ConfigService,
    @Optional() @Inject(STORAGE_HTTP_TRANSPORT) transport?: StorageHttpTransport,
  ) {
    this.nodeEnv = config?.get<string>('NODE_ENV', 'development') ?? process.env.NODE_ENV ?? 'development';
    const configuredProvider = config?.get<'local' | 's3'>('STORAGE_PROVIDER');
    this.maxBytes = config?.get<number>('IMAGE_MAX_BYTES', DEFAULT_IMAGE_MAX_BYTES) ?? DEFAULT_IMAGE_MAX_BYTES;

    if (this.nodeEnv === 'production') {
      if (configuredProvider === 'local') {
        throw new ServiceUnavailableException('Local image storage is forbidden in production');
      }
      this.providerMode = 's3';
    } else {
      this.providerMode = configuredProvider === 's3' ? 's3' : 'local';
    }

    if (this.providerMode === 's3') {
      this.backend = new ProductionObjectStorage(
        {
          nodeEnv: this.nodeEnv,
          bucket: config?.get<string>('STORAGE_BUCKET'),
          endpoint: config?.get<string>('STORAGE_ENDPOINT'),
          region: config?.get<string>('STORAGE_REGION', 'us-east-1') ?? 'us-east-1',
          accessKey: config?.get<string>('STORAGE_ACCESS_KEY'),
          secretKey: config?.get<string>('STORAGE_SECRET_KEY'),
          publicBaseUrl: config?.get<string>('STORAGE_PUBLIC_BASE_URL'),
          timeoutMs: config?.get<number>('STORAGE_TIMEOUT_MS', 5000) ?? 5000,
        },
        transport,
      );
    } else {
      this.backend = new LocalObjectStorage({
        rootDir: config?.get<string>('STORAGE_LOCAL_DIR'),
        publicBaseUrl: config?.get<string>('STORAGE_PUBLIC_BASE_URL'),
      });
    }
  }

  async assertKeyAvailable(storageKey: string): Promise<void> {
    validateStorageKey(storageKey);
    await this.backend.assertReady();
  }

  async putProductImage(input: PutProductImageInput): Promise<StoredProductImage> {
    const validated = validateImageBuffer(
      { buffer: input.buffer, mimeType: input.mimeType },
      this.maxBytes,
    );
    const storageKey = generateProductImageKey(input.productId, validated.extension);
    await this.backend.putObject({
      key: storageKey,
      body: input.buffer,
      contentType: validated.contentType,
    });
    return {
      storageKey,
      url: this.backend.getReadUrl(storageKey),
      contentType: validated.contentType,
      sizeBytes: validated.sizeBytes,
    };
  }

  async deleteObject(storageKey: string): Promise<void> {
    const safeKey = validateStorageKey(storageKey);
    await this.backend.deleteObject(safeKey);
  }

  getPublicUrl(storageKey: string): string {
    return this.backend.getReadUrl(storageKey);
  }
}
