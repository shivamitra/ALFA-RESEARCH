import type { NextFunction, Request, Response } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import {
  AdminIamUnavailableError,
  fetchAuthoritativeUserAccess,
  isFirebaseAuthIamError,
  REQUIRED_ADMIN_IAM_ROLES,
  verifyFirebaseIdToken,
  type AuthoritativeAccountStatus,
  type AuthoritativeUserAccess,
} from '../lib/firebaseAdmin.js';
import { isValidRole, normalizeEmail } from '../config/rbac.js';
import type { UserRole } from '../types/domain.js';

export interface AuthenticatedUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  role: UserRole;
  status: AuthoritativeAccountStatus;
  roleSource: AuthoritativeUserAccess['source'];
}

export interface AuthenticatedRequest extends Request {
  authUser?: AuthenticatedUser;
}

export type TokenVerifier = (idToken: string) => Promise<DecodedIdToken>;
export type UserAccessResolver = (decoded: DecodedIdToken) => Promise<AuthoritativeUserAccess>;

export interface AuthMiddlewareOptions {
  allowUnverifiedStatus?: boolean;
}

/**
 * Resolves the caller's trusted role strictly from explicit verified Firebase token claims.
 *
 * SECURITY:
 * - Never reads or trusts role values from request headers, query params, or request bodies.
 * - Never grants SUPER_ADMIN solely from an email address or absent role claim.
 * - Immediately downgrades unverified accounts, missing status claims, and non-ACTIVE accounts.
 * - Defaults strictly to 'MEMBER' (fail closed).
 */
export function resolveTrustedRoleFromToken(decoded: DecodedIdToken): UserRole {
  const emailVerified = decoded.email_verified === true;
  const hasExplicitStatus =
    'accountStatus' in decoded && decoded.accountStatus !== undefined && decoded.accountStatus !== null;
  const claimStatus = hasExplicitStatus
    ? typeof decoded.accountStatus === 'string'
      ? decoded.accountStatus
      : 'INVALID'
    : 'UNVERIFIED';

  // Fail closed unless account status is explicitly ACTIVE and email is verified
  if (claimStatus !== 'ACTIVE' || !emailVerified) {
    return 'MEMBER';
  }

  if (isValidRole(decoded.role)) {
    return decoded.role;
  }

  return 'MEMBER';
}

export function createAuthMiddleware(
  verifier: TokenVerifier = verifyFirebaseIdToken,
  accessResolver: UserAccessResolver = fetchAuthoritativeUserAccess,
  options: AuthMiddlewareOptions = {}
) {
  const allowUnverifiedStatus = options.allowUnverifiedStatus === true;

  return async function authenticateRequest(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({
        error: 'UNAUTHENTICATED',
        message: 'Authentication required. Please sign in with a valid Bearer token.',
      });
      return;
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      res.status(401).json({
        error: 'UNAUTHENTICATED',
        message: 'Authentication token is empty.',
      });
      return;
    }

    try {
      const decoded = await verifier(token);
      if (!decoded.uid) {
        res.status(401).json({
          error: 'INVALID_CREDENTIALS',
          message: 'Invalid authentication token.',
        });
        return;
      }

      const access = await accessResolver(decoded);
      const isUnverifiedFallback =
        access.status === 'UNVERIFIED' || access.status === 'UNKNOWN';

      // CRITICAL: Identical to Firestore rules (`isActiveUserDoc()`):
      // ONLY status === 'ACTIVE' may access protected backend action routes.
      // SUSPENDED, CLOSED, PENDING_VERIFICATION, INVALID are ALWAYS DENIED (including /api/auth/me).
      // Diagnostic /api/auth/me may inspect UNVERIFIED/UNKNOWN status when Admin IAM is disabled
      // without ever representing the session as ACTIVE.
      if (access.status !== 'ACTIVE' && !(allowUnverifiedStatus && isUnverifiedFallback)) {
        res.status(403).json({
          error: 'ACCOUNT_INACTIVE',
          status: access.status,
          message:
            access.status === 'PENDING_VERIFICATION'
              ? 'Account verification is pending. Complete account verification before accessing protected resources.'
              : access.status === 'UNVERIFIED' || access.status === 'UNKNOWN'
                ? 'Authoritative account status could not be verified. Protected operations require verified ACTIVE status.'
                : 'Your account is not active. Access to protected resources has been denied.',
        });
        return;
      }

      req.authUser = {
        uid: decoded.uid,
        email: normalizeEmail(decoded.email),
        emailVerified: decoded.email_verified === true,
        role: access.role,
        status: access.status,
        roleSource: access.source,
      };

      next();
    } catch (err) {
      if (err instanceof AdminIamUnavailableError || isFirebaseAuthIamError(err)) {
        res.status(503).json({
          error: 'ADMIN_IAM_UNAVAILABLE',
          requiredIamRoles: [...REQUIRED_ADMIN_IAM_ROLES],
          message:
            'Firebase Admin IAM permissions are missing or unavailable on the target project. Verify roles/firebaseauth.admin and roles/datastore.user.',
        });
        return;
      }
      const code = err instanceof Error ? err.message : 'TOKEN_VERIFICATION_FAILED';
      res.status(401).json({
        error:
          code === 'FIREBASE_NOT_CONFIGURED' ? 'AUTH_SERVICE_UNAVAILABLE' : 'INVALID_CREDENTIALS',
        message: 'Invalid or expired authentication credentials.',
      });
    }
  };
}

export const requireAuth = createAuthMiddleware();
