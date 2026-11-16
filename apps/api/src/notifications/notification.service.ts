import { Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { DatabaseService } from '../database/database.service.js';

export type NotificationInput = {
  userId: string;
  type: string;
  title: string;
  body: string;
  relatedEntityType?: string;
  relatedEntityId?: string;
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
}
