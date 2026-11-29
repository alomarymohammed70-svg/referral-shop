import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  PayloadTooLargeException,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { FastifyRequest } from 'fastify';
import { Roles } from '../auth/roles.decorator.js';
import { RolesGuard } from '../auth/roles.guard.js';
import { SessionGuard, type AuthenticatedRequest } from '../auth/session.guard.js';
import {
  AddProductImageDto,
  CreateProductDto,
  CreatePriceDto,
  ReorderProductImagesDto,
  UpdateProductDto,
} from './product.dto.js';
import { ProductService } from './product.service.js';

const productRoles = ['product_manager', 'system_manager', 'system_owner'] as const;

@ApiTags('products')
@Controller('products')
export class ProductPublicController {
  constructor(private readonly products: ProductService) {}

  @Get()
  @ApiOperation({ summary: 'List publicly available products' })
  list(@Query('limit') limit?: string, @Query('offset') offset?: string) {
    return this.products.listPublic(Number(limit), Number(offset));
  }

  @Get(':id')
  @ApiOperation({ summary: 'Read a publicly available product' })
  get(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.products.getPublic(id);
  }
}

@ApiTags('admin-products')
@ApiCookieAuth()
@Controller('admin/products')
@UseGuards(SessionGuard, RolesGuard)
@Roles(...productRoles)
export class ProductAdminController {
  constructor(private readonly products: ProductService) {}

  @Get()
  @ApiOperation({ summary: 'List all products for administrators' })
  list(@Query('limit') limit?: string, @Query('offset') offset?: string) {
    return this.products.listAdminPaged(Number(limit), Number(offset));
  }

  @Post()
  @ApiOperation({ summary: 'Create a product' })
  create(@Req() request: AuthenticatedRequest, @Body() dto: CreateProductDto) {
    return this.products.create(dto, request.user!.id, context(request));
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update product fields and state' })
  update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() request: AuthenticatedRequest,
    @Body() dto: UpdateProductDto,
  ) {
    return this.products.update(id, dto, request.user!.id, context(request));
  }

  @Post(':id/prices')
  @ApiOperation({ summary: 'Create a new immutable YER price version' })
  createPrice(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() request: AuthenticatedRequest,
    @Body() dto: CreatePriceDto,
  ) {
    return this.products.createPrice(id, dto, request.user!.id, context(request));
  }

  @Post(':id/images')
  @ApiOperation({ summary: 'Add a product image by storage key' })
  addImage(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() request: AuthenticatedRequest,
    @Body() dto: AddProductImageDto,
  ) {
    return this.products.addImage(id, dto, request.user!.id, context(request));
  }

  @Post(':id/images/upload')
  @ApiOperation({ summary: 'Upload and attach a product image via multipart/form-data' })
  async uploadImage(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    const multipartReq = request as AuthenticatedRequest & {
      isMultipart?: () => boolean;
      file?: () => Promise<
        | {
            filename?: string;
            mimetype?: string;
            file?: { truncated?: boolean };
            fields?: Record<string, { value?: unknown } | undefined>;
            toBuffer: () => Promise<Buffer>;
          }
        | undefined
      >;
    };
    if (typeof multipartReq.isMultipart !== 'function' || !multipartReq.isMultipart()) {
      throw new BadRequestException('Multipart form-data request is required');
    }
    let part;
    let buffer: Buffer;
    try {
      part = await multipartReq.file?.();
      if (!part) {
        throw new BadRequestException('Image file is required');
      }
      buffer = await part.toBuffer();
    } catch (error) {
      const errObj = error as { statusCode?: number; code?: string } | null;
      if (errObj?.statusCode === 413 || errObj?.code === 'FST_REQ_FILE_TOO_LARGE') {
        throw new PayloadTooLargeException('Image exceeds maximum allowed size of 5 MiB');
      }
      throw error;
    }
    if (part.file?.truncated) {
      throw new PayloadTooLargeException('Image exceeds maximum allowed size of 5 MiB');
    }
    const rawIsPrimary = readFieldValue(part.fields, 'isPrimary');
    const isPrimary =
      rawIsPrimary === 'true' || rawIsPrimary === true
        ? true
        : rawIsPrimary === 'false' || rawIsPrimary === false
          ? false
          : undefined;
    const rawSortOrder = readFieldValue(part.fields, 'sortOrder');
    let sortOrder: number | undefined;
    if (rawSortOrder !== undefined && rawSortOrder !== '') {
      const parsed = Number(rawSortOrder);
      if (!Number.isInteger(parsed) || parsed < 0) {
        throw new BadRequestException('sortOrder must be a non-negative integer');
      }
      sortOrder = parsed;
    }

    return this.products.uploadAndAddImage(
      id,
      {
        buffer,
        mimeType: part.mimetype,
        originalFilename: part.filename,
        ...(isPrimary !== undefined ? { isPrimary } : {}),
        ...(sortOrder !== undefined ? { sortOrder } : {}),
      },
      request.user!.id,
      context(request),
    );
  }

  @Delete(':id/images/:imageId')
  @ApiOperation({ summary: 'Remove a product image' })
  removeImage(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('imageId', new ParseUUIDPipe()) imageId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.products.removeImage(id, imageId, request.user!.id, context(request));
  }

  @Post(':id/images/:imageId/primary')
  @ApiOperation({ summary: 'Set the primary product image' })
  setPrimary(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('imageId', new ParseUUIDPipe()) imageId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.products.setPrimaryImage(id, imageId, request.user!.id, context(request));
  }

  @Patch(':id/images/reorder')
  @ApiOperation({ summary: 'Reorder every product image' })
  reorder(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() request: AuthenticatedRequest,
    @Body() dto: ReorderProductImagesDto,
  ) {
    return this.products.reorderImages(id, dto, request.user!.id, context(request));
  }
}

function context(request: FastifyRequest) {
  return {
    ipAddress: request.ip,
    userAgent: request.headers['user-agent'],
    requestId: request.id,
  };
}

function readFieldValue(
  fields: Record<string, unknown> | undefined,
  name: string,
): unknown {
  const entry = fields?.[name];
  const single = Array.isArray(entry) ? entry[0] : entry;
  if (single && typeof single === 'object' && 'value' in single) {
    return (single as { value?: unknown }).value;
  }
  return undefined;
}
