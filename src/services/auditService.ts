import { isAuditEventAllowedForRole } from '../config/rbac';
import type { AuditEventType, UserRole } from '../types/domain';

export interface AuditLogPayload {
  eventType: AuditEventType;
  actorUid: string;
  actorRole: UserRole;
  targetCollection: string;
  targetId: string;
  actionResult: 'SUCCESS' | 'DENIED' | 'FAILURE';
  summary: string;
}

/**
 * SECURITY POLICY:
 * Direct client-side creation, modification, or deletion of `/auditLogs` is DENIED
 * by Firestore security rules. All trusted audit records are written strictly by
 * server-side Firebase Admin SDK operations (`writeAuditLogAsAdmin` in `firebaseAdmin.ts`).
 */
export function assertRoleCanEmitAuditEvent(
  actorRole: UserRole,
  eventType: AuditEventType
): void {
  if (!isAuditEventAllowedForRole(actorRole, eventType)) {
    throw new Error(
      `Role ${actorRole} is not authorized to emit audit event ${eventType}.`
    );
  }
}
