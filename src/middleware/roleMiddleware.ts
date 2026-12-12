import type { NextFunction, Response } from 'express';
import { hasAnyRole, hasPermission, type Permission } from '../config/rbac.js';
import type { UserRole } from '../types/domain.js';
import type { AuthenticatedRequest } from './authMiddleware.js';
import {
  isPaidSubscriptionPermitted,
  isRegulatedResearchPermitted,
  type ServerComplianceConfig,
} from '../services/complianceService.js';

export function requireRole(...allowedRoles: UserRole[]) {
  return function roleGuard(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): void {
    const user = req.authUser;
    if (!user) {
      res.status(401).json({
        error: 'UNAUTHENTICATED',
        message: 'Authentication is required to access this resource.',
      });
      return;
    }

    if (!hasAnyRole(user.role, allowedRoles)) {
      res.status(403).json({
        error: 'FORBIDDEN_ROLE',
        message: 'Your account role does not have permission to perform this action.',
      });
      return;
    }

    next();
  };
}

export function requirePermission(permission: Permission) {
  return function permissionGuard(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): void {
    const user = req.authUser;
    if (!user) {
      res.status(401).json({
        error: 'UNAUTHENTICATED',
        message: 'Authentication is required to access this resource.',
      });
      return;
    }

    if (!hasPermission(user.role, permission)) {
      res.status(403).json({
        error: 'FORBIDDEN_PERMISSION',
        message: `Missing required permission (${permission}).`,
      });
      return;
    }

    next();
  };
}

export function createRegulatoryGateMiddleware(
  getComplianceConfig: () =>
    | Partial<ServerComplianceConfig>
    | null
    | undefined
    | Promise<Partial<ServerComplianceConfig> | null | undefined>,
  gateType: 'research' | 'payment'
) {
  return async function regulatoryGateGuard(
    _req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    let config: Partial<ServerComplianceConfig> | null | undefined;
    try {
      config = await getComplianceConfig();
    } catch {
      // Fail-closed if authoritative compliance configuration cannot be retrieved
      config = null;
    }

    const permitted =
      gateType === 'research'
        ? isRegulatedResearchPermitted(config)
        : isPaidSubscriptionPermitted(config);

    if (!permitted) {
      res.status(403).json({
        error: 'REGULATORY_GATE_LOCKED',
        paidResearchDistributionEnabled: isRegulatedResearchPermitted(config),
        paidSubscriptionCollectionEnabled: isPaidSubscriptionPermitted(config),
        message:
          'Access denied by server compliance gate. Paid research distribution and subscription payment collection remain disabled until all regulatory verifications and legal approvals are completed.',
      });
      return;
    }

    next();
  };
}
