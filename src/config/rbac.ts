import type { AuditEventType, UserRole } from '../types/domain.js';

export const BOOTSTRAPPED_SUPER_ADMIN_EMAIL = 'saurav3498@gmail.com';

export function normalizeEmail(email: string | undefined | null): string {
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

export function isBootstrappedSuperAdminEmail(email: string | undefined | null): boolean {
  return normalizeEmail(email) === BOOTSTRAPPED_SUPER_ADMIN_EMAIL.toLowerCase();
}

export type Permission =
  | 'platform:manage_roles'
  | 'platform:configure_settings'
  | 'compliance:manage'
  | 'audit:read'
  | 'members:manage'
  | 'members:view_support'
  | 'research:create_draft'
  | 'research:edit_draft'
  | 'research:submit_review'
  | 'research:approve_publish'
  | 'research:view_history'
  | 'enquiries:manage'
  | 'complaints:manage'
  | 'reports:view_operational'
  | 'account:manage_own'
  | 'education:read';

export const ROLE_PERMISSIONS_MATRIX: Record<UserRole, readonly Permission[]> = {
  SUPER_ADMIN: [
    'platform:manage_roles',
    'platform:configure_settings',
    'compliance:manage',
    'audit:read',
    'members:manage',
    'members:view_support',
    'research:create_draft',
    'research:edit_draft',
    'research:submit_review',
    'research:approve_publish',
    'research:view_history',
    'enquiries:manage',
    'complaints:manage',
    'reports:view_operational',
    'account:manage_own',
    'education:read',
  ],
  ADMIN: [
    'audit:read',
    'members:manage',
    'members:view_support',
    'research:create_draft',
    'research:edit_draft',
    'research:submit_review',
    'research:approve_publish',
    'research:view_history',
    'enquiries:manage',
    'complaints:manage',
    'reports:view_operational',
    'account:manage_own',
    'education:read',
  ],
  RESEARCH_EDITOR: [
    'research:create_draft',
    'research:edit_draft',
    'research:submit_review',
    'research:view_history',
    'account:manage_own',
    'education:read',
  ],
  SUPPORT_STAFF: [
    'members:view_support',
    'enquiries:manage',
    'complaints:manage',
    'account:manage_own',
    'education:read',
  ],
  MEMBER: ['account:manage_own', 'education:read'],
};

/**
 * Role-scoped audit event allowlist to prevent event-type spoofing across privilege levels.
 */
export const ROLE_ALLOWED_AUDIT_EVENTS: Record<UserRole, readonly AuditEventType[]> = {
  SUPER_ADMIN: [
    'USER_ROLE_CHANGED',
    'ACCOUNT_STATUS_CHANGED',
    'ENQUIRY_STATUS_CHANGED',
    'COMPLIANCE_SETTING_CHANGED',
    'SUBSCRIPTION_ENTITLEMENT_CHANGED',
    'RESEARCH_WORKFLOW_ACTION',
    'ADMIN_SENSITIVE_ACCESS',
  ],
  ADMIN: [
    'ACCOUNT_STATUS_CHANGED',
    'ENQUIRY_STATUS_CHANGED',
    'SUBSCRIPTION_ENTITLEMENT_CHANGED',
    'RESEARCH_WORKFLOW_ACTION',
    'ADMIN_SENSITIVE_ACCESS',
  ],
  RESEARCH_EDITOR: ['RESEARCH_WORKFLOW_ACTION'],
  SUPPORT_STAFF: ['ENQUIRY_STATUS_CHANGED'],
  MEMBER: [],
};

export const ALL_ROLES: readonly UserRole[] = [
  'SUPER_ADMIN',
  'ADMIN',
  'RESEARCH_EDITOR',
  'SUPPORT_STAFF',
  'MEMBER',
];

export function isValidRole(value: unknown): value is UserRole {
  return typeof value === 'string' && (ALL_ROLES as readonly string[]).includes(value);
}

export function hasPermission(role: UserRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS_MATRIX[role].includes(permission);
}

export function hasAnyRole(role: UserRole, allowedRoles: readonly UserRole[]): boolean {
  return allowedRoles.includes(role);
}

export function isAuditEventAllowedForRole(
  role: UserRole,
  eventType: AuditEventType
): boolean {
  return ROLE_ALLOWED_AUDIT_EVENTS[role].includes(eventType);
}

/**
 * Enforces strict server-side role transition rules:
 * - Only SUPER_ADMIN can assign or change roles.
 * - ADMIN can NEVER modify a SUPER_ADMIN or elevate any account to SUPER_ADMIN.
 * - Bootstrapped Super Admin (`saurav3498@gmail.com`) cannot be downgraded by non-SUPER_ADMIN,
 *   nor demoted unless an established replacement SUPER_ADMIN exists (`hasOtherSuperAdmin`).
 */
export function canChangeUserRole(
  actorRole: UserRole,
  targetCurrentRole: UserRole,
  targetNextRole: UserRole,
  options?: { targetEmail?: string; hasOtherSuperAdmin?: boolean }
): { allowed: boolean; reason?: string } {
  if (actorRole !== 'SUPER_ADMIN') {
    return {
      allowed: false,
      reason: 'Only SUPER_ADMIN is authorized to modify user roles.',
    };
  }
  if (!isValidRole(targetNextRole)) {
    return {
      allowed: false,
      reason: 'Invalid target role specified.',
    };
  }

  const targetIsBootstrappedSuperAdmin = isBootstrappedSuperAdminEmail(options?.targetEmail);
  const demotingSuperAdmin =
    (targetCurrentRole === 'SUPER_ADMIN' || targetIsBootstrappedSuperAdmin) &&
    targetNextRole !== 'SUPER_ADMIN';

  if (demotingSuperAdmin && options?.hasOtherSuperAdmin === false) {
    return {
      allowed: false,
      reason:
        'Cannot demote the last active SUPER_ADMIN. Establish another SUPER_ADMIN before transferring authority.',
    };
  }

  return { allowed: true };
}

/**
 * Enforces strict server-side account status transition rules:
 * - SUPER_ADMIN can suspend/close non-last Super Admins and all subordinate accounts.
 * - ADMIN can ONLY manage status for MEMBER, RESEARCH_EDITOR, and SUPPORT_STAFF accounts;
 *   ADMIN can NEVER suspend or close a SUPER_ADMIN, peer ADMIN, or the bootstrapped
 *   Super Admin account (`saurav3498@gmail.com`), even before its Firestore role is promoted.
 */
export function canUpdateAccountStatus(
  actorRole: UserRole,
  targetCurrentRole: UserRole,
  options?: { targetEmail?: string; hasOtherSuperAdmin?: boolean }
): { allowed: boolean; reason?: string } {
  const targetIsBootstrapped = isBootstrappedSuperAdminEmail(options?.targetEmail);

  if (actorRole === 'SUPER_ADMIN') {
    if (
      (targetCurrentRole === 'SUPER_ADMIN' || targetIsBootstrapped) &&
      options?.hasOtherSuperAdmin === false
    ) {
      return {
        allowed: false,
        reason:
          'Cannot suspend or close the last active SUPER_ADMIN. Transfer authority to another SUPER_ADMIN first.',
      };
    }
    return { allowed: true };
  }

  if (actorRole === 'ADMIN') {
    if (
      targetCurrentRole === 'SUPER_ADMIN' ||
      targetCurrentRole === 'ADMIN' ||
      targetIsBootstrapped
    ) {
      return {
        allowed: false,
        reason: 'ADMIN cannot suspend, close, or modify a SUPER_ADMIN or peer ADMIN account.',
      };
    }
    return { allowed: true };
  }

  return {
    allowed: false,
    reason: 'Insufficient permissions to change account status.',
  };
}
