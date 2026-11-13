import { Injectable } from '@nestjs/common';

export interface AuditEvent {
  actorUserId?: string;
  action: string;
  entityType: string;
  entityId: string;
  requestId?: string;
  metadata?: Record<string, unknown>;
}

@Injectable()
export class AuditService {
  record(event: AuditEvent): void {
    // Persistence is intentionally deferred until the audit_logs migration stage.
    // Never log credentials, OTP values, tokens, or full payout details here.
    console.info('audit.event', {
      action: event.action,
      entityType: event.entityType,
      entityId: event.entityId,
    });
  }
}
