import { Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { AuthRepository } from '../auth/auth.repository.js';

export interface AuditEvent {
  actorUserId?: string | undefined;
  action: string;
  entityType: string;
  entityId: string;
  requestId?: string | undefined;
  ipAddress?: string | undefined;
  metadata?: Record<string, unknown> | undefined;
}

@Injectable()
export class AuditService {
  constructor(private readonly repository: AuthRepository) {}

  async record(event: AuditEvent): Promise<void> {
    await this.repository.insertAudit({
      actorUserId: event.actorUserId,
      action: event.action,
      entityType: event.entityType,
      entityId: event.entityId,
      requestId: event.requestId,
      ipAddress: event.ipAddress,
      metadata: event.metadata,
    });
  }

  async recordWithClient(client: PoolClient, event: AuditEvent): Promise<void> {
    await this.repository.insertAudit(
      {
        actorUserId: event.actorUserId,
        action: event.action,
        entityType: event.entityType,
        entityId: event.entityId,
        requestId: event.requestId,
        ipAddress: event.ipAddress,
        metadata: event.metadata,
      },
      client,
    );
  }
}
