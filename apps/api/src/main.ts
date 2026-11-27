import 'reflect-metadata';
import 'dotenv/config';
import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import cors from '@fastify/cors';
import cookie from '@fastify/cookie';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Redis } from 'ioredis';
import { AppModule } from './app.module.js';
import { createCorsOptions } from './config/cors.js';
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
  const redis = redisUrl
    ? new Redis(redisUrl, {
        connectTimeout: 1_000,
        maxRetriesPerRequest: 1,
        retryStrategy: () => null,
      })
    : undefined;
  redis?.on('error', () => undefined);

  await app.register(helmet, { global: true });
  await app.register(cookie, { secret: config.getOrThrow<string>('SESSION_SECRET') });
  await app.register(
    cors,
    createCorsOptions(
      config.get<string>('CORS_ORIGINS', 'http://localhost:3000,http://localhost:3001'),
    ),
  );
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

  const swaggerConfig = new DocumentBuilder()
    .setTitle('Referral Shop API')
    .setDescription('Foundation API; business modules are introduced in later stages.')
    .setVersion('0.1.0')
    .build();
  SwaggerModule.setup('docs', app, SwaggerModule.createDocument(app, swaggerConfig));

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
