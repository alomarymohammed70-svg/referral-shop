import { BadRequestException, NotFoundException, ValidationPipe } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { globalValidationPipeOptions } from '../src/common/validation.pipe.js';
import { ListNotificationsQueryDto } from '../src/notifications/dto/list-notifications-query.dto.js';
import { NotificationController } from '../src/notifications/notification.controller.js';
import { NotificationService } from '../src/notifications/notification.service.js';

function createMockDb(impl: (sql: string, params?: unknown[]) => Promise<{ rows: any[]; rowCount?: number }>) {
  return {
    query: vi.fn(impl),
  } as any;
}

describe('Customer Notifications Unit Tests', () => {
  it('lists notifications for current user with pagination and DESC ordering', async () => {
    const createdAt = new Date('2026-11-27T14:27:58.028Z');
    const db = createMockDb(async () => ({
      rows: [
        {
          id: '11111111-1111-4111-8111-111111111111',
          type: 'WITHDRAWAL_REQUESTED',
          title: 'تم استلام طلب السحب',
          body: 'طلب السحب قيد المراجعة.',
          is_read: false,
          related_entity_type: 'withdrawal',
          related_entity_id: '22222222-2222-4222-8222-222222222222',
          created_at: createdAt,
          read_at: null,
        },
      ],
    }));

    const service = new NotificationService(db);
    const controller = new NotificationController(service);

    const res = await controller.list(
      { user: { id: 'user-a' } } as any,
      { limit: 20, offset: 0 },
    );

    expect(db.query).toHaveBeenCalledWith(
      expect.stringContaining('ORDER BY created_at DESC, id DESC'),
      ['user-a', 20, 0],
    );
    expect(res).toEqual({
      items: [
        {
          id: '11111111-1111-4111-8111-111111111111',
          type: 'WITHDRAWAL_REQUESTED',
          title: 'تم استلام طلب السحب',
          body: 'طلب السحب قيد المراجعة.',
          isRead: false,
          relatedEntityType: 'withdrawal',
          relatedEntityId: '22222222-2222-4222-8222-222222222222',
          createdAt,
          readAt: null,
        },
      ],
      limit: 20,
      offset: 0,
      hasMore: false,
    });
  });

  it('clamps pagination limit and offset safely', async () => {
    const db = createMockDb(async () => ({ rows: [] }));
    const service = new NotificationService(db);

    const res = await service.listForUser('user-a', 500, -10);
    expect(db.query).toHaveBeenCalledWith(expect.any(String), ['user-a', 100, 0]);
    expect(res.limit).toBe(100);
    expect(res.offset).toBe(0);
    expect(res.hasMore).toBe(false);
  });

  it('returns unread count for current user only', async () => {
    const db = createMockDb(async () => ({ rows: [{ unread_count: 3 }] }));
    const service = new NotificationService(db);
    const controller = new NotificationController(service);

    const res = await controller.unreadCount({ user: { id: 'user-a' } } as any);
    expect(db.query).toHaveBeenCalledWith(
      expect.stringContaining('WHERE user_id = $1 AND is_read = false'),
      ['user-a'],
    );
    expect(res).toEqual({ unreadCount: 3 });
  });

  it('marks notification as read idempotently and enforces ownership WHERE clause', async () => {
    const readAt = new Date('2026-11-27T15:00:00.000Z');
    const db = createMockDb(async () => ({
      rows: [
        {
          id: '11111111-1111-4111-8111-111111111111',
          is_read: true,
          read_at: readAt,
        },
      ],
    }));

    const service = new NotificationService(db);
    const controller = new NotificationController(service);

    const first = await controller.markRead(
      '11111111-1111-4111-8111-111111111111',
      { user: { id: 'user-a' } } as any,
    );
    const second = await controller.markRead(
      '11111111-1111-4111-8111-111111111111',
      { user: { id: 'user-a' } } as any,
    );

    expect(db.query).toHaveBeenCalledWith(
      expect.stringContaining('WHERE id = $1 AND user_id = $2'),
      ['11111111-1111-4111-8111-111111111111', 'user-a'],
    );
    expect(db.query).toHaveBeenCalledWith(
      expect.stringContaining('read_at = COALESCE(read_at, now())'),
      expect.any(Array),
    );
    expect(first).toEqual({
      id: '11111111-1111-4111-8111-111111111111',
      isRead: true,
      readAt,
    });
    expect(second).toEqual(first);
  });

  it('throws 404 when marking nonexistent or another user notification as read', async () => {
    const db = createMockDb(async () => ({ rows: [] }));
    const service = new NotificationService(db);

    await expect(
      service.markReadForUser('user-a', '11111111-1111-4111-8111-111111111111'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('marks all unread notifications as read for current user and returns updatedCount', async () => {
    const db = createMockDb(async () => ({ rows: [], rowCount: 4 }));
    const service = new NotificationService(db);
    const controller = new NotificationController(service);

    const res = await controller.markAllRead({ user: { id: 'user-a' } } as any);
    expect(db.query).toHaveBeenCalledWith(
      expect.stringContaining('WHERE user_id = $1 AND is_read = false'),
      ['user-a'],
    );
    expect(res).toEqual({ updatedCount: 4 });
  });

  it('rejects non-whitelisted userId or invalid limit in ListNotificationsQueryDto', async () => {
    const pipe = new ValidationPipe(globalValidationPipeOptions);

    await expect(
      pipe.transform(
        { userId: 'other-user', limit: '20' },
        { type: 'query', metatype: ListNotificationsQueryDto },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    await expect(
      pipe.transform(
        { limit: '101' },
        { type: 'query', metatype: ListNotificationsQueryDto },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
