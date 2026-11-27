import { Injectable, NotFoundException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { pageArgs } from '../common/pagination.js';
import { DatabaseService } from '../database/database.service.js';

export type NotificationInput = {
  userId: string;
  type: string;
  title: string;
  body: string;
  relatedEntityType?: string;
  relatedEntityId?: string;
};

export interface CustomerNotificationItem {
  id: string;
  type: string;
  title: string;
  body: string;
  isRead: boolean;
  relatedEntityType: string | null;
  relatedEntityId: string | null;
  createdAt: Date;
  readAt: Date | null;
}

export interface CustomerNotificationListResponse {
  items: CustomerNotificationItem[];
  limit: number;
  offset: number;
  hasMore: boolean;
}

export interface MarkReadResponse {
  id: string;
  isRead: boolean;
  readAt: Date | null;
}

type NotificationRow = {
  id: string;
  type: string;
  title: string;
  body: string;
  is_read: boolean;
  related_entity_type: string | null;
  related_entity_id: string | null;
  created_at: Date;
  read_at: Date | null;
};

@Injectable()
export class NotificationService {
  constructor(private readonly database: DatabaseService) {}

  create(input: NotificationInput) {
    return this.database
      .query(
        `INSERT INTO notifications (user_id, type, title, body, related_entity_type, related_entity_id)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
        [
          input.userId,
          input.type,
          input.title,
          input.body,
          input.relatedEntityType ?? null,
          input.relatedEntityId ?? null,
        ],
      )
      .then((result) => result.rows[0]);
  }

  createWithClient(client: PoolClient, input: NotificationInput) {
    return client
      .query(
        `INSERT INTO notifications (user_id, type, title, body, related_entity_type, related_entity_id)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
        [
          input.userId,
          input.type,
          input.title,
          input.body,
          input.relatedEntityType ?? null,
          input.relatedEntityId ?? null,
        ],
      )
      .then((result) => result.rows[0]);
  }

  async listForUser(
    userId: string,
    limit = 20,
    offset = 0,
  ): Promise<CustomerNotificationListResponse> {
    const page = pageArgs(limit, offset, 20);
    const result = await this.database.query<NotificationRow>(
      `SELECT id, type, title, body, is_read, related_entity_type, related_entity_id, created_at, read_at
       FROM notifications
       WHERE user_id = $1
       ORDER BY created_at DESC, id DESC
       LIMIT $2 OFFSET $3`,
      [userId, page.limit, page.offset],
    );

    return {
      items: result.rows.map((row) => ({
        id: row.id,
        type: row.type,
        title: row.title,
        body: row.body,
        isRead: row.is_read,
        relatedEntityType: row.related_entity_type,
        relatedEntityId: row.related_entity_id,
        createdAt: row.created_at,
        readAt: row.read_at,
      })),
      limit: page.limit,
      offset: page.offset,
      hasMore: result.rows.length === page.limit,
    };
  }

  async unreadCountForUser(userId: string): Promise<{ unreadCount: number }> {
    const result = await this.database.query<{ unread_count: number }>(
      `SELECT COUNT(*)::int AS unread_count
       FROM notifications
       WHERE user_id = $1 AND is_read = false`,
      [userId],
    );

    return {
      unreadCount: Number(result.rows[0]?.unread_count ?? 0),
    };
  }

  async markReadForUser(
    userId: string,
    notificationId: string,
  ): Promise<MarkReadResponse> {
    const result = await this.database.query<{
      id: string;
      is_read: boolean;
      read_at: Date | null;
    }>(
      `UPDATE notifications
       SET is_read = true,
           read_at = COALESCE(read_at, now())
       WHERE id = $1 AND user_id = $2
       RETURNING id, is_read, read_at`,
      [notificationId, userId],
    );

    const row = result.rows[0];
    if (!row) {
      throw new NotFoundException('Notification not found');
    }

    return {
      id: row.id,
      isRead: row.is_read,
      readAt: row.read_at,
    };
  }

  async markAllReadForUser(userId: string): Promise<{ updatedCount: number }> {
    const result = await this.database.query(
      `UPDATE notifications
       SET is_read = true,
           read_at = COALESCE(read_at, now())
       WHERE user_id = $1 AND is_read = false`,
      [userId],
    );

    return {
      updatedCount: result.rowCount ?? 0,
    };
  }
}
