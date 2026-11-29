import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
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
  get(@Param('id') id: string) {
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
    @Param('id') id: string,
    @Req() request: AuthenticatedRequest,
    @Body() dto: UpdateProductDto,
  ) {
    return this.products.update(id, dto, request.user!.id, context(request));
  }

  @Post(':id/prices')
  @ApiOperation({ summary: 'Create a new immutable YER price version' })
  createPrice(
    @Param('id') id: string,
    @Req() request: AuthenticatedRequest,
    @Body() dto: CreatePriceDto,
  ) {
    return this.products.createPrice(id, dto, request.user!.id, context(request));
  }

  @Post(':id/images')
  @ApiOperation({ summary: 'Add a product image by storage key' })
  addImage(
    @Param('id') id: string,
    @Req() request: AuthenticatedRequest,
    @Body() dto: AddProductImageDto,
  ) {
    return this.products.addImage(id, dto, request.user!.id, context(request));
  }

  @Delete(':id/images/:imageId')
  @ApiOperation({ summary: 'Remove a product image' })
  removeImage(
    @Param('id') id: string,
    @Param('imageId') imageId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.products.removeImage(id, imageId, request.user!.id, context(request));
  }

  @Post(':id/images/:imageId/primary')
  @ApiOperation({ summary: 'Set the primary product image' })
  setPrimary(
    @Param('id') id: string,
    @Param('imageId') imageId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.products.setPrimaryImage(id, imageId, request.user!.id, context(request));
  }

  @Patch(':id/images/reorder')
  @ApiOperation({ summary: 'Reorder every product image' })
  reorder(
    @Param('id') id: string,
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
