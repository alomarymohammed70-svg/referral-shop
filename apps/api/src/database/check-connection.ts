import 'dotenv/config';
import { Client } from 'pg';

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error('DATABASE_URL is required');
}

const client = new Client({
  connectionString,
  ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: true } : undefined,
});

try {
  await client.connect();
  await client.query('select 1');
  console.log(
    'PostgreSQL connection OK. No application migrations are defined in foundation stage.',
  );
} finally {
  await client.end();
}
