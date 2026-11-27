import { NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DatabaseService } from '../src/database/database.service.js';
import { NotificationService } from '../src/notifications/notification.service.js';

const enabled =
  process.env.RUN_POSTGRES_INTEGRATION === 'true' && Boolean(process.env.DATABASE_URL);
const suite = enabled ? describe : describe.skip;
const pool = enabled ? new Pool({ connectionString: process.env.DATABASE_URL }) : undefined;

let database: DatabaseService;
let notifications: NotificationService;
let userAId: string;
let userBId: string;

suite('customer notifications PostgreSQL integration', () => {
  beforeAll(async () => {
    database = new DatabaseService({
      get: <T>(key: string, fallback?: T) => {
        if (key === 'DATABASE_URL') return process.env.DATABASE_URL as T;
        if (key === 'NODE_ENV') return 'test' as T;
        if (key === 'DATABASE_SSL') return 'false' as T;
        return fallback as T;
      },
    } as any);
    notifications = new NotificationService(database);

    const client = await pool!.connect();
    try {
      await client.query('BEGIN');
      userAId = randomUUID();
      userBId = randomUUID();
      await client.query(
        `INSERT INTO users (id, phone_number_e164, phone_verified_at, password_hash, status, referral_code)
         VALUES
           ($1, $2, now(), 'hash', 'active', $3),
           ($4, $5, now(), 'hash', 'active', $6)`,
        [
          userAId,
          `+967700${Math.floor(100000 + Math.random() * 899999)}`,
          `NTFA${Math.floor(10000 + Math.random() * 89999)}`,
          userBId,
          `+967700${Math.floor(100000 + Math.random() * 899999)}`,
          `NTFB${Math.floor(10000 + Math.random() * 89999)}`,
        ],
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  });

  afterAll(async () => {
    if (pool && userAId && userBId) {
      await pool.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [[userAId, userBId]]);
    }
    await database?.onModuleDestroy();
    await pool?.end();
  });

  it('isolates notifications per user, prevents IDOR, and updates unread counts accurately', async () => {
    const nA1 = await notifications.create({
      userId: userAId,
      type: 'ORDER_CREATED',
      title: 'تم إنشاء الطلب',
      body: 'طلبك قيد المراجعة.',
      relatedEntityType: 'order',
      relatedEntityId: randomUUID(),
    });
    const nA2 = await notifications.create({
      userId: userAId,
      type: 'COMMISSION_HELD',
      title: 'عمولة جديدة',
      body: 'تم تسجيل عمولة جديدة.',
      relatedEntityType: 'commission',
      relatedEntityId: randomUUID(),
    });
    const nB1 = await notifications.create({
      userId: userBId,
      type: 'WITHDRAWAL_REQUESTED',
      title: 'طلب سحب',
      body: 'طلب سحب قيد المراجعة.',
    });

    const listA = await notifications.listForUser(userAId, 20, 0);
    const listB = await notifications.listForUser(userBId, 20, 0);

    expect(listA.items.map((i) => i.id)).toEqual([nA2.id, nA1.id]);
    expect(listB.items.map((i) => i.id)).toEqual([nB1.id]);

    expect(await notifications.unreadCountForUser(userAId)).toEqual({ unreadCount: 2 });
    expect(await notifications.unreadCountForUser(userBId)).toEqual({ unreadCount: 1 });

    // User A cannot mark User B's notification as read (IDOR protection)
    await expect(notifications.markReadForUser(userAId, nB1.id)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(await notifications.unreadCountForUser(userBId)).toEqual({ unreadCount: 1 });

    // User A marks nA1 as read (idempotent)
    const marked1 = await notifications.markReadForUser(userAId, nA1.id);
    const marked1Again = await notifications.markReadForUser(userAId, nA1.id);
    expect(marked1.isRead).toBe(true);
    expect(marked1.readAt).toBeTruthy();
    expect(marked1Again.readAt).toEqual(marked1.readAt);
    expect(await notifications.unreadCountForUser(userAId)).toEqual({ unreadCount: 1 });

    // User A marks all remaining unread notifications as read
    const readAll = await notifications.markAllReadForUser(userAId);
    expect(readAll).toEqual({ updatedCount: 1 });
    expect(await notifications.unreadCountForUser(userAId)).toEqual({ unreadCount: 0 });
    expect(await notifications.unreadCountForUser(userBId)).toEqual({ unreadCount: 1 });
  });
});
