import { validate } from 'class-validator';
import { describe, expect, it, vi } from 'vitest';
import { RolesGuard } from '../src/auth/roles.guard.js';
import { CreatePriceDto, CreateProductDto, UpdateProductDto } from '../src/products/product.dto.js';
import { ProductService } from '../src/products/product.service.js';

const product = {
  id: 'product-1',
  name: 'Referral Product',
  description: 'Description',
  availabilityStatus: 'available' as const,
  status: 'active' as const,
  createdBy: 'owner-1',
  updatedBy: 'owner-1',
  createdAt: new Date(),
  updatedAt: new Date(),
};

function setup() {
  const repository: any = {
    listPublic: vi.fn(async () => [product]),
    listAdmin: vi.fn(async () => [product]),
    findById: vi.fn(async () => ({ ...product, images: [], currentPrice: null })),
    createProduct: vi.fn(async () => product),
    updateProduct: vi.fn(async () => product),
    createPriceVersion: vi.fn(async () => ({
      price: {
        id: 'price-1',
        productId: product.id,
        amount: '125.50',
        currency: 'YER',
        validFrom: new Date(),
        validTo: null,
        createdBy: 'owner-1',
        createdAt: new Date(),
      },
      closedPriceId: 'price-0',
    })),
    addImage: vi.fn(async () => ({
      id: 'image-1',
      productId: product.id,
      storageKey: 'products/p1.jpg',
      isPrimary: true,
      sortOrder: 0,
      createdAt: new Date(),
    })),
    removeImage: vi.fn(async () => undefined),
    setPrimaryImage: vi.fn(async () => ({
      id: 'image-2',
      productId: product.id,
      storageKey: 'products/p2.jpg',
      isPrimary: true,
      sortOrder: 1,
      createdAt: new Date(),
    })),
    reorderImages: vi.fn(async () => []),
  };
  const audit = { record: vi.fn(async () => undefined) };
  const storage = { assertKeyAvailable: vi.fn(async () => undefined) };
  return {
    service: new ProductService(repository, audit as any, storage as any),
    repository,
    audit,
    storage,
  };
}

describe('product service', () => {
  it('lists all products for administrators via repository', async () => {
    const { service, repository } = setup();
    const result = await service.listAdmin();
    expect(repository.listAdmin).toHaveBeenCalled();
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe(product.id);
  });

  it('creates a product with server-owned actor fields and audit event', async () => {
    const { service, repository, audit } = setup();
    await service.create(
      { name: ' Referral Product ', availabilityStatus: 'available' },
      'owner-1',
      {},
    );
    expect(repository.createProduct).toHaveBeenCalledWith(
      { name: ' Referral Product ', availabilityStatus: 'available' },
      'owner-1',
    );
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'product.created',
        entityId: product.id,
        actorUserId: 'owner-1',
      }),
    );
  });

  it('updates availability, pause and archive transitions with dedicated audit events', async () => {
    const { service, audit } = setup();
    await service.update(
      product.id,
      { availabilityStatus: 'unavailable', status: 'paused' },
      'manager-1',
      {},
    );
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'product.availability_changed' }),
    );
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'product.paused' }),
    );
  });

  it('creates a new price version and records the closed previous version', async () => {
    const { service, repository, audit } = setup();
    const result = await service.createPrice(
      product.id,
      { amount: '125.50', currency: 'YER' },
      'manager-1',
      {},
    );
    expect(result.currency).toBe('YER');
    expect(repository.createPriceVersion).toHaveBeenCalled();
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'product.price_closed' }),
    );
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'product.price_created' }),
    );
  });

  it('supports image add, primary change, removal and reorder operations', async () => {
    const { service, repository, audit, storage } = setup();
    await service.addImage(
      product.id,
      { storageKey: 'products/p1.jpg', isPrimary: true },
      'manager-1',
      {},
    );
    await service.setPrimaryImage(product.id, 'image-2', 'manager-1', {});
    await service.removeImage(product.id, 'image-1', 'manager-1', {});
    await service.reorderImages(product.id, { imageIds: ['image-2'] }, 'manager-1', {});
    expect(storage.assertKeyAvailable).toHaveBeenCalledWith('products/p1.jpg');
    expect(repository.setPrimaryImage).toHaveBeenCalledWith(product.id, 'image-2');
    expect(repository.removeImage).toHaveBeenCalledWith(product.id, 'image-1');
    expect(repository.reorderImages).toHaveBeenCalledWith(product.id, { imageIds: ['image-2'] });
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'product.image_added' }),
    );
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'product.primary_image_changed' }),
    );
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'product.image_removed' }),
    );
  });
});

describe('product DTO security boundaries', () => {
  it('rejects negative, floating-precision and non-YER price input', async () => {
    const negative = Object.assign(new CreatePriceDto(), { amount: '-1', currency: 'YER' });
    const precise = Object.assign(new CreatePriceDto(), { amount: '1.999', currency: 'YER' });
    const otherCurrency = Object.assign(new CreatePriceDto(), { amount: '1.00', currency: 'USD' });
    expect((await validate(negative)).length).toBeGreaterThan(0);
    expect((await validate(precise)).length).toBeGreaterThan(0);
    expect((await validate(otherCurrency)).length).toBeGreaterThan(0);
  });

  it('rejects client-owned audit and administrative fields', async () => {
    const dto = Object.assign(new CreateProductDto(), {
      name: 'Product',
      createdBy: 'attacker',
      updatedBy: 'attacker',
      role: 'system_owner',
    });
    const errors = await validate(dto, { whitelist: true, forbidNonWhitelisted: true });
    expect(errors.map((error) => error.property)).toEqual(
      expect.arrayContaining(['createdBy', 'updatedBy', 'role']),
    );
  });

  it('does not expose ownership fields in the public update DTO', () => {
    const allowed = Object.keys(new UpdateProductDto());
    expect(allowed).not.toContain('createdBy');
    expect(allowed).not.toContain('updatedBy');
    expect(allowed).not.toContain('role');
  });
});

describe('product RBAC', () => {
  it.each(['user', 'order_employee', 'finance_employee'])('rejects %s', async (role) => {
    const reflector = { getAllAndOverride: vi.fn(() => ['product_manager']) };
    const guard = new RolesGuard(reflector as any, {} as any);
    await expect(
      guard.canActivate({
        getHandler: () => 'handler',
        getClass: () => 'class',
        switchToHttp: () => ({ getRequest: () => ({ user: { roles: [role] } }) }),
      } as any),
    ).rejects.toThrow();
  });

  it.each(['product_manager', 'system_manager', 'system_owner'])('allows %s', async (role) => {
    const reflector = {
      getAllAndOverride: vi.fn(() => ['product_manager', 'system_manager', 'system_owner']),
    };
    const guard = new RolesGuard(reflector as any, {} as any);
    await expect(
      guard.canActivate({
        getHandler: () => 'handler',
        getClass: () => 'class',
        switchToHttp: () => ({ getRequest: () => ({ user: { roles: [role] } }) }),
      } as any),
    ).resolves.toBe(true);
  });
});
