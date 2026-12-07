import { ClientSession } from 'mongoose';
import { AuditLogModel } from '../models';

export interface AuditEntry {
  userId?: string;
  userName?: string;
  userRole?: string;
  action: string;
  entityType: string;
  entityId?: string;
  summary: string;
  metadata?: Record<string, unknown>;
}

export async function recordAudit(entry: AuditEntry, session?: ClientSession) {
  await AuditLogModel.create(
    [
      {
        userId: entry.userId || null,
        userName: entry.userName,
        userRole: entry.userRole,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId,
        summary: entry.summary,
        metadata: entry.metadata,
      },
    ],
    session ? { session } : undefined
  );
}
