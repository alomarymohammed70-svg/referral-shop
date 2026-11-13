import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import cors from '@fastify/cors';
import cookie from '@fastify/cookie';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module.js';
import { getCorsOrigins } from './config/env.js';
import { HttpErrorFilter } from './common/http-error.filter.js';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    new FastifyAdapter({ logger: false }),
  );
  const config = app.get(ConfigService);
  const env = config.get<string>('NODE_ENV', 'development');

  await app.register(helmet, { global: true });
  await app.register(cookie, { secret: config.get<string>('SESSION_SECRET', '') });
  await app.register(cors, {
    origin: getCorsOrigins(
      config.get<string>('CORS_ORIGINS', 'http://localhost:3000,http://localhost:3001'),
    ),
    credentials: true,
  });
  await app.register(rateLimit, {
    max: config.get<number>('RATE_LIMIT_MAX', 100),
    timeWindow: config.get<number>('RATE_LIMIT_WINDOW_MS', 60_000),
  });

  app.setGlobalPrefix('api');
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, transform: true, forbidUnknownValues: true }),
  );
  app.useGlobalFilters(new HttpErrorFilter());

  const swaggerConfig = new DocumentBuilder()
    .setTitle('Referral Shop API')
    .setDescription('Foundation API; business modules are introduced in later stages.')
    .setVersion('0.1.0')
    .build();
  SwaggerModule.setup('docs', app, SwaggerModule.createDocument(app, swaggerConfig));

  const port = config.get<number>('API_PORT', 4000);
  const host = config.get<string>('API_HOST', '0.0.0.0');
  await app.listen({ port, host });
  if (env !== 'test') {
    console.log(`Referral Shop API listening on ${host}:${port}`);
  }
}

void bootstrap();
