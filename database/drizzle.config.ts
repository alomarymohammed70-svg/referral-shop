import 'dotenv/config';
import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  schema: '../../database/schema/*.ts',
  out: '../../database/migrations',
  dialect: 'postgresql',
  dbCredentials: {
    url:
      process.env.DATABASE_URL ??
      'postgresql://referralshop:referralshop_dev@localhost:5432/referralshop',
  },
});
