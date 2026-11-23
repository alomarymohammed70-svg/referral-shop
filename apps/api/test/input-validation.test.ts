import 'reflect-metadata';
import { BadRequestException, Body, Controller, Module, Post } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import { describe, expect, it } from 'vitest';
import { AdjustmentDto, ReasonDto } from '../src/admin/admin.dto.js';
import { LoginDto, RegisterDto, RequestOtpDto } from '../src/auth/auth.dto.js';
import { HttpErrorFilter } from '../src/common/http-error.filter.js';
import {
  createGlobalValidationPipe,
  globalValidationPipeOptions,
} from '../src/common/validation.pipe.js';
import { CreateOrderDto, RejectOrderDto } from '../src/orders/order.dto.js';
import { CreatePriceDto, CreateProductDto, UpdateProductDto } from '../src/products/product.dto.js';
import { CreateWithdrawalDto, RejectWithdrawalDto } from '../src/withdrawals/withdrawal.dto.js';

describe('INP-001 — Strict Global Input Validation & Mass Assignment Protection', () => {
  const pipe = createGlobalValidationPipe();

  describe('Configuration options', () => {
    it('enforces whitelist and forbidNonWhitelisted flags', () => {
      expect(globalValidationPipeOptions.whitelist).toBe(true);
      expect(globalValidationPipeOptions.forbidNonWhitelisted).toBe(true);
      expect(globalValidationPipeOptions.transform).toBe(true);
      expect(globalValidationPipeOptions.forbidUnknownValues).toBe(true);
    });
  });

  describe('Test A — Unknown field rejection', () => {
    it('rejects RequestOtpDto with unknown properties', async () => {
      const payload = {
        phoneNumber: '+967771234567',
        extraField: 'not_allowed',
      };
      await expect(
        pipe.transform(payload, { type: 'body', metatype: RequestOtpDto, data: '' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects RegisterDto with unknown properties', async () => {
      const payload = {
        phoneNumber: '+967771234567',
        password: 'Password1234!',
        otp: '123456',
        unknownProperty: 'should_fail',
      };
      await expect(
        pipe.transform(payload, { type: 'body', metatype: RegisterDto, data: '' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects CreateOrderDto with unexpected top-level property', async () => {
      const payload = {
        items: [{ productId: 'prod-1', quantity: 2 }],
        notes: 'expedite shipment',
      };
      await expect(
        pipe.transform(payload, { type: 'body', metatype: CreateOrderDto, data: '' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects CreateOrderDto with unexpected nested item property', async () => {
      const payload = {
        items: [{ productId: 'prod-1', quantity: 2, discountRate: '0.5' }],
      };
      await expect(
        pipe.transform(payload, { type: 'body', metatype: CreateOrderDto, data: '' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects CreateProductDto with unexpected property', async () => {
      const payload = {
        name: 'New Product',
        extraMetadata: { color: 'blue' },
      };
      await expect(
        pipe.transform(payload, { type: 'body', metatype: CreateProductDto, data: '' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects CreateWithdrawalDto with unexpected property', async () => {
      const payload = {
        amount: '10000.00',
        method: 'BANK_TRANSFER',
        payoutDetails: { bank: 'Kuraimi' },
        feeOverride: '0.00',
      };
      await expect(
        pipe.transform(payload, { type: 'body', metatype: CreateWithdrawalDto, data: '' }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('Test B — Valid DTOs', () => {
    it('accepts valid RequestOtpDto', async () => {
      const payload = { phoneNumber: '+967771234567' };
      const result = await pipe.transform(payload, {
        type: 'body',
        metatype: RequestOtpDto,
        data: '',
      });
      expect(result).toBeInstanceOf(RequestOtpDto);
      expect(result.phoneNumber).toBe('+967771234567');
    });

    it('accepts valid RegisterDto with optional referralCode', async () => {
      const payload = {
        phoneNumber: '+967771234567',
        password: 'SuperSecret1234!',
        otp: '654321',
        referralCode: 'REF123456',
      };
      const result = await pipe.transform(payload, {
        type: 'body',
        metatype: RegisterDto,
        data: '',
      });
      expect(result).toBeInstanceOf(RegisterDto);
      expect(result.phoneNumber).toBe('+967771234567');
      expect(result.referralCode).toBe('REF123456');
    });

    it('accepts valid CreateOrderDto', async () => {
      const payload = {
        items: [{ productId: 'prod-1', quantity: 3 }],
      };
      const result = await pipe.transform(payload, {
        type: 'body',
        metatype: CreateOrderDto,
        data: '',
      });
      expect(result).toBeInstanceOf(CreateOrderDto);
      expect(result.items).toHaveLength(1);
      expect(result.items[0].quantity).toBe(3);
    });

    it('accepts valid CreateProductDto and CreatePriceDto', async () => {
      const prodPayload = { name: 'Valid Product', availabilityStatus: 'available' };
      const prodResult = await pipe.transform(prodPayload, {
        type: 'body',
        metatype: CreateProductDto,
        data: '',
      });
      expect(prodResult).toBeInstanceOf(CreateProductDto);
      expect(prodResult.name).toBe('Valid Product');

      const pricePayload = { amount: '12500.00', currency: 'YER' };
      const priceResult = await pipe.transform(pricePayload, {
        type: 'body',
        metatype: CreatePriceDto,
        data: '',
      });
      expect(priceResult).toBeInstanceOf(CreatePriceDto);
      expect(priceResult.amount).toBe('12500.00');
    });

    it('accepts valid CreateWithdrawalDto', async () => {
      const payload = {
        amount: '15000.00',
        method: 'E_WALLET',
        payoutDetails: { provider: 'Floosak', account: '777000111' },
      };
      const result = await pipe.transform(payload, {
        type: 'body',
        metatype: CreateWithdrawalDto,
        data: '',
      });
      expect(result).toBeInstanceOf(CreateWithdrawalDto);
      expect(result.amount).toBe('15000.00');
    });

    it('accepts valid AdjustmentDto', async () => {
      const payload = {
        userId: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
        amount: '5000.00',
        direction: 'CREDIT',
        reason: 'Authorized manual reconciliation credit',
      };
      const result = await pipe.transform(payload, {
        type: 'body',
        metatype: AdjustmentDto,
        data: '',
      });
      expect(result).toBeInstanceOf(AdjustmentDto);
      expect(result.amount).toBe('5000.00');
    });
  });

  describe('Test C — Sensitive field injection', () => {
    it('rejects role, is_admin, and status injection during registration', async () => {
      const tampered = {
        phoneNumber: '+967771234567',
        password: 'Password1234!',
        otp: '123456',
        role: 'system_owner',
        roles: ['system_owner'],
        is_admin: true,
        status: 'active',
      };

      try {
        await pipe.transform(tampered, { type: 'body', metatype: RegisterDto, data: '' });
        expect.unreachable('Should have thrown BadRequestException');
      } catch (err: any) {
        expect(err).toBeInstanceOf(BadRequestException);
        const response = err.getResponse();
        const message = Array.isArray(response.message) ? response.message.join(', ') : response.message;
        expect(message).toContain('property role should not exist');
        expect(message).toContain('property roles should not exist');
        expect(message).toContain('property is_admin should not exist');
        expect(message).toContain('property status should not exist');
      }
    });

    it('rejects client price, subtotal, total, commission, balance injection in orders', async () => {
      const tampered = {
        items: [{ productId: 'prod-1', quantity: 1 }],
        price: '1.00',
        subtotal: '1.00',
        total: '1.00',
        commission: '1000',
        balance: '50000',
      };

      try {
        await pipe.transform(tampered, { type: 'body', metatype: CreateOrderDto, data: '' });
        expect.unreachable('Should have thrown BadRequestException');
      } catch (err: any) {
        expect(err).toBeInstanceOf(BadRequestException);
        const response = err.getResponse();
        const message = Array.isArray(response.message) ? response.message.join(', ') : response.message;
        expect(message).toContain('property price should not exist');
        expect(message).toContain('property total should not exist');
        expect(message).toContain('property commission should not exist');
        expect(message).toContain('property balance should not exist');
      }
    });

    it('rejects audit/ownership injection in product creation and updates', async () => {
      const tampered = {
        name: 'Product Name',
        createdBy: 'attacker-id',
        updatedBy: 'attacker-id',
        role: 'system_owner',
      };

      try {
        await pipe.transform(tampered, { type: 'body', metatype: CreateProductDto, data: '' });
        expect.unreachable('Should have thrown BadRequestException');
      } catch (err: any) {
        expect(err).toBeInstanceOf(BadRequestException);
        const response = err.getResponse();
        const message = Array.isArray(response.message) ? response.message.join(', ') : response.message;
        expect(message).toContain('property createdBy should not exist');
        expect(message).toContain('property updatedBy should not exist');
        expect(message).toContain('property role should not exist');
      }
    });

    it('rejects userId, status, and approved_by injection in withdrawal creation', async () => {
      const tampered = {
        amount: '10000.00',
        method: 'BANK_TRANSFER',
        payoutDetails: { bank: 'Kuraimi' },
        userId: 'victim-id',
        status: 'APPROVED',
        approvedBy: 'attacker-id',
        net_amount: '999999.00',
      };

      try {
        await pipe.transform(tampered, { type: 'body', metatype: CreateWithdrawalDto, data: '' });
        expect.unreachable('Should have thrown BadRequestException');
      } catch (err: any) {
        expect(err).toBeInstanceOf(BadRequestException);
        const response = err.getResponse();
        const message = Array.isArray(response.message) ? response.message.join(', ') : response.message;
        expect(message).toContain('property userId should not exist');
        expect(message).toContain('property status should not exist');
        expect(message).toContain('property approvedBy should not exist');
        expect(message).toContain('property net_amount should not exist');
      }
    });
  });

  describe('Test E — Global behavior on Fastify HTTP stack', () => {
    @Controller('test-validation')
    class TestValidationController {
      @Post('register')
      register(@Body() dto: RegisterDto) {
        return { success: true, user: { phone: dto.phoneNumber } };
      }

      @Post('order')
      createOrder(@Body() dto: CreateOrderDto) {
        return { success: true, count: dto.items.length };
      }
    }
    Reflect.defineMetadata('design:paramtypes', [RegisterDto], TestValidationController.prototype, 'register');
    Reflect.defineMetadata('design:paramtypes', [CreateOrderDto], TestValidationController.prototype, 'createOrder');

    @Module({
      controllers: [TestValidationController],
    })
    class TestValidationModule {}

    let app: NestFastifyApplication;

    it('boots Fastify app with global validation pipe and filters', async () => {
      app = await NestFactory.create<NestFastifyApplication>(
        TestValidationModule,
        new FastifyAdapter({ logger: false }),
      );
      app.useGlobalPipes(createGlobalValidationPipe());
      app.useGlobalFilters(new HttpErrorFilter());
      await app.init();
      await app.getHttpAdapter().getInstance().ready();
    });

    it('HTTP POST returns 400 Bad Request when unknown field is passed', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/test-validation/register',
        payload: {
          phoneNumber: '+967771234567',
          password: 'ValidPassword123!',
          otp: '123456',
          maliciousRole: 'system_owner',
        },
      });

      expect(res.statusCode).toBe(400);
      const body = JSON.parse(res.payload);
      expect(body.error.statusCode).toBe(400);
      const messages = Array.isArray(body.error.message.message)
        ? body.error.message.message
        : [body.error.message];
      expect(messages.some((m: string) => m.includes('property maliciousRole should not exist'))).toBe(true);
    });

    it('HTTP POST returns 400 Bad Request when sensitive financial fields injected in order', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/test-validation/order',
        payload: {
          items: [{ productId: 'p1', quantity: 1 }],
          balance: '999999',
          total: '0.00',
        },
      });

      expect(res.statusCode).toBe(400);
      const body = JSON.parse(res.payload);
      expect(body.error.statusCode).toBe(400);
      const messages = Array.isArray(body.error.message.message)
        ? body.error.message.message
        : [body.error.message];
      expect(messages.some((m: string) => m.includes('property balance should not exist'))).toBe(true);
      expect(messages.some((m: string) => m.includes('property total should not exist'))).toBe(true);
    });

    it('HTTP POST returns 201 Created for valid payloads', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/test-validation/register',
        payload: {
          phoneNumber: '+967771234567',
          password: 'ValidPassword123!',
          otp: '123456',
        },
      });

      expect(res.statusCode).toBe(201);
      const body = JSON.parse(res.payload);
      expect(body.success).toBe(true);
      expect(body.user.phone).toBe('+967771234567');
    });

    it('closes the test Fastify app', async () => {
      await app.close();
    });
  });
});
