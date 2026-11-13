import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Pool, type PoolConfig, type QueryResult } from 'pg';

@Injectable()
export class DatabaseService implements OnModuleDestroy {
  private readonly pool: Pool;

  constructor(config: ConfigService) {
    const poolConfig: PoolConfig = {
      connectionString: config.get<string>('DATABASE_URL') ?? '',
      max: config.get<string>('NODE_ENV') === 'test' ? 2 : 10,
      ssl: config.get<string>('DATABASE_SSL') === 'true' ? { rejectUnauthorized: true } : undefined,
    };
    this.pool = new Pool(poolConfig);
  }

  query<T extends Record<string, unknown> = Record<string, unknown>>(
    text: string,
    values?: unknown[],
  ): Promise<QueryResult<T>> {
    return this.pool.query<T>(text, values);
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }
}
