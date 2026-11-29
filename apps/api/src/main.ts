import 'reflect-metadata';
import 'dotenv/config';
import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import cors from '@fastify/cors';
import cookie from '@fastify/cookie';
import helmet from '@fastify/helmet';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import { DEFAULT_IMAGE_MAX_BYTES } from './products/product-storage.js';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module.js';
import { createCorsOptions, resolveCorsOriginsForEnv } from './config/cors.js';
import { createCsrfOriginHook } from './config/csrf.js';
import { shouldEnableSwagger } from './config/env.js';
import { createRedisClient, verifyRedisStartup } from './config/redis.js';
import { HttpErrorFilter } from './common/http-error.filter.js';
import { createGlobalValidationPipe } from './common/validation.pipe.js';

async function bootstrap(): Promise<void> {
  const trustProxy = process.env.TRUST_PROXY === 'true';
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    new FastifyAdapter({ logger: false, trustProxy }),
  );
  const config = app.get(ConfigService);
  const env = config.get<string>('NODE_ENV', 'development');
  const redisUrl = config.get<string>('REDIS_URL');
  const redis = redisUrl ? createRedisClient(redisUrl) : undefined;
  try {
    await verifyRedisStartup(redis, env);
  } catch (error) {
    redis?.disconnect();
    throw error;
  }

  await app.register(helmet, { global: true });
  await app.register(cookie, { secret: config.getOrThrow<string>('SESSION_SECRET') });
  await app.register(multipart, {
    limits: {
      fileSize: DEFAULT_IMAGE_MAX_BYTES,
      files: 1,
    },
  });
  const resolvedCorsOrigins = resolveCorsOriginsForEnv(env, config.get<string>('CORS_ORIGINS'));
  await app.register(cors, createCorsOptions(resolvedCorsOrigins));
  app
    .getHttpAdapter()
    .getInstance()
    .addHook('onRequest', createCsrfOriginHook(resolvedCorsOrigins));
  await app.register(rateLimit, {
    max: config.get<number>('RATE_LIMIT_MAX', 100),
    timeWindow: config.get<number>('RATE_LIMIT_WINDOW_MS', 60_000),
    redis,
    skipOnError: false,
    nameSpace: 'referralshop:rl:global:',
  });

  app.setGlobalPrefix('api');
  app.useGlobalPipes(createGlobalValidationPipe());
  app.useGlobalFilters(new HttpErrorFilter());

  if (shouldEnableSwagger(env, config.get<string>('SWAGGER_ENABLED', 'false'))) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('Referral Shop API')
      .setDescription('Foundation API; business modules are introduced in later stages.')
      .setVersion('0.1.0')
      .build();
    SwaggerModule.setup('docs', app, SwaggerModule.createDocument(app, swaggerConfig));
  }

  app.enableShutdownHooks();
  app
    .getHttpAdapter()
    .getInstance()
    .addHook('onClose', async () => {
      redis?.disconnect();
    });

  const port = config.get<number>('API_PORT', 4000);
  const host = config.get<string>('API_HOST', '0.0.0.0');
  await app.listen({ port, host });
  if (env !== 'test') {
    console.log(`Referral Shop API listening on ${host}:${port}`);
  }
}

void bootstrap();
