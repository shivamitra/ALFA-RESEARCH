import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';
import type { AddressInfo } from 'net';
import http from 'http';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { createApp, createTerminalErrorHandler, MIN_PROXY_SECRET_LENGTH } from '../server';
import * as vercelApiEntry from '../api/index';
import {
  evaluateApiRequestOrigin,
  extractVerifiedVercelClientIp,
  MAX_API_BODY_BYTES,
  normalizeVercelApiRequestUrl,
  parseStrictAllowedOrigins,
  resolveIncomingRequestOrigin,
  VERCEL_INTERNAL_PATH_PARAM,
} from '../src/lib/requestSecurity';
import {
  BOOTSTRAPPED_SUPER_ADMIN_EMAIL,
  canChangeUserRole,
  canUpdateAccountStatus,
  hasPermission,
  isAuditEventAllowedForRole,
} from '../src/config/rbac';
import {
  createDefaultComplianceConfig,
  isPaidSubscriptionPermitted,
  isRegulatedResearchPermitted,
  validateComplianceUpdate,
  VERIFICATION_CHECKLIST_KEYS,
  type VerificationChecklist,
} from '../src/services/complianceService';
import { resolveTrustedRoleFromToken } from '../src/middleware/authMiddleware';
import {
  AdminIamUnavailableError,
  BOOTSTRAP_MAX_AUTH_AGE_SECONDS,
  BOOTSTRAP_RECOVERY_ENDPOINT,
  BOOTSTRAP_TARGET_DATABASE_ID,
  BOOTSTRAP_TARGET_PROJECT_ID,
  BootstrapError,
  bootstrapFirstSuperAdminAsAdmin,
  createSuperAdminBootstrapService,
  type FirstSuperAdminBootstrapDeps,
  type RecoverBootstrapClaimsResult,
} from '../src/lib/firebaseAdmin';
import { registerWithEmail, resolveEffectiveClientRole } from '../src/services/authService';
import type { User } from 'firebase/auth';
import type { AccountStatus, UserProfile, UserRole } from '../src/types/domain';

const TEST_FIREBASE_PROJECT_ID = 'test-firebase-project';

function makeDecodedToken(
  overrides: Partial<DecodedIdToken> & { role?: string; accountStatus?: string }
): DecodedIdToken {
  const now = Math.floor(Date.now() / 1000);
  return {
    aud: TEST_FIREBASE_PROJECT_ID,
    auth_time: now,
    exp: now + 3600,
    firebase: { identities: {}, sign_in_provider: 'password' },
    iat: now,
    iss: `https://securetoken.google.com/${TEST_FIREBASE_PROJECT_ID}`,
    sub: overrides.uid ?? 'user-1',
    uid: overrides.uid ?? 'user-1',
    email: overrides.email ?? 'member@example.com',
    email_verified: overrides.email_verified ?? true,
    ...overrides,
  } as DecodedIdToken;
}

const TEST_TOKENS: Record<string, DecodedIdToken> = {
  'token-member': makeDecodedToken({
    uid: 'uid-member-1',
    email: 'member@example.com',
    email_verified: true,
    role: 'MEMBER',
  }),
  'token-member-active': makeDecodedToken({
    uid: 'uid-member-active',
    email: 'active-member@example.com',
    email_verified: true,
    role: 'MEMBER',
    accountStatus: 'ACTIVE',
  }),
  'token-admin-unverified': makeDecodedToken({
    uid: 'uid-admin-unverified',
    email: 'admin-unverified@example.com',
    email_verified: true,
    role: 'ADMIN',
  }),
  'token-suspended-member': makeDecodedToken({
    uid: 'uid-suspended-member',
    email: 'suspended@example.com',
    email_verified: true,
    role: 'MEMBER',
    accountStatus: 'SUSPENDED',
  }),
  'token-suspended-admin': makeDecodedToken({
    uid: 'uid-suspended-admin',
    email: 'revoked-admin@example.com',
    email_verified: true,
    role: 'ADMIN',
    accountStatus: 'SUSPENDED',
  }),
  'token-closed-editor': makeDecodedToken({
    uid: 'uid-closed-editor',
    email: 'closed-editor@example.com',
    email_verified: true,
    role: 'RESEARCH_EDITOR',
    accountStatus: 'CLOSED',
  }),
  'token-support': makeDecodedToken({
    uid: 'uid-support-1',
    email: 'support@example.com',
    email_verified: true,
    role: 'SUPPORT_STAFF',
    accountStatus: 'ACTIVE',
  }),
  'token-editor': makeDecodedToken({
    uid: 'uid-editor-1',
    email: 'editor@example.com',
    email_verified: true,
    role: 'RESEARCH_EDITOR',
    accountStatus: 'ACTIVE',
  }),
  'token-admin': makeDecodedToken({
    uid: 'uid-admin-1',
    email: 'admin@example.com',
    email_verified: true,
    role: 'ADMIN',
    accountStatus: 'ACTIVE',
  }),
  'token-superadmin': makeDecodedToken({
    uid: 'uid-super-1',
    email: BOOTSTRAPPED_SUPER_ADMIN_EMAIL.toUpperCase(),
    email_verified: true,
    role: 'SUPER_ADMIN',
    accountStatus: 'ACTIVE',
  }),
  'token-bootstrap-no-role-claim': makeDecodedToken({
    uid: 'uid-boot-no-claim',
    email: BOOTSTRAPPED_SUPER_ADMIN_EMAIL.toUpperCase(),
    email_verified: true,
  }),
  'token-unverified-superadmin': makeDecodedToken({
    uid: 'uid-unverified-super',
    email: BOOTSTRAPPED_SUPER_ADMIN_EMAIL,
    email_verified: false,
  }),
  'token-pending-member': makeDecodedToken({
    uid: 'uid-pending-member',
    email: 'pending@example.com',
    email_verified: true,
    role: 'MEMBER',
    accountStatus: 'PENDING_VERIFICATION',
  }),
  'token-malformed-status': makeDecodedToken({
    uid: 'uid-malformed-status',
    email: 'malformed@example.com',
    email_verified: true,
    role: 'ADMIN',
    accountStatus: 'LOCKED_UNKNOWN',
  }),
  'token-bootstrap-demoted-member': makeDecodedToken({
    uid: 'uid-boot-demoted-member',
    email: BOOTSTRAPPED_SUPER_ADMIN_EMAIL,
    email_verified: true,
    role: 'MEMBER',
    accountStatus: 'ACTIVE',
  }),
  'token-bootstrap-demoted-admin': makeDecodedToken({
    uid: 'uid-boot-demoted-admin',
    email: BOOTSTRAPPED_SUPER_ADMIN_EMAIL,
    email_verified: true,
    role: 'ADMIN',
    accountStatus: 'ACTIVE',
  }),
};

function makeCompleteChecklist(
  overrides: Partial<VerificationChecklist> = {}
): VerificationChecklist {
  return {
    registrationEligibilityVerified: true,
    entityDisclosuresRecorded: true,
    qualificationsVerified: true,
    complianceOfficerRecorded: true,
    clientDocumentationApproved: true,
    riskDisclosuresApproved: true,
    feeStructureApproved: true,
    auditProceduresEstablished: true,
    legalSignOffCompleted: true,
    ...overrides,
  };
}

async function startTestServer(options?: Parameters<typeof createApp>[0]) {
  const app = createApp({
    tokenVerifier: async (token: string) => {
      const decoded = TEST_TOKENS[token];
      if (!decoded) {
        throw new Error('INVALID_TOKEN');
      }
      return decoded;
    },
    enquiryWriter: async ({ referenceId }) => ({ persisted: true, documentId: referenceId }),
    compliancePersister: async () => ({ auditLogId: 'AUD-TEST-COMP' }),
    ...options,
  });

  const server = await new Promise<http.Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const port = (server.address() as AddressInfo).port;
  return {
    server,
    baseUrl: `http://127.0.0.1:${port}`,
  };
}

describe('ALFA RESEARCH — Phase 2C Backend Security & Authorization Unit/Integration Tests', () => {
  let server: http.Server;
  let baseUrl: string;

  beforeAll(async () => {
    const started = await startTestServer();
    server = started.server;
    baseUrl = started.baseUrl;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  describe('1. Authentication, Suspension Cutoff & Anti-Spoofing', () => {
    it('rejects unauthenticated requests to /api/auth/me with 401', async () => {
      const res = await fetch(`${baseUrl}/api/auth/me`);
      expect(res.status).toBe(401);
      const body = (await res.json()) as { error: string };
      expect(body.error).toBe('UNAUTHENTICATED');
    });

    it('rejects invalid Bearer tokens with 401', async () => {
      const res = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: 'Bearer forged-invalid-token' },
      });
      expect(res.status).toBe(401);
      const body = (await res.json()) as { error: string };
      expect(body.error).toBe('INVALID_CREDENTIALS');
    });

    it('returns explicit UNVERIFIED status when accountStatus cannot be verified, honors explicit ACTIVE claims, and ignores spoofed client role headers', async () => {
      const res = await fetch(`${baseUrl}/api/auth/me`, {
        headers: {
          Authorization: 'Bearer token-member',
          'x-user-role': 'SUPER_ADMIN',
          'x-role': 'ADMIN',
        },
      });
      expect(res.status).toBe(200);
      const body = (await res.json()) as {
        uid: string;
        role: string;
        status: string;
        roleSource: string;
        permissions: string[];
      };
      expect(body.uid).toBe('uid-member-1');
      expect(body.role).toBe('MEMBER');
      expect(body.status).toBe('UNVERIFIED');
      expect(body.roleSource).toBe('token_claims_status_unverified');
      expect(body.permissions).toEqual([]);

      // Unverified staff token fails closed to MEMBER + UNVERIFIED on /api/auth/me and is blocked on privileged routes
      const unverifiedAdminMe = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: 'Bearer token-admin-unverified' },
      });
      expect(unverifiedAdminMe.status).toBe(200);
      const unverifiedAdminBody = (await unverifiedAdminMe.json()) as {
        role: string;
        status: string;
        roleSource: string;
        permissions: string[];
      };
      expect(unverifiedAdminBody.role).toBe('MEMBER');
      expect(unverifiedAdminBody.status).toBe('UNVERIFIED');
      expect(unverifiedAdminBody.roleSource).toBe('token_claims_status_unverified');
      expect(unverifiedAdminBody.permissions).toEqual([]);

      const unverifiedAdminOverview = await fetch(`${baseUrl}/api/admin/overview`, {
        headers: { Authorization: 'Bearer token-admin-unverified' },
      });
      expect(unverifiedAdminOverview.status).toBe(403);
      expect(((await unverifiedAdminOverview.json()) as { error: string }).error).toBe(
        'ACCOUNT_INACTIVE'
      );

      // Explicit ACTIVE claim is recognized honestly
      const activeRes = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: 'Bearer token-member-active' },
      });
      expect(activeRes.status).toBe(200);
      const activeBody = (await activeRes.json()) as {
        uid: string;
        role: string;
        status: string;
      };
      expect(activeBody.uid).toBe('uid-member-active');
      expect(activeBody.role).toBe('MEMBER');
      expect(activeBody.status).toBe('ACTIVE');
    });

    it('immediately blocks SUSPENDED and CLOSED accounts (even with unexpired ADMIN/EDITOR claims) with 403 ACCOUNT_INACTIVE', async () => {
      const suspendedMemberRes = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: 'Bearer token-suspended-member' },
      });
      expect(suspendedMemberRes.status).toBe(403);
      expect(((await suspendedMemberRes.json()) as { error: string }).error).toBe(
        'ACCOUNT_INACTIVE'
      );

      const suspendedAdminRes = await fetch(`${baseUrl}/api/admin/overview`, {
        headers: { Authorization: 'Bearer token-suspended-admin' },
      });
      expect(suspendedAdminRes.status).toBe(403);
      expect(((await suspendedAdminRes.json()) as { error: string }).error).toBe(
        'ACCOUNT_INACTIVE'
      );

      const closedEditorRes = await fetch(`${baseUrl}/api/research/drafts`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer token-closed-editor',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          symbol: 'INFY',
          segment: 'EQUITY_CASH',
          direction: 'LONG',
          rationale: 'Closed editor attempting to submit a research draft should be blocked.',
        }),
      });
      expect(closedEditorRes.status).toBe(403);
      expect(((await closedEditorRes.json()) as { error: string }).error).toBe('ACCOUNT_INACTIVE');
    });

    it('downgrades unverified bootstrapped Super Admin email strictly to MEMBER', async () => {
      const resolved = resolveTrustedRoleFromToken(TEST_TOKENS['token-unverified-superadmin']);
      expect(resolved).toBe('MEMBER');

      const res = await fetch(`${baseUrl}/api/admin/overview`, {
        headers: { Authorization: 'Bearer token-unverified-superadmin' },
      });
      expect(res.status).toBe(403);
    });

    it('H-1: eliminates implicit email-only Super Admin elevation on backend tokens and client role resolution (fails closed on missing profile or profileError)', async () => {
      // Verified bootstrap email WITHOUT explicit SUPER_ADMIN role claim MUST resolve to MEMBER
      expect(resolveTrustedRoleFromToken(TEST_TOKENS['token-bootstrap-no-role-claim'])).toBe(
        'MEMBER'
      );

      const adminRes = await fetch(`${baseUrl}/api/admin/overview`, {
        headers: { Authorization: 'Bearer token-bootstrap-no-role-claim' },
      });
      expect(adminRes.status).toBe(403);

      // Client role resolution MUST fail closed to MEMBER on missing profile or transient profileError
      const verifiedBootstrapUser = {
        uid: 'uid-boot-client',
        email: BOOTSTRAPPED_SUPER_ADMIN_EMAIL,
        emailVerified: true,
      } as unknown as User;
      const activeSuperProfile: UserProfile = {
        uid: 'uid-boot-client',
        email: BOOTSTRAPPED_SUPER_ADMIN_EMAIL,
        displayName: 'Founder',
        role: 'SUPER_ADMIN',
        status: 'ACTIVE',
        emailVerified: true,
        termsAccepted: true,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      expect(resolveEffectiveClientRole(null, verifiedBootstrapUser, null)).toBe('MEMBER');
      expect(
        resolveEffectiveClientRole(activeSuperProfile, verifiedBootstrapUser, 'Firestore timeout')
      ).toBe('MEMBER');
      expect(
        resolveEffectiveClientRole(
          { ...activeSuperProfile, status: 'SUSPENDED' },
          verifiedBootstrapUser,
          null
        )
      ).toBe('MEMBER');
      expect(resolveEffectiveClientRole(activeSuperProfile, verifiedBootstrapUser, null)).toBe(
        'SUPER_ADMIN'
      );
    });

    it('returns 503 ADMIN_IAM_UNAVAILABLE instead of 401 when Firebase Auth IAM rejects token verification', async () => {
      const iamErrServer = await startTestServer({
        tokenVerifier: async () => {
          const err = new Error('Insufficient permission to access Auth') as Error & {
            code: string;
          };
          err.code = 'auth/insufficient-permission';
          throw err;
        },
      });
      try {
        const res = await fetch(`${iamErrServer.baseUrl}/api/auth/me`, {
          headers: { Authorization: 'Bearer any-valid-looking-token' },
        });
        expect(res.status).toBe(503);
        const body = (await res.json()) as { error: string; requiredIamRoles: string[] };
        expect(body.error).toBe('ADMIN_IAM_UNAVAILABLE');
        expect(body.requiredIamRoles).toContain('roles/firebaseauth.admin');
      } finally {
        await new Promise<void>((resolve) => iamErrServer.server.close(() => resolve()));
      }
    });

    it('rejects PENDING_VERIFICATION and malformed/unknown account statuses with 403 ACCOUNT_INACTIVE across protected routes', async () => {
      const pendingMe = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: 'Bearer token-pending-member' },
      });
      expect(pendingMe.status).toBe(403);
      expect(((await pendingMe.json()) as { error: string }).error).toBe('ACCOUNT_INACTIVE');

      const malformedAdmin = await fetch(`${baseUrl}/api/admin/overview`, {
        headers: { Authorization: 'Bearer token-malformed-status' },
      });
      expect(malformedAdmin.status).toBe(403);
      expect(((await malformedAdmin.json()) as { error: string }).error).toBe('ACCOUNT_INACTIVE');

      // Also verify authoritative Firestore PENDING_VERIFICATION & INVALID status fail closed
      const pendingServer = await startTestServer({
        userAccessResolver: async (decoded) => {
          if (decoded.uid === 'uid-member-1') {
            return {
              role: 'MEMBER',
              status: 'PENDING_VERIFICATION',
              exists: true,
              source: 'firestore_and_claims',
            };
          }
          return {
            role: 'MEMBER',
            status: 'INVALID',
            exists: true,
            source: 'firestore_and_claims',
          };
        },
      });
      try {
        const resPending = await fetch(`${pendingServer.baseUrl}/api/auth/me`, {
          headers: { Authorization: 'Bearer token-member' },
        });
        expect(resPending.status).toBe(403);
        expect(((await resPending.json()) as { error: string }).error).toBe('ACCOUNT_INACTIVE');

        const resInvalid = await fetch(`${pendingServer.baseUrl}/api/admin/overview`, {
          headers: { Authorization: 'Bearer token-admin' },
        });
        expect(resInvalid.status).toBe(403);
        expect(((await resInvalid.json()) as { error: string }).error).toBe('ACCOUNT_INACTIVE');
      } finally {
        await new Promise<void>((resolve) => pendingServer.server.close(() => resolve()));
      }
    });

    it('never elevates bootstrapped email above an explicit MEMBER or ADMIN role claim or existing Firestore profile', async () => {
      expect(resolveTrustedRoleFromToken(TEST_TOKENS['token-bootstrap-demoted-member'])).toBe(
        'MEMBER'
      );
      expect(resolveTrustedRoleFromToken(TEST_TOKENS['token-bootstrap-demoted-admin'])).toBe(
        'ADMIN'
      );

      // Demoted MEMBER with bootstrap email cannot access admin overview
      const demotedMemberRes = await fetch(`${baseUrl}/api/admin/overview`, {
        headers: { Authorization: 'Bearer token-bootstrap-demoted-member' },
      });
      expect(demotedMemberRes.status).toBe(403);

      // Demoted ADMIN with bootstrap email can access admin overview, but CANNOT manage compliance (SUPER_ADMIN only)
      const demotedAdminOverview = await fetch(`${baseUrl}/api/admin/overview`, {
        headers: { Authorization: 'Bearer token-bootstrap-demoted-admin' },
      });
      expect(demotedAdminOverview.status).toBe(200);
      const demotedAdminComp = await fetch(`${baseUrl}/api/compliance/settings`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer token-bootstrap-demoted-admin',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          regulatoryStatus: 'DEVELOPMENT_EDUCATIONAL',
          registrationVerified: false,
          requiredDisclosuresApproved: false,
          legalReviewCompleted: false,
          paidResearchDistributionEnabled: false,
          paidSubscriptionCollectionEnabled: false,
          verificationChecklist: createDefaultComplianceConfig().verificationChecklist,
        }),
      });
      expect(demotedAdminComp.status).toBe(403);
    });
  });

  describe('2. Unified RBAC, Super Admin Protection & Firestore-Backend Role Agreement', () => {
    it('reconciles backend API role and suspension state directly with authoritative Firestore user record', async () => {
      const firestoreUserStore: Record<string, { role: UserRole; status: AccountStatus }> = {
        'uid-member-1': { role: 'RESEARCH_EDITOR', status: 'ACTIVE' },
        'uid-admin-1': { role: 'ADMIN', status: 'SUSPENDED' },
      };

      const reconciled = await startTestServer({
        userAccessResolver: async (decoded) => {
          const rec = firestoreUserStore[decoded.uid];
          if (!rec) {
            return { role: 'MEMBER', status: 'ACTIVE', exists: false, source: 'firestore_and_claims' };
          }
          return {
            role: rec.status === 'ACTIVE' ? rec.role : 'MEMBER',
            status: rec.status,
            exists: true,
            source: 'firestore_and_claims',
          };
        },
      });

      try {
        // Member promoted in Firestore is immediately recognized as RESEARCH_EDITOR on backend API
        const meRes = await fetch(`${reconciled.baseUrl}/api/auth/me`, {
          headers: { Authorization: 'Bearer token-member' },
        });
        expect(meRes.status).toBe(200);
        const meBody = (await meRes.json()) as { role: string; roleSource: string };
        expect(meBody.role).toBe('RESEARCH_EDITOR');
        expect(meBody.roleSource).toBe('firestore_and_claims');

        // Admin suspended in Firestore immediately loses API access even with valid ADMIN JWT
        const suspendedAdminRes = await fetch(`${reconciled.baseUrl}/api/admin/overview`, {
          headers: { Authorization: 'Bearer token-admin' },
        });
        expect(suspendedAdminRes.status).toBe(403);
        expect(((await suspendedAdminRes.json()) as { error: string }).error).toBe(
          'ACCOUNT_INACTIVE'
        );
      } finally {
        await new Promise<void>((resolve) => reconciled.server.close(() => resolve()));
      }
    });

    it('protects bootstrapped Super Admin (saurav3498@gmail.com) and peer Admins from ADMIN suspension or downgrade', () => {
      // Even when bootstrapped Super Admin doc still has role MEMBER before promotion, ADMIN cannot suspend it
      expect(
        canUpdateAccountStatus('ADMIN', 'MEMBER', {
          targetEmail: 'SAURAV3498@GMAIL.COM',
        }).allowed
      ).toBe(false);

      // ADMIN cannot suspend a peer ADMIN or SUPER_ADMIN
      expect(canUpdateAccountStatus('ADMIN', 'ADMIN').allowed).toBe(false);
      expect(canUpdateAccountStatus('ADMIN', 'SUPER_ADMIN').allowed).toBe(false);

      // ADMIN can suspend ordinary MEMBER / SUPPORT_STAFF / RESEARCH_EDITOR
      expect(canUpdateAccountStatus('ADMIN', 'MEMBER', { targetEmail: 'user@example.com' }).allowed).toBe(true);

      // Last active SUPER_ADMIN cannot be demoted or suspended without an established replacement
      expect(
        canChangeUserRole('SUPER_ADMIN', 'SUPER_ADMIN', 'MEMBER', {
          targetEmail: BOOTSTRAPPED_SUPER_ADMIN_EMAIL,
          hasOtherSuperAdmin: false,
        }).allowed
      ).toBe(false);
      expect(
        canChangeUserRole('SUPER_ADMIN', 'SUPER_ADMIN', 'MEMBER', {
          targetEmail: BOOTSTRAPPED_SUPER_ADMIN_EMAIL,
          hasOtherSuperAdmin: true,
        }).allowed
      ).toBe(true);
    });

    it('enforces role-scoped audit event types', () => {
      expect(isAuditEventAllowedForRole('SUPPORT_STAFF', 'ENQUIRY_STATUS_CHANGED')).toBe(true);
      expect(isAuditEventAllowedForRole('SUPPORT_STAFF', 'COMPLIANCE_SETTING_CHANGED')).toBe(false);
      expect(isAuditEventAllowedForRole('RESEARCH_EDITOR', 'RESEARCH_WORKFLOW_ACTION')).toBe(true);
      expect(isAuditEventAllowedForRole('RESEARCH_EDITOR', 'USER_ROLE_CHANGED')).toBe(false);
      expect(isAuditEventAllowedForRole('MEMBER', 'ADMIN_SENSITIVE_ACCESS')).toBe(false);
      expect(isAuditEventAllowedForRole('SUPER_ADMIN', 'COMPLIANCE_SETTING_CHANGED')).toBe(true);
    });

    it('blocks MEMBER from admin routes, blocks self-role escalation, and fails honestly with 503 when Admin IAM is unavailable', async () => {
      const memberRes = await fetch(`${baseUrl}/api/admin/overview`, {
        headers: { Authorization: 'Bearer token-member' },
      });
      expect(memberRes.status).toBe(403);

      // Self role mutation blocked even for SUPER_ADMIN
      const selfRoleRes = await fetch(`${baseUrl}/api/admin/users/access`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer token-superadmin',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ targetUid: 'uid-super-1', nextRole: 'ADMIN' }),
      });
      expect(selfRoleRes.status).toBe(403);
      expect(((await selfRoleRes.json()) as { error: string }).error).toBe(
        'FORBIDDEN_SELF_ROLE_CHANGE'
      );

      // Without FIREBASE_ADMIN_IAM_ENABLED=true, default server honestly reports 503 ADMIN_IAM_UNAVAILABLE
      const iamBlockedRes = await fetch(`${baseUrl}/api/admin/users/access`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer token-superadmin',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ targetUid: 'uid-member-1', nextRole: 'RESEARCH_EDITOR' }),
      });
      expect(iamBlockedRes.status).toBe(503);
      const iamBody = (await iamBlockedRes.json()) as { error: string; requiredIamRoles: string[] };
      expect(iamBody.error).toBe('ADMIN_IAM_UNAVAILABLE');
      expect(iamBody.requiredIamRoles).toContain('roles/firebaseauth.admin');
    });

    it('blocks SUPPORT_STAFF from drafts/publishing, blocks RESEARCH_EDITOR from publishing/compliance, and blocks ADMIN from SUPER_ADMIN escalation', async () => {
      const supportDraft = await fetch(`${baseUrl}/api/research/drafts`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer token-support',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          symbol: 'NIFTY50',
          segment: 'EQUITY_CASH',
          direction: 'LONG',
          rationale: 'Illustrative structural valuation and momentum framework check.',
        }),
      });
      expect(supportDraft.status).toBe(403);

      const editorDraft = await fetch(`${baseUrl}/api/research/drafts`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer token-editor',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          symbol: 'RELIANCE',
          segment: 'EQUITY_CASH',
          direction: 'LONG',
          rationale: 'Illustrative multi-factor fundamental and technical research structure.',
        }),
      });
      expect(editorDraft.status).toBe(201);

      const editorPublish = await fetch(`${baseUrl}/api/research/publish`, {
        method: 'POST',
        headers: { Authorization: 'Bearer token-editor' },
      });
      expect(editorPublish.status).toBe(403);

      const adminRoleEsc = await fetch(`${baseUrl}/api/admin/roles/evaluate`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer token-admin',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          targetUid: 'uid-member-1',
          currentTargetRole: 'MEMBER',
          nextRole: 'SUPER_ADMIN',
        }),
      });
      expect(adminRoleEsc.status).toBe(403);

      expect(hasPermission('SUPER_ADMIN', 'compliance:manage')).toBe(true);
      expect(hasPermission('ADMIN', 'compliance:manage')).toBe(false);
    });
  });

  describe('3. Server-Enforced Regulatory Gate, Billing Isolation & Compliance Integrity', () => {
    it('keeps paidResearchDistributionEnabled and paidSubscriptionCollectionEnabled false by default and fails closed when config is null', async () => {
      const defaults = createDefaultComplianceConfig();
      expect(defaults.paidResearchDistributionEnabled).toBe(false);
      expect(defaults.paidSubscriptionCollectionEnabled).toBe(false);
      expect(isRegulatedResearchPermitted(null)).toBe(false);
      expect(isPaidSubscriptionPermitted(null)).toBe(false);

      const res = await fetch(`${baseUrl}/api/compliance/status`);
      expect(res.status).toBe(200);
      const body = (await res.json()) as {
        regulatoryStatus: string;
        paidResearchDistributionEnabled: boolean;
        paidSubscriptionCollectionEnabled: boolean;
      };
      expect(body.regulatoryStatus).toBe('DEVELOPMENT_EDUCATIONAL');
      expect(body.paidResearchDistributionEnabled).toBe(false);
      expect(body.paidSubscriptionCollectionEnabled).toBe(false);
    });

    it('blocks paid subscription entitlements, payment writes, regulated research, and partial compliance updates while gate is closed', async () => {
      // Regulated endpoints locked
      expect((await fetch(`${baseUrl}/api/regulated/research-calls`)).status).toBe(403);
      expect(
        (await fetch(`${baseUrl}/api/regulated/subscriptions/checkout`, { method: 'POST' })).status
      ).toBe(403);

      // Paid subscription creation blocked while gate disabled
      const paidSubRes = await fetch(`${baseUrl}/api/billing/subscriptions`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer token-superadmin',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          uid: 'uid-member-1',
          planId: 'equity-cash',
          billingPeriod: 'monthly',
          status: 'ACTIVE',
        }),
      });
      expect(paidSubRes.status).toBe(403);
      expect(((await paidSubRes.json()) as { error: string }).error).toBe('REGULATORY_GATE_LOCKED');

      // Payment ledger write blocked while gate disabled
      const payRes = await fetch(`${baseUrl}/api/billing/payments`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer token-superadmin',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          uid: 'uid-member-1',
          subscriptionId: 'uid-member-1',
          amountInr: 4999,
          provider: 'razorpay_test',
          providerOrderId: 'order_test_1',
          status: 'CAPTURED',
        }),
      });
      expect(payRes.status).toBe(403);
      expect(((await payRes.json()) as { error: string }).error).toBe('REGULATORY_GATE_LOCKED');

      // Partial verification compliance update rejected
      expect(
        validateComplianceUpdate({
          regulatoryStatus: 'AUTHORIZED_RESEARCH',
          registrationVerified: true,
          requiredDisclosuresApproved: false,
          legalReviewCompleted: true,
          paidResearchDistributionEnabled: true,
          paidSubscriptionCollectionEnabled: false,
        }).valid
      ).toBe(false);

      const compRes = await fetch(`${baseUrl}/api/compliance/settings`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer token-superadmin',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          regulatoryStatus: 'AUTHORIZED_RESEARCH',
          registrationVerified: true,
          requiredDisclosuresApproved: false,
          legalReviewCompleted: false,
          paidResearchDistributionEnabled: true,
          paidSubscriptionCollectionEnabled: true,
          verificationChecklist: makeCompleteChecklist(),
        }),
      });
      expect(compRes.status).toBe(403);
      expect(((await compRes.json()) as { error: string }).error).toBe(
        'COMPLIANCE_INVARIANT_VIOLATION'
      );
    });

    it('enforces exact 9-item verificationChecklist parity across complianceService and POST /api/compliance/settings', async () => {
      const fullChecklist = makeCompleteChecklist();
      const fullConfig = {
        ...createDefaultComplianceConfig(),
        regulatoryStatus: 'AUTHORIZED_RESEARCH' as const,
        registrationVerified: true,
        requiredDisclosuresApproved: true,
        legalReviewCompleted: true,
        paidResearchDistributionEnabled: true,
        paidSubscriptionCollectionEnabled: true,
        verificationChecklist: fullChecklist,
      };
      expect(isRegulatedResearchPermitted(fullConfig)).toBe(true);
      expect(isPaidSubscriptionPermitted(fullConfig)).toBe(true);

      // Every single one of the 9 checklist items being false MUST fail closed for BOTH gates
      for (const key of VERIFICATION_CHECKLIST_KEYS) {
        const partial = {
          ...fullConfig,
          verificationChecklist: makeCompleteChecklist({ [key]: false }),
        };
        expect(isRegulatedResearchPermitted(partial)).toBe(false);
        expect(isPaidSubscriptionPermitted(partial)).toBe(false);
        expect(validateComplianceUpdate(partial).valid).toBe(false);
      }

      // Isolated server so updating compliance does not affect other suites
      const compServer = await startTestServer();
      try {
        // 1. Missing key (8/9) rejected with 400 VALIDATION_ERROR
        const missingOne: Record<string, unknown> = { ...fullChecklist };
        delete missingOne.legalSignOffCompleted;
        const missingRes = await fetch(`${compServer.baseUrl}/api/compliance/settings`, {
          method: 'POST',
          headers: {
            Authorization: 'Bearer token-superadmin',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            regulatoryStatus: 'AUTHORIZED_RESEARCH',
            registrationVerified: true,
            requiredDisclosuresApproved: true,
            legalReviewCompleted: true,
            paidResearchDistributionEnabled: true,
            paidSubscriptionCollectionEnabled: true,
            verificationChecklist: missingOne,
          }),
        });
        expect(missingRes.status).toBe(400);

        // 2. Non-boolean checklist value rejected with 400 VALIDATION_ERROR
        const nonBoolRes = await fetch(`${compServer.baseUrl}/api/compliance/settings`, {
          method: 'POST',
          headers: {
            Authorization: 'Bearer token-superadmin',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            regulatoryStatus: 'AUTHORIZED_RESEARCH',
            registrationVerified: true,
            requiredDisclosuresApproved: true,
            legalReviewCompleted: true,
            paidResearchDistributionEnabled: true,
            paidSubscriptionCollectionEnabled: true,
            verificationChecklist: { ...fullChecklist, legalSignOffCompleted: 'true' },
          }),
        });
        expect(nonBoolRes.status).toBe(400);

        // 3. Unknown extra checklist key rejected with 400 VALIDATION_ERROR (.strict())
        const extraKeyRes = await fetch(`${compServer.baseUrl}/api/compliance/settings`, {
          method: 'POST',
          headers: {
            Authorization: 'Bearer token-superadmin',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            regulatoryStatus: 'DEVELOPMENT_EDUCATIONAL',
            registrationVerified: false,
            requiredDisclosuresApproved: false,
            legalReviewCompleted: false,
            paidResearchDistributionEnabled: false,
            paidSubscriptionCollectionEnabled: false,
            verificationChecklist: { ...fullChecklist, fabricatedApproval: true },
          }),
        });
        expect(extraKeyRes.status).toBe(400);

        // 4. All 9 booleans valid, but one is false while enabling paid research -> 403 COMPLIANCE_INVARIANT_VIOLATION
        const incompleteEnableRes = await fetch(`${compServer.baseUrl}/api/compliance/settings`, {
          method: 'POST',
          headers: {
            Authorization: 'Bearer token-superadmin',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            regulatoryStatus: 'AUTHORIZED_RESEARCH',
            registrationVerified: true,
            requiredDisclosuresApproved: true,
            legalReviewCompleted: true,
            paidResearchDistributionEnabled: true,
            paidSubscriptionCollectionEnabled: false,
            verificationChecklist: makeCompleteChecklist({ auditProceduresEstablished: false }),
          }),
        });
        expect(incompleteEnableRes.status).toBe(403);
        expect(((await incompleteEnableRes.json()) as { error: string }).error).toBe(
          'COMPLIANCE_INVARIANT_VIOLATION'
        );

        // 5. Valid 9-item verificationChecklist accepted without dropping fields
        let persistedChecklist: VerificationChecklist | undefined;
        const captureServer = await startTestServer({
          compliancePersister: async ({ nextConfig }) => {
            persistedChecklist = nextConfig.verificationChecklist;
            return { auditLogId: 'AUD-CHECKLIST-OK' };
          },
        });
        try {
          const validRes = await fetch(`${captureServer.baseUrl}/api/compliance/settings`, {
            method: 'POST',
            headers: {
              Authorization: 'Bearer token-superadmin',
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              regulatoryStatus: 'AUTHORIZED_RESEARCH',
              registrationVerified: true,
              requiredDisclosuresApproved: true,
              legalReviewCompleted: true,
              paidResearchDistributionEnabled: true,
              paidSubscriptionCollectionEnabled: true,
              verificationChecklist: fullChecklist,
            }),
          });
          expect(validRes.status).toBe(200);
          const validBody = (await validRes.json()) as {
            compliance: {
              verificationChecklist: VerificationChecklist;
              verificationSummary: { completed: number; total: number };
            };
          };
          expect(validBody.compliance.verificationSummary).toEqual({ completed: 9, total: 9 });
          expect(validBody.compliance.verificationChecklist).toEqual(fullChecklist);
          expect(persistedChecklist).toEqual(fullChecklist);
        } finally {
          await new Promise<void>((resolve) => captureServer.server.close(() => resolve()));
        }
      } finally {
        await new Promise<void>((resolve) => compServer.server.close(() => resolve()));
      }
    });

    it('fails closed when authoritative compliance state loader throws or returns null', async () => {
      const brokenCompServer = await startTestServer({
        complianceLoader: async () => {
          throw new Error('FIRESTORE_READ_FAILURE');
        },
      });
      try {
        // Public compliance status degrades safely to DEVELOPMENT_EDUCATIONAL with all gates false
        const statusRes = await fetch(`${brokenCompServer.baseUrl}/api/compliance/status`);
        expect(statusRes.status).toBe(200);
        const statusBody = (await statusRes.json()) as {
          regulatoryStatus: string;
          paidResearchDistributionEnabled: boolean;
          paidSubscriptionCollectionEnabled: boolean;
        };
        expect(statusBody.regulatoryStatus).toBe('DEVELOPMENT_EDUCATIONAL');
        expect(statusBody.paidResearchDistributionEnabled).toBe(false);
        expect(statusBody.paidSubscriptionCollectionEnabled).toBe(false);

        // Regulated & billing routes strictly return 403 REGULATORY_GATE_LOCKED
        expect(
          (await fetch(`${brokenCompServer.baseUrl}/api/regulated/research-calls`)).status
        ).toBe(403);
        expect(
          (
            await fetch(`${brokenCompServer.baseUrl}/api/regulated/subscriptions/checkout`, {
              method: 'POST',
            })
          ).status
        ).toBe(403);
        const billingRes = await fetch(`${brokenCompServer.baseUrl}/api/billing/subscriptions`, {
          method: 'POST',
          headers: {
            Authorization: 'Bearer token-superadmin',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            uid: 'uid-member-1',
            planId: 'equity-cash',
            billingPeriod: 'monthly',
            status: 'ACTIVE',
          }),
        });
        expect(billingRes.status).toBe(403);
      } finally {
        await new Promise<void>((resolve) => brokenCompServer.server.close(() => resolve()));
      }
    });
  });

  describe('4. Server-Only Enquiry Persistence, Anti-Spam, Rate Limiting & Honest IAM Reporting', () => {
    it('rejects invalid payloads (400) and silently traps honeypot submissions without calling enquiryWriter', async () => {
      const badRes = await fetch(`${baseUrl}/api/enquiries`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: 'A',
          email: 'bad',
          phone: '12',
          subject: 'x',
          message: 'short',
          consentAccepted: false,
        }),
      });
      expect(badRes.status).toBe(400);

      let writerCalled = false;
      const trapServer = await startTestServer({
        enquiryWriter: async ({ referenceId }) => {
          writerCalled = true;
          return { persisted: true, documentId: referenceId };
        },
      });
      try {
        const trapRes = await fetch(`${trapServer.baseUrl}/api/enquiries`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fullName: 'Bot User',
            email: 'bot@example.com',
            phone: '+91 9876543210',
            category: 'general_enquiry',
            subject: 'Automated probe enquiry',
            message: 'This is a valid length message submitted by an automated bot script.',
            consentAccepted: true,
            companyWebsite: 'https://spam.invalid',
            elapsedMs: 5000,
          }),
        });
        expect(trapRes.status).toBe(200);
        expect(writerCalled).toBe(false);
      } finally {
        await new Promise<void>((resolve) => trapServer.server.close(() => resolve()));
      }
    });

    it('persists valid enquiries via server Admin SDK writer (201), rate-limits at 429, and honestly returns 503 when Admin IAM is unavailable', async () => {
      const validPayload = {
        fullName: 'Institutional Reader',
        email: 'reader@example.com',
        phone: '+91 9876543210',
        category: 'methodology_question',
        subject: 'Question on valuation methodology',
        message:
          'Could you clarify how sector relative multiples are structured in your framework?',
        consentAccepted: true,
        companyWebsite: '',
        elapsedMs: 4200,
      };

      const rateLimited = await startTestServer({ rateLimitMaxRequests: 2 });
      try {
        const r1 = await fetch(`${rateLimited.baseUrl}/api/enquiries`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(validPayload),
        });
        expect(r1.status).toBe(201);
        const body1 = (await r1.json()) as { persisted: boolean; deliveryMode: string };
        expect(body1.persisted).toBe(true);
        expect(body1.deliveryMode).toBe('server_admin_firestore');

        const r2 = await fetch(`${rateLimited.baseUrl}/api/enquiries`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(validPayload),
        });
        expect(r2.status).toBe(201);

        const r3 = await fetch(`${rateLimited.baseUrl}/api/enquiries`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(validPayload),
        });
        expect(r3.status).toBe(429);
      } finally {
        await new Promise<void>((resolve) => rateLimited.server.close(() => resolve()));
      }

      const noIamServer = await startTestServer({
        enquiryWriter: async () => {
          throw new AdminIamUnavailableError('writeEnquiryAsAdmin');
        },
      });
      try {
        const noIamRes = await fetch(`${noIamServer.baseUrl}/api/enquiries`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(validPayload),
        });
        expect(noIamRes.status).toBe(503);
        const noIamBody = (await noIamRes.json()) as {
          persisted: boolean;
          error: string;
          requiredIamRoles: string[];
        };
        expect(noIamBody.persisted).toBe(false);
        expect(noIamBody.error).toBe('ADMIN_IAM_UNAVAILABLE');
        expect(noIamBody.requiredIamRoles).toContain('roles/datastore.user');
      } finally {
        await new Promise<void>((resolve) => noIamServer.server.close(() => resolve()));
      }
    });
  });

  describe('5. Phase 2H — Dedicated One-Time First Super Admin Bootstrap (alfa-research)', () => {
    interface InMemoryBootstrapStore {
      users: Map<string, Record<string, unknown>>;
      bootstrapDoc: Record<string, unknown> | null;
      auditLogs: Map<string, Record<string, unknown>>;
      customClaims: Map<string, { role: string; accountStatus: string }>;
      txDelayMs?: number;
      txError?: Error;
      authError?: Error;
      txRuns: number;
    }

    function createStore(overrides: Partial<InMemoryBootstrapStore> = {}): InMemoryBootstrapStore {
      return {
        users: new Map(),
        bootstrapDoc: null,
        auditLogs: new Map(),
        customClaims: new Map(),
        txRuns: 0,
        ...overrides,
      };
    }

    function makeAlfaToken(
      overrides: Partial<DecodedIdToken> & {
        signInProvider?: string;
        projectId?: string;
        name?: string;
      } = {}
    ): DecodedIdToken {
      const projectId = overrides.projectId ?? BOOTSTRAP_TARGET_PROJECT_ID;
      const signInProvider = overrides.signInProvider ?? 'google.com';
      const now = Math.floor(Date.now() / 1000);
      return {
        aud: projectId,
        auth_time: now,
        exp: now + 3600,
        firebase: { identities: {}, sign_in_provider: signInProvider },
        iat: now,
        iss: `https://securetoken.google.com/${projectId}`,
        sub: overrides.uid ?? 'uid-saurav-alfa',
        uid: overrides.uid ?? 'uid-saurav-alfa',
        email: overrides.email ?? BOOTSTRAPPED_SUPER_ADMIN_EMAIL.toUpperCase(),
        email_verified: overrides.email_verified ?? true,
        name: overrides.name ?? 'Saurav Founder',
        ...overrides,
      } as DecodedIdToken;
    }

    function buildDeps(
      store: InMemoryBootstrapStore,
      extra: Partial<FirstSuperAdminBootstrapDeps> = {}
    ): FirstSuperAdminBootstrapDeps {
      return {
        isIamEnabled: () => true,
        resolveServerConfig: () => ({
          projectId: BOOTSTRAP_TARGET_PROJECT_ID,
          effectiveClientProjectId: BOOTSTRAP_TARGET_PROJECT_ID,
          firestoreDatabaseId: BOOTSTRAP_TARGET_DATABASE_ID,
          configSource: 'environment',
          clientServerProjectMismatch: false,
        }),
        verifyAuthUser: async () => {
          if (store.authError) throw store.authError;
          return {
            disabled: false,
            emailVerified: true,
            email: BOOTSTRAPPED_SUPER_ADMIN_EMAIL,
            displayName: 'Saurav Founder',
            hasGoogleProvider: true,
            googleProviderEmail: BOOTSTRAPPED_SUPER_ADMIN_EMAIL,
          };
        },
        runBootstrapTransaction: async ({ uid, email, displayName, auditLogId }) => {
          store.txRuns += 1;
          if (store.txDelayMs) {
            await new Promise((r) => setTimeout(r, store.txDelayMs));
          }
          if (store.txError) {
            throw store.txError;
          }
          if (store.bootstrapDoc !== null) {
            throw new BootstrapError(
              'BOOTSTRAP_ALREADY_RETIRED',
              409,
              'Super Admin bootstrap has already been permanently retired.'
            );
          }
          if (store.users.has(uid)) {
            throw new BootstrapError(
              'BOOTSTRAP_PROFILE_ALREADY_EXISTS',
              409,
              'A user profile already exists for this UID; one-time bootstrap is denied.'
            );
          }
          for (const rec of store.users.values()) {
            if (rec.role === 'SUPER_ADMIN') {
              throw new BootstrapError(
                'BOOTSTRAP_SUPER_ADMIN_EXISTS',
                409,
                'A Super Admin account already exists; initial bootstrap is permanently blocked.'
              );
            }
          }
          store.users.set(uid, {
            uid,
            email,
            displayName,
            role: 'SUPER_ADMIN',
            status: 'ACTIVE',
            emailVerified: true,
            termsAccepted: true,
          });
          store.bootstrapDoc = {
            retired: true,
            establishedSuperAdminUid: uid,
            establishedSuperAdminEmail: email,
            provider: 'google.com',
            retiredByUid: uid,
          };
          store.auditLogs.set(auditLogId, {
            eventType: 'USER_ROLE_CHANGED',
            actorUid: uid,
            actorRole: 'SUPER_ADMIN',
            targetCollection: 'users',
            targetId: uid,
            actionResult: 'SUCCESS',
          });
        },
        setCustomClaims: async (uid, claims) => {
          store.customClaims.set(uid, claims);
        },
        ...extra,
      };
    }

    async function startBootstrapServer(
      tokens: Record<string, DecodedIdToken>,
      store: InMemoryBootstrapStore,
      extraDeps?: Partial<FirstSuperAdminBootstrapDeps>,
      serverOverrides?: Parameters<typeof createApp>[0]
    ) {
      const deps = buildDeps(store, extraDeps);
      return startTestServer({
        isAdminIamEnabledFn: deps.isIamEnabled ?? (() => true),
        resolveServerConfigFn: deps.resolveServerConfig,
        bootstrapRateLimit: { maxPerIp: 50, maxGlobal: 100 },
        tokenVerifier: async (t) => {
          const decoded = tokens[t];
          if (!decoded) throw new Error('INVALID_TOKEN');
          return decoded;
        },
        bootstrapSuperAdminHandler: (decoded) => bootstrapFirstSuperAdminAsAdmin(decoded, deps),
        ...serverOverrides,
      });
    }

    it('succeeds once for verified Google alfa-research bootstrap token, creates profile + retirement marker + audit log + claims, and blocks replay', async () => {
      const store = createStore();
      const validToken = makeAlfaToken();
      const srv = await startBootstrapServer({ 'tok-ok': validToken }, store);

      try {
        const res = await fetch(`${srv.baseUrl}/api/admin/bootstrap-super-admin`, {
          method: 'POST',
          headers: { Authorization: 'Bearer tok-ok' },
        });
        expect(res.status).toBe(201);
        const body = (await res.json()) as {
          ok: boolean;
          uid: string;
          email: string;
          role: string;
          status: string;
          provider: string;
          projectId: string;
          databaseId: string;
          bootstrapRetired: boolean;
          claimsSynced: boolean;
          auditLogId: string;
        };
        expect(body.ok).toBe(true);
        expect(body.uid).toBe('uid-saurav-alfa');
        expect(body.email).toBe(BOOTSTRAPPED_SUPER_ADMIN_EMAIL);
        expect(body.role).toBe('SUPER_ADMIN');
        expect(body.status).toBe('ACTIVE');
        expect(body.provider).toBe('google.com');
        expect(body.projectId).toBe('alfa-research');
        expect(body.databaseId).toBe('(default)');
        expect(body.bootstrapRetired).toBe(true);
        expect(body.claimsSynced).toBe(true);
        expect(body.auditLogId).toMatch(/^AUD-/);

        // Authoritative store assertions
        expect(store.users.get('uid-saurav-alfa')).toMatchObject({
          uid: 'uid-saurav-alfa',
          email: BOOTSTRAPPED_SUPER_ADMIN_EMAIL,
          role: 'SUPER_ADMIN',
          status: 'ACTIVE',
          emailVerified: true,
        });
        expect(store.bootstrapDoc).toMatchObject({
          retired: true,
          establishedSuperAdminUid: 'uid-saurav-alfa',
          provider: 'google.com',
        });
        expect(store.auditLogs.size).toBe(1);
        expect(store.customClaims.get('uid-saurav-alfa')).toEqual({
          role: 'SUPER_ADMIN',
          accountStatus: 'ACTIVE',
        });

        // Immediate replay with the exact same valid token MUST be rejected with 409 BOOTSTRAP_ALREADY_RETIRED
        const replayRes = await fetch(`${srv.baseUrl}/api/admin/bootstrap-super-admin`, {
          method: 'POST',
          headers: { Authorization: 'Bearer tok-ok' },
        });
        expect(replayRes.status).toBe(409);
        expect(((await replayRes.json()) as { error: string }).error).toBe(
          'BOOTSTRAP_ALREADY_RETIRED'
        );
      } finally {
        await new Promise<void>((resolve) => srv.server.close(() => resolve()));
      }
    });

    it('rejects unauthenticated requests, untrusted request-body fields, wrong project, wrong email, unverified email, and non-Google provider', async () => {
      const store = createStore();
      const srv = await startBootstrapServer(
        {
          'tok-ok': makeAlfaToken(),
          'tok-wrong-project': makeAlfaToken({ projectId: 'omega-safeguard-r2sm5' }),
          'tok-wrong-email': makeAlfaToken({ email: 'other.admin@gmail.com' }),
          'tok-unverified': makeAlfaToken({ email_verified: false }),
          'tok-password': makeAlfaToken({ signInProvider: 'password' }),
        },
        store
      );

      try {
        // Missing auth -> 401
        const unauthRes = await fetch(`${srv.baseUrl}/api/admin/bootstrap-super-admin`, {
          method: 'POST',
        });
        expect(unauthRes.status).toBe(401);

        // Untrusted body fields -> 400 VALIDATION_ERROR (never accepts role/uid/email/status from body)
        const bodySpoofRes = await fetch(`${srv.baseUrl}/api/admin/bootstrap-super-admin`, {
          method: 'POST',
          headers: {
            Authorization: 'Bearer tok-ok',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            uid: 'spoofed-uid',
            role: 'SUPER_ADMIN',
            email: BOOTSTRAPPED_SUPER_ADMIN_EMAIL,
            retired: false,
          }),
        });
        expect(bodySpoofRes.status).toBe(400);
        expect(((await bodySpoofRes.json()) as { error: string }).error).toBe('VALIDATION_ERROR');

        // Wrong Firebase project token -> 403 BOOTSTRAP_PROJECT_MISMATCH
        const wrongProjRes = await fetch(`${srv.baseUrl}/api/admin/bootstrap-super-admin`, {
          method: 'POST',
          headers: { Authorization: 'Bearer tok-wrong-project' },
        });
        expect(wrongProjRes.status).toBe(403);
        expect(((await wrongProjRes.json()) as { error: string }).error).toBe(
          'BOOTSTRAP_PROJECT_MISMATCH'
        );

        // Wrong email -> 403 BOOTSTRAP_FORBIDDEN_EMAIL
        const wrongEmailRes = await fetch(`${srv.baseUrl}/api/admin/bootstrap-super-admin`, {
          method: 'POST',
          headers: { Authorization: 'Bearer tok-wrong-email' },
        });
        expect(wrongEmailRes.status).toBe(403);
        expect(((await wrongEmailRes.json()) as { error: string }).error).toBe(
          'BOOTSTRAP_FORBIDDEN_EMAIL'
        );

        // Unverified email -> 403 BOOTSTRAP_EMAIL_UNVERIFIED
        const unverifiedRes = await fetch(`${srv.baseUrl}/api/admin/bootstrap-super-admin`, {
          method: 'POST',
          headers: { Authorization: 'Bearer tok-unverified' },
        });
        expect(unverifiedRes.status).toBe(403);
        expect(((await unverifiedRes.json()) as { error: string }).error).toBe(
          'BOOTSTRAP_EMAIL_UNVERIFIED'
        );

        // Non-Google provider (password) -> 403 BOOTSTRAP_PROVIDER_NOT_ALLOWED
        const wrongProviderRes = await fetch(`${srv.baseUrl}/api/admin/bootstrap-super-admin`, {
          method: 'POST',
          headers: { Authorization: 'Bearer tok-password' },
        });
        expect(wrongProviderRes.status).toBe(403);
        expect(((await wrongProviderRes.json()) as { error: string }).error).toBe(
          'BOOTSTRAP_PROVIDER_NOT_ALLOWED'
        );

        // Zero side effects occurred across all rejected attempts
        expect(store.users.size).toBe(0);
        expect(store.bootstrapDoc).toBeNull();
        expect(store.auditLogs.size).toBe(0);
      } finally {
        await new Promise<void>((resolve) => srv.server.close(() => resolve()));
      }
    });

    it('rejects bootstrap when UID profile exists, when another Super Admin exists, or when retirement marker exists', async () => {
      // 1. Existing profile for UID
      const storeExistingProfile = createStore();
      storeExistingProfile.users.set('uid-saurav-alfa', {
        uid: 'uid-saurav-alfa',
        email: BOOTSTRAPPED_SUPER_ADMIN_EMAIL,
        role: 'MEMBER',
        status: 'ACTIVE',
      });
      const srvProfile = await startBootstrapServer(
        { 'tok-ok': makeAlfaToken() },
        storeExistingProfile
      );
      try {
        const res = await fetch(`${srvProfile.baseUrl}/api/admin/bootstrap-super-admin`, {
          method: 'POST',
          headers: { Authorization: 'Bearer tok-ok' },
        });
        expect(res.status).toBe(409);
        expect(((await res.json()) as { error: string }).error).toBe(
          'BOOTSTRAP_PROFILE_ALREADY_EXISTS'
        );
        expect(storeExistingProfile.users.get('uid-saurav-alfa')?.role).toBe('MEMBER');
        expect(storeExistingProfile.bootstrapDoc).toBeNull();
      } finally {
        await new Promise<void>((resolve) => srvProfile.server.close(() => resolve()));
      }

      // 2. Another Super Admin already exists
      const storeExistingSuper = createStore();
      storeExistingSuper.users.set('uid-other-super', {
        uid: 'uid-other-super',
        email: 'established@alfaresearch.in',
        role: 'SUPER_ADMIN',
        status: 'ACTIVE',
      });
      const srvSuper = await startBootstrapServer(
        { 'tok-ok': makeAlfaToken() },
        storeExistingSuper
      );
      try {
        const res = await fetch(`${srvSuper.baseUrl}/api/admin/bootstrap-super-admin`, {
          method: 'POST',
          headers: { Authorization: 'Bearer tok-ok' },
        });
        expect(res.status).toBe(409);
        expect(((await res.json()) as { error: string }).error).toBe(
          'BOOTSTRAP_SUPER_ADMIN_EXISTS'
        );
        expect(storeExistingSuper.users.has('uid-saurav-alfa')).toBe(false);
      } finally {
        await new Promise<void>((resolve) => srvSuper.server.close(() => resolve()));
      }

      // 3. Retirement marker already exists
      const storeRetired = createStore({
        bootstrapDoc: { retired: true, establishedSuperAdminUid: 'uid-prior' },
      });
      const srvRetired = await startBootstrapServer({ 'tok-ok': makeAlfaToken() }, storeRetired);
      try {
        const res = await fetch(`${srvRetired.baseUrl}/api/admin/bootstrap-super-admin`, {
          method: 'POST',
          headers: { Authorization: 'Bearer tok-ok' },
        });
        expect(res.status).toBe(409);
        expect(((await res.json()) as { error: string }).error).toBe('BOOTSTRAP_ALREADY_RETIRED');
        expect(storeRetired.users.size).toBe(0);
      } finally {
        await new Promise<void>((resolve) => srvRetired.server.close(() => resolve()));
      }
    });

    it('prevents concurrent bootstrap race conditions so strictly one request succeeds and the other is denied with 409', async () => {
      const store = createStore({ txDelayMs: 60 });
      const srv = await startBootstrapServer({ 'tok-ok': makeAlfaToken() }, store);

      try {
        const [r1, r2] = await Promise.all([
          fetch(`${srv.baseUrl}/api/admin/bootstrap-super-admin`, {
            method: 'POST',
            headers: { Authorization: 'Bearer tok-ok' },
          }),
          fetch(`${srv.baseUrl}/api/admin/bootstrap-super-admin`, {
            method: 'POST',
            headers: { Authorization: 'Bearer tok-ok' },
          }),
        ]);

        const statuses = [r1.status, r2.status].sort();
        expect(statuses).toEqual([201, 409]);
        const failedRes = r1.status === 409 ? r1 : r2;
        expect(((await failedRes.json()) as { error: string }).error).toBe(
          'BOOTSTRAP_CONCURRENT_REQUEST'
        );
        expect(store.txRuns).toBe(1);
        expect(store.users.size).toBe(1);
        expect(store.bootstrapDoc?.retired).toBe(true);
      } finally {
        await new Promise<void>((resolve) => srv.server.close(() => resolve()));
      }
    });

    it('fails closed when Admin IAM is disabled, when server targets old project, when Firestore fails, and blocks ordinary signup for bootstrap email', async () => {
      // 1. Default server (FIREBASE_ADMIN_IAM_ENABLED unset/false) fails honestly with 503 ADMIN_IAM_UNAVAILABLE
      const defaultServerRes = await fetch(`${baseUrl}/api/admin/bootstrap-super-admin`, {
        method: 'POST',
        headers: { Authorization: 'Bearer token-superadmin' },
      });
      expect(defaultServerRes.status).toBe(503);
      const iamBody = (await defaultServerRes.json()) as {
        error: string;
        requiredIamRoles: string[];
      };
      expect(iamBody.error).toBe('ADMIN_IAM_UNAVAILABLE');
      expect(iamBody.requiredIamRoles).toContain('roles/datastore.user');
      expect(iamBody.requiredIamRoles).toContain('roles/firebaseauth.admin');

      // 2. Server pointed at old project fails closed with 403 BOOTSTRAP_PROJECT_MISMATCH
      const storeOldProj = createStore();
      const srvOldProj = await startBootstrapServer(
        { 'tok-ok': makeAlfaToken() },
        storeOldProj,
        {
          resolveServerConfig: () => ({
            projectId: 'omega-safeguard-r2sm5',
            effectiveClientProjectId: 'omega-safeguard-r2sm5',
            firestoreDatabaseId: 'ai-studio-alfaresearch-3dc9e649-26e3-4085-afe6-cad64c8485e3',
            configSource: 'applet_config',
            clientServerProjectMismatch: false,
          }),
        }
      );
      try {
        const res = await fetch(`${srvOldProj.baseUrl}/api/admin/bootstrap-super-admin`, {
          method: 'POST',
          headers: { Authorization: 'Bearer tok-ok' },
        });
        expect(res.status).toBe(403);
        expect(((await res.json()) as { error: string }).error).toBe('BOOTSTRAP_PROJECT_MISMATCH');
      } finally {
        await new Promise<void>((resolve) => srvOldProj.server.close(() => resolve()));
      }

      // 3. Firestore transaction failure fails closed with 500 BOOTSTRAP_FAILED and zero state written
      const storeBroken = createStore({ txError: new Error('FIRESTORE_UNAVAILABLE') });
      const srvBroken = await startBootstrapServer({ 'tok-ok': makeAlfaToken() }, storeBroken);
      try {
        const res = await fetch(`${srvBroken.baseUrl}/api/admin/bootstrap-super-admin`, {
          method: 'POST',
          headers: { Authorization: 'Bearer tok-ok' },
        });
        expect(res.status).toBe(500);
        expect(((await res.json()) as { error: string }).error).toBe('BOOTSTRAP_FAILED');
        expect(storeBroken.users.size).toBe(0);
        expect(storeBroken.bootstrapDoc).toBeNull();
      } finally {
        await new Promise<void>((resolve) => srvBroken.server.close(() => resolve()));
      }

      // 4. Ordinary member email/password signup is blocked for designated bootstrap Super Admin email
      await expect(
        registerWithEmail({
          fullName: 'Bootstrap Founder',
          email: BOOTSTRAPPED_SUPER_ADMIN_EMAIL.toUpperCase(),
          phone: '+91 9876543210',
          password: 'StrongPassword1',
          confirmPassword: 'StrongPassword1',
          termsAccepted: true,
        })
      ).rejects.toThrow(/cannot register via ordinary member signup/i);
    });

    it('H-2: separates post-commit custom-claims failure (HTTP 202 BOOTSTRAP_COMMITTED_CLAIMS_PENDING) and exposes secure recovery route', async () => {
      const store = createStore();
      const validToken = makeAlfaToken();
      let recoveredCalled = 0;

      const srv = await startBootstrapServer(
        { 'tok-ok': validToken },
        store,
        {
          setCustomClaims: async () => {
            throw new Error('TRANSIENT_AUTH_BACKEND_TIMEOUT');
          },
        },
        {
          bootstrapRecoverClaimsHandler: async (decoded): Promise<RecoverBootstrapClaimsResult> => {
            recoveredCalled += 1;
            store.customClaims.set(decoded.uid, {
              role: 'SUPER_ADMIN',
              accountStatus: 'ACTIVE',
            });
            return {
              state: 'BOOTSTRAP_COMMITTED_CLAIMS_SYNCED',
              committed: true,
              recovered: true,
              uid: decoded.uid,
              email: BOOTSTRAPPED_SUPER_ADMIN_EMAIL,
              role: 'SUPER_ADMIN',
              status: 'ACTIVE',
              provider: 'google.com',
              projectId: BOOTSTRAP_TARGET_PROJECT_ID,
              databaseId: BOOTSTRAP_TARGET_DATABASE_ID,
              bootstrapRetired: true,
              claimsSynced: true,
              recoveryRequired: false,
              auditLogId: 'AUD-RECOVER-TEST',
            };
          },
        }
      );

      try {
        const res = await fetch(`${srv.baseUrl}/api/admin/bootstrap-super-admin`, {
          method: 'POST',
          headers: { Authorization: 'Bearer tok-ok' },
        });
        expect(res.status).toBe(202);
        const body = (await res.json()) as {
          ok: boolean;
          state: string;
          committed: boolean;
          claimsSynced: boolean;
          recoveryRequired: boolean;
          recoveryEndpoint: string;
          recoveryInstructions: string[];
          claimsSyncErrorCode: string;
        };
        expect(body.ok).toBe(false);
        expect(body.state).toBe('BOOTSTRAP_COMMITTED_CLAIMS_PENDING');
        expect(body.committed).toBe(true);
        expect(body.claimsSynced).toBe(false);
        expect(body.recoveryRequired).toBe(true);
        expect(body.recoveryEndpoint).toBe(`POST ${BOOTSTRAP_RECOVERY_ENDPOINT}`);
        expect(body.recoveryInstructions.length).toBeGreaterThanOrEqual(3);
        expect(body.claimsSyncErrorCode).toBe('AUTH_CUSTOM_CLAIMS_SYNC_FAILED');
        // Firestore state MUST remain committed (never rolled back)
        expect(store.users.get('uid-saurav-alfa')?.role).toBe('SUPER_ADMIN');
        expect(store.bootstrapDoc?.retired).toBe(true);

        // Recovery endpoint rejects untrusted body fields with 400 VALIDATION_ERROR
        const badBodyRecover = await fetch(`${srv.baseUrl}${BOOTSTRAP_RECOVERY_ENDPOINT}`, {
          method: 'POST',
          headers: {
            Authorization: 'Bearer tok-ok',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ role: 'SUPER_ADMIN' }),
        });
        expect(badBodyRecover.status).toBe(400);

        // Recovery endpoint rejects unauthenticated requests with 401
        const unauthRecover = await fetch(`${srv.baseUrl}${BOOTSTRAP_RECOVERY_ENDPOINT}`, {
          method: 'POST',
        });
        expect(unauthRecover.status).toBe(401);

        // Recovery endpoint succeeds cleanly with HTTP 200 BOOTSTRAP_COMMITTED_CLAIMS_SYNCED
        const recoverRes = await fetch(`${srv.baseUrl}${BOOTSTRAP_RECOVERY_ENDPOINT}`, {
          method: 'POST',
          headers: { Authorization: 'Bearer tok-ok' },
        });
        expect(recoverRes.status).toBe(200);
        const recoverBody = (await recoverRes.json()) as {
          ok: boolean;
          state: string;
          recovered: boolean;
          claimsSynced: boolean;
          recoveryRequired: boolean;
        };
        expect(recoverBody.ok).toBe(true);
        expect(recoverBody.state).toBe('BOOTSTRAP_COMMITTED_CLAIMS_SYNCED');
        expect(recoverBody.recovered).toBe(true);
        expect(recoverBody.claimsSynced).toBe(true);
        expect(recoverBody.recoveryRequired).toBe(false);
        expect(recoveredCalled).toBe(1);
      } finally {
        await new Promise<void>((resolve) => srv.server.close(() => resolve()));
      }
    });

    it('M-1, L-1, L-2, L-3: enforces pre-auth rate limiting, Google providerData email match, fresh auth_time, structured 400 MALFORMED_JSON, and Auth IAM 503', async () => {
      // 1. Pre-auth rate limiting (runs BEFORE tokenVerifier is invoked)
      let verifierCalls = 0;
      const store = createStore();
      const rateLimitedSrv = await startBootstrapServer(
        { 'tok-ok': makeAlfaToken() },
        store,
        undefined,
        {
          bootstrapRateLimit: { maxPerIp: 2, maxGlobal: 3, windowMs: 60_000 },
          tokenVerifier: async () => {
            verifierCalls += 1;
            throw new Error('INVALID_TOKEN');
          },
        }
      );
      try {
        const r1 = await fetch(`${rateLimitedSrv.baseUrl}/api/admin/bootstrap-super-admin`, {
          method: 'POST',
          headers: { Authorization: 'Bearer bad-1' },
        });
        const r2 = await fetch(`${rateLimitedSrv.baseUrl}/api/admin/bootstrap-super-admin`, {
          method: 'POST',
          headers: { Authorization: 'Bearer bad-2' },
        });
        const r3 = await fetch(`${rateLimitedSrv.baseUrl}/api/admin/bootstrap-super-admin`, {
          method: 'POST',
          headers: { Authorization: 'Bearer bad-3' },
        });
        expect(r1.status).toBe(401);
        expect(r2.status).toBe(401);
        expect(r3.status).toBe(429);
        expect(((await r3.json()) as { error: string }).error).toBe('RATE_LIMITED');
        // Rate limiter blocked request 3 BEFORE tokenVerifier ran!
        expect(verifierCalls).toBe(2);

        // Structured JSON 400 MALFORMED_JSON on broken JSON body
        const malformedRes = await fetch(`${rateLimitedSrv.baseUrl}/api/enquiries`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '{"broken": ',
        });
        expect(malformedRes.status).toBe(400);
        expect(((await malformedRes.json()) as { error: string }).error).toBe('MALFORMED_JSON');
      } finally {
        await new Promise<void>((resolve) => rateLimitedSrv.server.close(() => resolve()));
      }

      // 2. Stale auth_time (> 15 min) & mismatched Google providerData email & Auth IAM 503
      const staleNow = Math.floor(Date.now() / 1000);
      const staleToken = makeAlfaToken({
        auth_time: staleNow - BOOTSTRAP_MAX_AUTH_AGE_SECONDS - 120,
      });
      const srvValidation = await startBootstrapServer(
        {
          'tok-stale': staleToken,
          'tok-fresh': makeAlfaToken(),
        },
        createStore(),
        {
          verifyAuthUser: async () => ({
            disabled: false,
            emailVerified: true,
            email: BOOTSTRAPPED_SUPER_ADMIN_EMAIL,
            displayName: 'Saurav Founder',
            hasGoogleProvider: true,
            googleProviderEmail: 'different-google-account@gmail.com',
          }),
        }
      );
      try {
        const staleRes = await fetch(`${srvValidation.baseUrl}/api/admin/bootstrap-super-admin`, {
          method: 'POST',
          headers: { Authorization: 'Bearer tok-stale' },
        });
        expect(staleRes.status).toBe(403);
        expect(((await staleRes.json()) as { error: string }).error).toBe(
          'BOOTSTRAP_STALE_AUTH_SESSION'
        );

        const mismatchProviderRes = await fetch(
          `${srvValidation.baseUrl}/api/admin/bootstrap-super-admin`,
          {
            method: 'POST',
            headers: { Authorization: 'Bearer tok-fresh' },
          }
        );
        expect(mismatchProviderRes.status).toBe(403);
        expect(((await mismatchProviderRes.json()) as { error: string }).error).toBe(
          'BOOTSTRAP_PROVIDER_NOT_ALLOWED'
        );

        // Non-JSON non-empty body rejected with 400 VALIDATION_ERROR
        const textBodyRes = await fetch(
          `${srvValidation.baseUrl}/api/admin/bootstrap-super-admin`,
          {
            method: 'POST',
            headers: {
              Authorization: 'Bearer tok-fresh',
              'Content-Type': 'text/plain',
            },
            body: 'unexpected-payload',
          }
        );
        expect(textBodyRes.status).toBe(400);
        expect(((await textBodyRes.json()) as { error: string }).error).toBe('VALIDATION_ERROR');
      } finally {
        await new Promise<void>((resolve) => srvValidation.server.close(() => resolve()));
      }

      // 3. Auth IAM error during token verification on bootstrap route returns 503 (not 401)
      const srvAuthIam = await startBootstrapServer({}, createStore(), undefined, {
        tokenVerifier: async () => {
          const err = new Error('PERMISSION_DENIED') as Error & { code: string };
          err.code = 'auth/insufficient-permission';
          throw err;
        },
      });
      try {
        const iamRes = await fetch(`${srvAuthIam.baseUrl}/api/admin/bootstrap-super-admin`, {
          method: 'POST',
          headers: { Authorization: 'Bearer tok-any' },
        });
        expect(iamRes.status).toBe(503);
        expect(((await iamRes.json()) as { error: string }).error).toBe('ADMIN_IAM_UNAVAILABLE');
      } finally {
        await new Promise<void>((resolve) => srvAuthIam.server.close(() => resolve()));
      }
    });
  });

  describe('6. Phase 2I.3 — Hybrid Vercel Proxy, Cloud Run Origin Protection, CORS & API-Only Security', () => {
    const TEST_PROXY_SECRET = 'alfa-test-proxy-secret-primary-0123456789abcdef';
    const TEST_PROXY_SECRET_PREVIOUS = 'alfa-test-proxy-secret-previous-fedcba9876543210';

    async function startServer(appOptions: Parameters<typeof createApp>[0]) {
      const app = createApp(appOptions);
      const srv = await new Promise<http.Server>((resolve) => {
        const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
      });
      const address = srv.address() as AddressInfo;
      return {
        server: srv,
        baseUrl: `http://127.0.0.1:${address.port}`,
      };
    }

    it('rejects direct Cloud Run API access when proxy secret is missing, wrong, or misconfigured (fail-closed) and supports rotation', async () => {
      // 1. Primary + previous secret rotation
      const srv = await startServer({
        requireProxySecret: true,
        proxySecret: TEST_PROXY_SECRET,
        proxySecretPrevious: TEST_PROXY_SECRET_PREVIOUS,
        apiOnlyMode: true,
        tokenVerifier: async (token) => {
          const matched = TEST_TOKENS[token];
          if (!matched) throw new Error('INVALID_TOKEN');
          return matched;
        },
      });

      try {
        // Missing secret -> 403 FORBIDDEN on every /api/* route (including before JSON parser)
        const noSecretHealth = await fetch(`${srv.baseUrl}/api/health`);
        expect(noSecretHealth.status).toBe(403);
        expect(((await noSecretHealth.json()) as { error: string }).error).toBe('FORBIDDEN');
        expect(noSecretHealth.headers.get('cache-control')).toBe(
          'private, no-store, no-cache, must-revalidate'
        );

        const noSecretMalformed = await fetch(`${srv.baseUrl}/api/enquiries`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '{"broken": ',
        });
        expect(noSecretMalformed.status).toBe(403);
        expect(((await noSecretMalformed.json()) as { error: string }).error).toBe('FORBIDDEN');

        const noSecretBootstrap = await fetch(`${srv.baseUrl}/api/admin/bootstrap-super-admin`, {
          method: 'POST',
        });
        expect(noSecretBootstrap.status).toBe(403);

        // Wrong secret (same length & different length) -> 403 FORBIDDEN
        const wrongSecret = await fetch(`${srv.baseUrl}/api/health`, {
          headers: { 'X-Alfa-Proxy-Secret': 'x'.repeat(TEST_PROXY_SECRET.length) },
        });
        expect(wrongSecret.status).toBe(403);

        const shortWrongSecret = await fetch(`${srv.baseUrl}/api/health`, {
          headers: { 'X-Alfa-Proxy-Secret': 'short' },
        });
        expect(shortWrongSecret.status).toBe(403);

        // Primary secret accepted
        const okPrimary = await fetch(`${srv.baseUrl}/api/health`, {
          headers: { 'X-Alfa-Proxy-Secret': TEST_PROXY_SECRET },
        });
        expect(okPrimary.status).toBe(200);
        expect(okPrimary.headers.get('cache-control')).toBe(
          'private, no-store, no-cache, must-revalidate'
        );
        expect(okPrimary.headers.get('vary')).toBe('Authorization, Origin');

        // Previous secret accepted during zero-downtime rotation
        const okPrevious = await fetch(`${srv.baseUrl}/api/health`, {
          headers: { 'X-Alfa-Proxy-Secret': TEST_PROXY_SECRET_PREVIOUS },
        });
        expect(okPrevious.status).toBe(200);
      } finally {
        await new Promise<void>((resolve) => srv.server.close(() => resolve()));
      }

      // 2. Fail-closed 503 when requireProxySecret=true but configured secret is missing or too short
      const misconfiguredSrv = await startServer({
        requireProxySecret: true,
        proxySecret: 'too-short-secret',
        apiOnlyMode: true,
      });
      try {
        expect('too-short-secret'.length).toBeLessThan(MIN_PROXY_SECRET_LENGTH);
        const res = await fetch(`${misconfiguredSrv.baseUrl}/api/health`, {
          headers: { 'X-Alfa-Proxy-Secret': 'too-short-secret' },
        });
        expect(res.status).toBe(503);
        expect(((await res.json()) as { error: string }).error).toBe('SERVICE_UNAVAILABLE');
      } finally {
        await new Promise<void>((resolve) => misconfiguredSrv.server.close(() => resolve()));
      }
    });

    it('exposes minimal /healthz without metadata and enforces apiOnlyMode 404 + noindex on non-API routes', async () => {
      const srv = await startServer({
        requireProxySecret: true,
        proxySecret: TEST_PROXY_SECRET,
        apiOnlyMode: true,
      });

      try {
        // /healthz succeeds without proxy secret and returns ONLY { ok: true }
        const healthzRes = await fetch(`${srv.baseUrl}/healthz`);
        expect(healthzRes.status).toBe(200);
        expect(healthzRes.headers.get('cache-control')).toBe('no-store');
        expect(healthzRes.headers.get('x-robots-tag')).toBe('noindex, nofollow');
        const healthzJson = (await healthzRes.json()) as Record<string, unknown>;
        expect(Object.keys(healthzJson)).toEqual(['ok']);
        expect(healthzJson.ok).toBe(true);

        // Non-API routes return JSON 404 with noindex header in apiOnlyMode
        for (const nonApiPath of ['/', '/about', '/admin']) {
          const res = await fetch(`${srv.baseUrl}${nonApiPath}`);
          expect(res.status).toBe(404);
          expect(res.headers.get('x-robots-tag')).toBe('noindex, nofollow');
          const json = (await res.json()) as { ok: boolean; error: string };
          expect(json.ok).toBe(false);
          expect(json.error).toBe('NOT_FOUND');
        }
      } finally {
        await new Promise<void>((resolve) => srv.server.close(() => resolve()));
      }
    });

    it('prevents client-IP spoofing via X-Alfa-Client-Ip unless proxy secret is verified, and isolates verified per-IP rate limits', async () => {
      const alfaServerConfig = () => ({
        projectId: BOOTSTRAP_TARGET_PROJECT_ID,
        effectiveClientProjectId: BOOTSTRAP_TARGET_PROJECT_ID,
        firestoreDatabaseId: BOOTSTRAP_TARGET_DATABASE_ID,
        configSource: 'environment' as const,
        clientServerProjectMismatch: false,
      });

      // 1. Without proxy verification (requireProxySecret=false), spoofed X-Alfa-Client-Ip is IGNORED
      const unverifiedSrv = await startServer({
        requireProxySecret: false,
        isAdminIamEnabledFn: () => true,
        resolveServerConfigFn: alfaServerConfig,
        bootstrapRateLimit: { maxPerIp: 2, maxGlobal: 20, windowMs: 60_000 },
        tokenVerifier: async () => {
          throw new Error('INVALID_TOKEN');
        },
      });
      try {
        const r1 = await fetch(`${unverifiedSrv.baseUrl}/api/admin/bootstrap-super-admin`, {
          method: 'POST',
          headers: { Authorization: 'Bearer bad-1', 'X-Alfa-Client-Ip': '198.51.100.1' },
        });
        const r2 = await fetch(`${unverifiedSrv.baseUrl}/api/admin/bootstrap-super-admin`, {
          method: 'POST',
          headers: { Authorization: 'Bearer bad-2', 'X-Alfa-Client-Ip': '198.51.100.2' },
        });
        const r3 = await fetch(`${unverifiedSrv.baseUrl}/api/admin/bootstrap-super-admin`, {
          method: 'POST',
          headers: { Authorization: 'Bearer bad-3', 'X-Alfa-Client-Ip': '198.51.100.3' },
        });
        expect(r1.status).toBe(401);
        expect(r2.status).toBe(401);
        // Must still hit per-IP rate limit on req.ip despite rotating spoofed X-Alfa-Client-Ip
        expect(r3.status).toBe(429);
      } finally {
        await new Promise<void>((resolve) => unverifiedSrv.server.close(() => resolve()));
      }

      // 2. With verified proxy secret, valid X-Alfa-Client-Ip isolates per-IP buckets; malformed IP falls back to req.ip
      const verifiedSrv = await startServer({
        requireProxySecret: true,
        proxySecret: TEST_PROXY_SECRET,
        isAdminIamEnabledFn: () => true,
        resolveServerConfigFn: alfaServerConfig,
        bootstrapRateLimit: { maxPerIp: 1, maxGlobal: 20, windowMs: 60_000 },
        tokenVerifier: async () => {
          throw new Error('INVALID_TOKEN');
        },
      });
      try {
        const ipA1 = await fetch(`${verifiedSrv.baseUrl}/api/admin/bootstrap-super-admin`, {
          method: 'POST',
          headers: {
            Authorization: 'Bearer bad',
            'X-Alfa-Proxy-Secret': TEST_PROXY_SECRET,
            'X-Alfa-Client-Ip': '203.0.113.10',
          },
        });
        const ipA2 = await fetch(`${verifiedSrv.baseUrl}/api/admin/bootstrap-super-admin`, {
          method: 'POST',
          headers: {
            Authorization: 'Bearer bad',
            'X-Alfa-Proxy-Secret': TEST_PROXY_SECRET,
            'X-Alfa-Client-Ip': '203.0.113.10',
          },
        });
        const ipB1 = await fetch(`${verifiedSrv.baseUrl}/api/admin/bootstrap-super-admin`, {
          method: 'POST',
          headers: {
            Authorization: 'Bearer bad',
            'X-Alfa-Proxy-Secret': TEST_PROXY_SECRET,
            'X-Alfa-Client-Ip': '203.0.113.11',
          },
        });
        const ipv6 = await fetch(`${verifiedSrv.baseUrl}/api/admin/bootstrap-super-admin`, {
          method: 'POST',
          headers: {
            Authorization: 'Bearer bad',
            'X-Alfa-Proxy-Secret': TEST_PROXY_SECRET,
            'X-Alfa-Client-Ip': '2001:db8::42',
          },
        });
        const malformed1 = await fetch(`${verifiedSrv.baseUrl}/api/admin/bootstrap-super-admin`, {
          method: 'POST',
          headers: {
            Authorization: 'Bearer bad',
            'X-Alfa-Proxy-Secret': TEST_PROXY_SECRET,
            'X-Alfa-Client-Ip': 'not-a-valid-ip',
          },
        });
        const malformed2 = await fetch(`${verifiedSrv.baseUrl}/api/admin/bootstrap-super-admin`, {
          method: 'POST',
          headers: {
            Authorization: 'Bearer bad',
            'X-Alfa-Proxy-Secret': TEST_PROXY_SECRET,
            'X-Alfa-Client-Ip': 'another-invalid-ip',
          },
        });

        expect(ipA1.status).toBe(401);
        expect(ipA2.status).toBe(429);
        expect(ipB1.status).toBe(401);
        expect(ipv6.status).toBe(401);
        expect(malformed1.status).toBe(401);
        // Both malformed IPs fell back to req.ip -> second hits 429
        expect(malformed2.status).toBe(429);
      } finally {
        await new Promise<void>((resolve) => verifiedSrv.server.close(() => resolve()));
      }
    });

    it('enforces secondary ALLOWED_ORIGINS CORS policy without ever allowing wildcard or bypassing proxy secret / auth', async () => {
      const allowedOrigin = 'https://alfa-research.vercel.app';
      const srv = await startServer({
        requireProxySecret: true,
        proxySecret: TEST_PROXY_SECRET,
        allowedOrigins: [allowedOrigin],
        tokenVerifier: async (token) => {
          const matched = TEST_TOKENS[token];
          if (!matched) throw new Error('INVALID_TOKEN');
          return matched;
        },
      });

      try {
        // Allowed origin WITHOUT proxy secret is STILL rejected (CORS never replaces proxy secret)
        const noSecret = await fetch(`${srv.baseUrl}/api/health`, {
          headers: { Origin: allowedOrigin },
        });
        expect(noSecret.status).toBe(403);
        expect(((await noSecret.json()) as { error: string }).error).toBe('FORBIDDEN');

        // Unlisted origin WITH valid proxy secret is rejected with 403 CORS_ORIGIN_DENIED
        const unlisted = await fetch(`${srv.baseUrl}/api/health`, {
          headers: {
            'X-Alfa-Proxy-Secret': TEST_PROXY_SECRET,
            Origin: 'https://evil-attacker.example',
          },
        });
        expect(unlisted.status).toBe(403);
        expect(((await unlisted.json()) as { error: string }).error).toBe('CORS_ORIGIN_DENIED');
        expect(unlisted.headers.get('access-control-allow-origin')).toBeNull();

        // Allowed origin WITH valid proxy secret succeeds and echoes exact origin (never '*')
        const allowed = await fetch(`${srv.baseUrl}/api/health`, {
          headers: {
            'X-Alfa-Proxy-Secret': TEST_PROXY_SECRET,
            Origin: allowedOrigin,
          },
        });
        expect(allowed.status).toBe(200);
        expect(allowed.headers.get('access-control-allow-origin')).toBe(allowedOrigin);

        // Allowed origin OPTIONS preflight returns 204
        const preflight = await fetch(`${srv.baseUrl}/api/health`, {
          method: 'OPTIONS',
          headers: {
            'X-Alfa-Proxy-Secret': TEST_PROXY_SECRET,
            Origin: allowedOrigin,
          },
        });
        expect(preflight.status).toBe(204);
        expect(preflight.headers.get('access-control-allow-origin')).toBe(allowedOrigin);

        // Allowed origin NEVER bypasses Bearer auth on protected routes
        const protectedNoAuth = await fetch(`${srv.baseUrl}/api/auth/me`, {
          headers: {
            'X-Alfa-Proxy-Secret': TEST_PROXY_SECRET,
            Origin: allowedOrigin,
          },
        });
        expect(protectedNoAuth.status).toBe(401);
      } finally {
        await new Promise<void>((resolve) => srv.server.close(() => resolve()));
      }
    });

    it('routes /api/index?__alfa_path=... and direct /api/* requests through Express preserving paths, query params, auth, and 64 KB limits', async () => {
      const srv = await startServer({
        apiOnlyMode: true,
        requireProxySecret: false,
        trustVercelClientIp: true,
        enforceOriginProtection: true,
        normalizeVercelRewritePath: true,
        allowInsecureLocalhost: true,
        isAdminIamEnabledFn: () => true,
        tokenVerifier: async (token) => {
          const matched = TEST_TOKENS[token];
          if (!matched) throw new Error('INVALID_TOKEN');
          return matched;
        },
        enquiryWriter: async (input) => ({
          persisted: true,
          documentId: `ENQ-VERCEL-${input.email.length}`,
        }),
      });

      try {
        // 1. GET /api/health via Vercel rewrite query parameter
        const healthRes = await fetch(
          `${srv.baseUrl}/api/index?${VERCEL_INTERNAL_PATH_PARAM}=health`,
          { method: 'GET' }
        );
        expect(healthRes.status).toBe(200);
        expect(healthRes.headers.get('cache-control')).toBe(
          'private, no-store, no-cache, must-revalidate'
        );
        expect(healthRes.headers.get('vary')).toBe('Authorization, Origin');
        expect(healthRes.headers.get('x-content-type-options')).toBe('nosniff');
        const healthBody = (await healthRes.json()) as { ok: boolean; regulatoryStatus: string };
        expect(healthBody.ok).toBe(true);
        expect(healthBody.regulatoryStatus).toBe('DEVELOPMENT_EDUCATIONAL');

        // 2. Single trailing slash normalized cleanly (/api/health/)
        const trailingRes = await fetch(
          `${srv.baseUrl}/api/index?${VERCEL_INTERNAL_PATH_PARAM}=health/`,
          { method: 'GET' }
        );
        expect(trailingRes.status).toBe(200);

        // 3. Authenticated GET /api/auth/me preserves Authorization Bearer header
        const meRes = await fetch(
          `${srv.baseUrl}/api/index?${VERCEL_INTERNAL_PATH_PARAM}=auth/me`,
          {
            method: 'GET',
            headers: {
              Authorization: 'Bearer token-member',
            },
          }
        );
        expect(meRes.status).toBe(200);
        const meJson = (await meRes.json()) as { uid: string; role: string; status: string };
        expect(meJson.uid).toBe('uid-member-1');
        expect(meJson.role).toBe('MEMBER');
        expect(meJson.status).toBe('UNVERIFIED');

        // 4. POST /api/enquiries works via Vercel rewrite & preserves JSON payload
        const enqRes = await fetch(
          `${srv.baseUrl}/api/index?${VERCEL_INTERNAL_PATH_PARAM}=enquiries`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Vercel-Forwarded-For': '203.0.113.77',
            },
            body: JSON.stringify({
              fullName: 'Vercel Function User',
              email: 'vercel-user@example.com',
              phone: '+91 9876543210',
              category: 'general_enquiry',
              subject: 'Serverless Express enquiry check',
              message:
                'Verifying that POST JSON payloads traverse /api/index rewrite intact.',
              consentAccepted: true,
              elapsedMs: 3000,
            }),
          }
        );
        expect(enqRes.status).toBe(201);
        const enqJson = (await enqRes.json()) as { ok: boolean; referenceId: string };
        expect(enqJson.ok).toBe(true);
        expect(enqJson.referenceId).toMatch(/^ENQ-/);

        // 5. Malformed JSON returns structured 400 MALFORMED_JSON
        const malformedRes = await fetch(
          `${srv.baseUrl}/api/index?${VERCEL_INTERNAL_PATH_PARAM}=enquiries`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: '{"broken": ',
          }
        );
        expect(malformedRes.status).toBe(400);
        expect(((await malformedRes.json()) as { error: string }).error).toBe('MALFORMED_JSON');

        // 6. Oversized payload (> 64 KB) rejected with 413 PAYLOAD_TOO_LARGE
        const oversizedRes = await fetch(
          `${srv.baseUrl}/api/index?${VERCEL_INTERNAL_PATH_PARAM}=enquiries`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ data: 'a'.repeat(MAX_API_BODY_BYTES + 128) }),
          }
        );
        expect(oversizedRes.status).toBe(413);
        expect(((await oversizedRes.json()) as { error: string }).error).toBe('PAYLOAD_TOO_LARGE');

        // 7. Regulated checkout route preserves query params without collision & stays 403 locked
        const regulatedRes = await fetch(
          `${srv.baseUrl}/api/index?${VERCEL_INTERNAL_PATH_PARAM}=regulated/subscriptions/checkout&plan=equity-cash&path=custom`,
          {
            method: 'POST',
            headers: {
              Authorization: 'Bearer token-member-active',
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ planId: 'equity-cash' }),
          }
        );
        expect(regulatedRes.status).toBe(403);
        expect(((await regulatedRes.json()) as { error: string }).error).toBe(
          'REGULATORY_GATE_LOCKED'
        );

        // 8. Duplicate query params & encoded nested path segments preserved cleanly
        const dupNormalized = normalizeVercelApiRequestUrl(
          `/api/index?${VERCEL_INTERNAL_PATH_PARAM}=admin%2Fusers%2Fuid_123%2Frole&tag=a&tag=b&path=nested`
        );
        expect(dupNormalized).toEqual({
          ok: true,
          normalizedUrl: '/api/admin/users/uid_123/role?tag=a&tag=b&path=nested',
        });

        // 9. Unsupported HTTP methods -> 405 METHOD_NOT_ALLOWED + Allow header
        for (const badMethod of ['PROPFIND', 'PURGE', 'MKCOL']) {
          const methodRes = await fetch(
            `${srv.baseUrl}/api/index?${VERCEL_INTERNAL_PATH_PARAM}=health`,
            { method: badMethod }
          );
          expect(methodRes.status).toBe(405);
          expect(methodRes.headers.get('allow')).toBe('GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS');
          expect(((await methodRes.json()) as { error: string }).error).toBe('METHOD_NOT_ALLOWED');
        }
        const traceRes = await new Promise<{ status: number; allow: string | undefined; body: string }>(
          (resolve, reject) => {
            const targetUrl = new URL(
              `${srv.baseUrl}/api/index?${VERCEL_INTERNAL_PATH_PARAM}=health`
            );
            const req = http.request(
              {
                hostname: targetUrl.hostname,
                port: Number(targetUrl.port),
                path: `${targetUrl.pathname}${targetUrl.search}`,
                method: 'TRACE',
              },
              (res) => {
                const chunks: Buffer[] = [];
                res.on('data', (c: Buffer) => chunks.push(c));
                res.on('end', () =>
                  resolve({
                    status: res.statusCode ?? 0,
                    allow: res.headers.allow,
                    body: Buffer.concat(chunks).toString('utf8'),
                  })
                );
              }
            );
            req.on('error', reject);
            req.end();
          }
        );
        expect(traceRes.status).toBe(405);
        expect(traceRes.allow).toBe('GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS');
        expect((JSON.parse(traceRes.body) as { error: string }).error).toBe('METHOD_NOT_ALLOWED');
      } finally {
        await new Promise<void>((resolve) => srv.server.close(() => resolve()));
      }
    });

    it('blocks path traversal, host overrides, duplicate/empty internal path params, and handler recursion cleanly', async () => {
      // Bare `/api` (empty `__alfa_path=`) normalizes to `/api` and fails cleanly with 404 NOT_FOUND
      expect(normalizeVercelApiRequestUrl(`/api/index?${VERCEL_INTERNAL_PATH_PARAM}=`)).toEqual({
        ok: true,
        normalizedUrl: '/api',
      });
      // Direct `/api/index` without `__alfa_path` returns 404 NOT_FOUND
      expect(normalizeVercelApiRequestUrl('/api/index')).toMatchObject({
        ok: false,
        status: 404,
        error: 'NOT_FOUND',
      });

      // Duplicate `__alfa_path` -> 400 INVALID_REQUEST_PATH
      expect(
        normalizeVercelApiRequestUrl(
          `/api/index?${VERCEL_INTERNAL_PATH_PARAM}=health&${VERCEL_INTERNAL_PATH_PARAM}=admin/overview`
        )
      ).toMatchObject({ ok: false, status: 400, error: 'INVALID_REQUEST_PATH' });

      // Handler recursion blocked -> 404 NOT_FOUND
      for (const recursivePath of ['_proxy', 'proxy', 'index', '_proxy/health', 'INDEX/test']) {
        expect(
          normalizeVercelApiRequestUrl(`/api/index?${VERCEL_INTERNAL_PATH_PARAM}=${recursivePath}`)
        ).toMatchObject({ ok: false, status: 404, error: 'NOT_FOUND' });
      }

      // Path traversal, encoded separators, null bytes, host overrides, malformed encoding -> 400
      const maliciousPaths = [
        '..',
        'admin/../healthz',
        '%2e%2e/healthz',
        'admin%252f..%252fhealthz',
        'admin%255chealthz',
        'admin%2500health',
        'admin//overview',
        '/health',
        '//evil.example/api/health',
        'https://evil.example/api/health',
        'admin@evil.example',
        'admin\\health',
        '%25E0%25A4%25A',
        'health.json',
      ];
      for (const badPath of maliciousPaths) {
        const res = normalizeVercelApiRequestUrl(
          `/api/index?${VERCEL_INTERNAL_PATH_PARAM}=${badPath}`
        );
        expect(res.ok, `Expected rejection for path: ${badPath}`).toBe(false);
        if (!res.ok) {
          expect(res.status).toBe(400);
          expect(res.error).toBe('INVALID_REQUEST_PATH');
        }
      }

      // Live server test for path traversal & bare /api
      const srv = await startServer({
        apiOnlyMode: true,
        requireProxySecret: false,
        normalizeVercelRewritePath: true,
      });
      try {
        const traversalRes = await fetch(
          `${srv.baseUrl}/api/index?${VERCEL_INTERNAL_PATH_PARAM}=admin/../health`
        );
        expect(traversalRes.status).toBe(400);
        expect(((await traversalRes.json()) as { error: string }).error).toBe(
          'INVALID_REQUEST_PATH'
        );

        const bareApiRes = await fetch(`${srv.baseUrl}/api/index?${VERCEL_INTERNAL_PATH_PARAM}=`);
        expect(bareApiRes.status).toBe(404);
        expect(((await bareApiRes.json()) as { error: string }).error).toBe('NOT_FOUND');

        const directIndexRes = await fetch(`${srv.baseUrl}/api/index`);
        expect(directIndexRes.status).toBe(404);
        expect(((await directIndexRes.json()) as { error: string }).error).toBe('NOT_FOUND');
      } finally {
        await new Promise<void>((resolve) => srv.server.close(() => resolve()));
      }
    });

    it('verifies vercel.json targets /api/index.ts, pins maxDuration <= 60s, enforces strict Firebase build flag, SPA fallback, and security headers', () => {
      const vercelConfigPath = path.resolve(process.cwd(), 'vercel.json');
      const config = JSON.parse(fs.readFileSync(vercelConfigPath, 'utf8')) as {
        framework: string;
        installCommand: string;
        buildCommand: string;
        outputDirectory: string;
        functions?: Record<string, { maxDuration?: number }>;
        rewrites: Array<{ source: string; destination: string }>;
        headers: Array<{ source: string; headers: Array<{ key: string; value: string }> }>;
      };

      expect(config.framework).toBe('vite');
      expect(config.installCommand).toBe('npm ci');
      expect(config.buildCommand).toBe('VITE_REQUIRE_EXPLICIT_FIREBASE_CONFIG=true npm run build');
      expect(config.outputDirectory).toBe('dist');

      const maxDuration = config.functions?.['api/index.ts']?.maxDuration;
      expect(maxDuration).toBe(30);
      expect(maxDuration!).toBeLessThanOrEqual(60);

      // Bare /api and /api/:__alfa_path* both route to public /api/index (legacy proxy retired)
      expect(config.rewrites[0]).toEqual({
        source: '/api',
        destination: '/api/index?__alfa_path=',
      });
      expect(config.rewrites[1]).toEqual({
        source: '/api/:__alfa_path*',
        destination: '/api/index?__alfa_path=:__alfa_path*',
      });
      expect(config.rewrites[2].destination).toBe('/index.html');
      expect(config.rewrites[2].source).toContain('(?!api(?:/|$)');

      const bareApiHeadersRule = config.headers.find((h) => h.source === '/api');
      expect(bareApiHeadersRule?.headers).toEqual(
        expect.arrayContaining([
          { key: 'Cache-Control', value: 'private, no-store, no-cache, must-revalidate' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
        ])
      );

      const apiHeadersRule = config.headers.find((h) => h.source === '/api/(.*)');
      expect(apiHeadersRule?.headers).toEqual(
        expect.arrayContaining([
          { key: 'Cache-Control', value: 'private, no-store, no-cache, must-revalidate' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
        ])
      );

      const frontendHeadersRule = config.headers.find(
        (h) => h.source === '/((?!api(?:/|$)).*)'
      );
      expect(frontendHeadersRule?.headers).toEqual(
        expect.arrayContaining([
          { key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
        ])
      );
    });
  });

  describe('7. Phase 2J.3 — Vercel Express Hardening, Origin Protection, Serverless Rate Limiting & Bootstrap Concurrency', () => {
    async function startServer(appOptions: Parameters<typeof createApp>[0]) {
      const app = createApp(appOptions);
      const srv = await new Promise<http.Server>((resolve) => {
        const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
      });
      const address = srv.address() as AddressInfo;
      return {
        server: srv,
        baseUrl: `http://127.0.0.1:${address.port}`,
      };
    }

    it('enforces single /api/index.ts Express default export, retires legacy proxy files, and runs live HTTP routes from vercelApiEntry.default', async () => {
      const rootDir = process.cwd();
      const vercelConfig = JSON.parse(
        fs.readFileSync(path.resolve(rootDir, 'vercel.json'), 'utf8')
      ) as { rewrites: Array<{ source: string; destination: string }> };

      // Legacy proxy files MUST NOT exist in the Vercel-only architecture
      expect(fs.existsSync(path.resolve(rootDir, 'api/_proxy.ts'))).toBe(false);
      expect(fs.existsSync(path.resolve(rootDir, 'api/proxy.ts'))).toBe(false);
      expect(fs.existsSync(path.resolve(rootDir, 'api/_proxyCore.ts'))).toBe(false);
      // Single /api/index.ts Express entrypoint MUST exist
      expect(fs.existsSync(path.resolve(rootDir, 'api/index.ts'))).toBe(true);

      const apiRewrites = vercelConfig.rewrites.filter((r) => r.source.startsWith('/api'));
      expect(apiRewrites.length).toBeGreaterThanOrEqual(2);
      for (const rule of apiRewrites) {
        const destPath = rule.destination.split('?')[0];
        expect(destPath).toBe('/api/index');
        expect(fs.existsSync(path.resolve(rootDir, `.${destPath}.ts`))).toBe(true);
      }

      // Single default Express function export without calling app.listen()
      expect(Object.keys(vercelApiEntry)).toEqual(['default']);
      expect(typeof vercelApiEntry.default).toBe('function');

      const indexSource = fs.readFileSync(path.resolve(rootDir, 'api/index.ts'), 'utf8');
      const codeWithoutComments = indexSource
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\/\/.*$/gm, '');
      expect(codeWithoutComments).not.toMatch(/\.listen\(/);
      expect(indexSource).toContain("from '../server.js'");

      // Mount vercelApiEntry.default directly in an ephemeral Node HTTP server to verify live Express init
      const directHttpSrv = await new Promise<http.Server>((resolve) => {
        const instance = (
          vercelApiEntry.default as unknown as {
            listen: (port: number, host: string, cb: () => void) => http.Server;
          }
        ).listen(0, '127.0.0.1', () => resolve(instance));
      });
      const baseUrl = `http://127.0.0.1:${(directHttpSrv.address() as AddressInfo).port}`;
      try {
        const resHealth = await fetch(`${baseUrl}/api/index?${VERCEL_INTERNAL_PATH_PARAM}=health`);
        expect(resHealth.status).toBe(200);
        const bodyHealth = (await resHealth.json()) as {
          ok: boolean;
          regulatoryStatus: string;
          firebase?: unknown;
        };
        expect(bodyHealth).toEqual({
          ok: true,
          regulatoryStatus: 'DEVELOPMENT_EDUCATIONAL',
        });

        const resRoot = await fetch(`${baseUrl}/`);
        expect(resRoot.status).toBe(404);
        expect(resRoot.headers.get('x-robots-tag')).toBe('noindex, nofollow');
      } finally {
        await new Promise<void>((resolve) => directHttpSrv.close(() => resolve()));
      }

      // SPA fallback regex MUST NOT match bare /api or /api/health
      const spaRule = vercelConfig.rewrites.find((r) => r.destination === '/index.html');
      expect(spaRule).toBeDefined();
      const spaRegex = new RegExp(`^${spaRule!.source}$`);
      expect(spaRegex.test('/api')).toBe(false);
      expect(spaRegex.test('/api/health')).toBe(false);
      expect(spaRegex.test('/api/index')).toBe(false);
      expect(spaRegex.test('/about')).toBe(true);
      expect(spaRegex.test('/admin/users')).toBe(true);
    });

    it('enforces 64 KB payload limits on both raw stream and pre-parsed req.body runtimes, plus terminal JSON errors without HTML/stack leaks', async () => {
      const srv = await startServer({
        apiOnlyMode: true,
        requireProxySecret: false,
      });

      try {
        const bigPayload = JSON.stringify({ data: 'x'.repeat(70 * 1024) });
        const tooLargeRes = await fetch(`${srv.baseUrl}/api/enquiries`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: bigPayload,
        });
        expect(tooLargeRes.status).toBe(413);
        expect(tooLargeRes.headers.get('content-type')).toContain('application/json');
        expect(tooLargeRes.headers.get('cache-control')).toBe(
          'private, no-store, no-cache, must-revalidate'
        );
        const tooLargeText = await tooLargeRes.text();
        expect(tooLargeText).not.toContain('<!DOCTYPE');
        expect(tooLargeText).not.toContain('PayloadTooLargeError');
        expect(JSON.parse(tooLargeText)).toMatchObject({ ok: false, error: 'PAYLOAD_TOO_LARGE' });

        const badEncRes = await fetch(`${srv.baseUrl}/api/enquiries`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Content-Encoding': 'x-unsupported-codec',
          },
          body: '{}',
        });
        expect(badEncRes.status).toBe(415);
        expect(((await badEncRes.json()) as { error: string }).error).toBe(
          'UNSUPPORTED_MEDIA_TYPE'
        );

        const badJsonRes = await fetch(`${srv.baseUrl}/api/enquiries`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '{"broken":',
        });
        expect(badJsonRes.status).toBe(400);
        expect(((await badJsonRes.json()) as { error: string }).error).toBe('MALFORMED_JSON');
      } finally {
        await new Promise<void>((resolve) => srv.server.close(() => resolve()));
      }

      // Pre-parsed req.body size enforcement (emulates serverless wrappers injecting req.body before Express)
      const expressMod = await import('express');
      const outer = expressMod.default();
      outer.use((req, _res, next) => {
        if (req.headers['x-inject-large-preparsed'] === '1') {
          (req as unknown as { body: unknown }).body = { data: 'z'.repeat(70 * 1024) };
        }
        next();
      });
      outer.use(createApp({ apiOnlyMode: true, requireProxySecret: false }));
      const outerSrv = await new Promise<http.Server>((resolve) => {
        const inst = outer.listen(0, '127.0.0.1', () => resolve(inst));
      });
      try {
        const preParsedRes = await fetch(
          `http://127.0.0.1:${(outerSrv.address() as AddressInfo).port}/api/enquiries`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-inject-large-preparsed': '1',
            },
            body: '{}',
          }
        );
        expect(preParsedRes.status).toBe(413);
        expect(((await preParsedRes.json()) as { error: string }).error).toBe('PAYLOAD_TOO_LARGE');
      } finally {
        await new Promise<void>((resolve) => outerSrv.close(() => resolve()));
      }

      // Unit verification of terminal error handler
      const handler = createTerminalErrorHandler();
      const makeMockRes = (headersSent = false) => {
        const headers: Record<string, string> = {};
        let statusCode = 200;
        let payload: unknown = null;
        return {
          headersSent,
          setHeader: (k: string, v: string) => {
            headers[k.toLowerCase()] = v;
          },
          status: (s: number) => {
            statusCode = s;
            return {
              json: (body: unknown) => {
                payload = body;
              },
            };
          },
          getResult: () => ({ statusCode, headers, payload }),
        };
      };

      const abortedRes = makeMockRes();
      handler(
        Object.assign(new Error('request aborted'), { type: 'request.aborted' }),
        {} as never,
        abortedRes as never,
        (() => {}) as never
      );
      expect(abortedRes.getResult().statusCode).toBe(400);
      expect(abortedRes.getResult().payload).toMatchObject({ ok: false, error: 'REQUEST_ABORTED' });

      const internalRes = makeMockRes();
      handler(
        Object.assign(new Error('DB_SECRET=super-secret-value at /app/server.ts:99'), {
          status: 999,
        }),
        {} as never,
        internalRes as never,
        (() => {}) as never
      );
      expect(internalRes.getResult().statusCode).toBe(500);
      expect(JSON.stringify(internalRes.getResult().payload)).not.toContain('super-secret-value');
      expect(internalRes.getResult().payload).toMatchObject({ ok: false, error: 'INTERNAL_ERROR' });

      let delegatedErr: unknown = null;
      const sentRes = makeMockRes(true);
      const errObj = new Error('late-failure');
      handler(errObj, {} as never, sentRes as never, ((e?: unknown) => {
        delegatedErr = e;
      }) as never);
      expect(delegatedErr).toBe(errObj);
    });

    it('enforces strict same-origin validation for Vercel Preview & Production while rejecting cross-origin/malformed Origin requests before auth/handlers', async () => {
      const prodHost = 'alfa-research.vercel.app';
      const previewHost = 'alfa-research-git-feature-2j3-team.vercel.app';
      const prodOrigin = `https://${prodHost}`;
      const previewOrigin = `https://${previewHost}`;
      const approvedCrossOrigin = 'https://partner.alfaresearch.in';

      const srv = await startServer({
        apiOnlyMode: true,
        requireProxySecret: false,
        enforceOriginProtection: true,
        allowInsecureLocalhost: true,
        allowedOrigins: [approvedCrossOrigin],
        tokenVerifier: async (token) => {
          const matched = TEST_TOKENS[token];
          if (!matched) throw new Error('INVALID_TOKEN');
          return matched;
        },
        enquiryWriter: async () => ({ persisted: true, documentId: 'ENQ-ORIGIN-OK' }),
      });

      const validEnquiryBody = JSON.stringify({
        fullName: 'Origin Tester',
        email: 'origin@example.com',
        phone: '+91 9876543210',
        category: 'general_enquiry',
        subject: 'Same-origin verification',
        message: 'Testing same-origin Preview & Production POST directly to /api/index Express.',
        consentAccepted: true,
        elapsedMs: 3500,
      });

      try {
        // 1. Dynamic Vercel Preview same-origin POST succeeds without Access-Control-Allow-Origin wildcard
        const previewPost = await fetch(`${srv.baseUrl}/api/enquiries`, {
          method: 'POST',
          headers: {
            Origin: previewOrigin,
            'X-Forwarded-Host': previewHost,
            'X-Forwarded-Proto': 'https',
            'Content-Type': 'application/json',
          },
          body: validEnquiryBody,
        });
        expect(previewPost.status).toBe(201);
        expect(previewPost.headers.get('access-control-allow-origin')).toBeNull();

        // 2. Production same-origin POST succeeds
        const prodPost = await fetch(`${srv.baseUrl}/api/enquiries`, {
          method: 'POST',
          headers: {
            Origin: prodOrigin,
            'X-Forwarded-Host': prodHost,
            'X-Forwarded-Proto': 'https',
            'Content-Type': 'application/json',
          },
          body: validEnquiryBody,
        });
        expect(prodPost.status).toBe(201);

        // 3. Spoofed/malformed Origin denied with 403 CORS_ORIGIN_DENIED
        for (const badOrigin of ['null', 'javascript:alert(1)', 'https://evil.example/path']) {
          const res = await fetch(`${srv.baseUrl}/api/health`, {
            method: 'GET',
            headers: {
              Origin: badOrigin,
              'X-Forwarded-Host': prodHost,
              'X-Forwarded-Proto': 'https',
            },
          });
          expect(res.status).toBe(403);
          expect(((await res.json()) as { error: string }).error).toBe('CORS_ORIGIN_DENIED');
          expect(res.headers.get('access-control-allow-origin')).toBeNull();
        }

        // 4. Unapproved cross-origin denied with 403 CORS_ORIGIN_DENIED
        const unapprovedCross = await fetch(`${srv.baseUrl}/api/health`, {
          method: 'GET',
          headers: {
            Origin: 'https://untrusted-site.example',
            'X-Forwarded-Host': prodHost,
            'X-Forwarded-Proto': 'https',
          },
        });
        expect(unapprovedCross.status).toBe(403);
        expect(((await unapprovedCross.json()) as { error: string }).error).toBe(
          'CORS_ORIGIN_DENIED'
        );
        expect(unapprovedCross.headers.get('access-control-allow-origin')).toBeNull();

        // 5. Explicit allowlisted cross-origin succeeds, preserves ACAO on business 403 (REGULATORY_GATE_LOCKED), never '*'
        const approvedGet = await fetch(`${srv.baseUrl}/api/health`, {
          method: 'GET',
          headers: {
            Origin: approvedCrossOrigin,
            'X-Forwarded-Host': prodHost,
            'X-Forwarded-Proto': 'https',
          },
        });
        expect(approvedGet.status).toBe(200);
        expect(approvedGet.headers.get('access-control-allow-origin')).toBe(approvedCrossOrigin);

        const approvedOptions = await fetch(`${srv.baseUrl}/api/health`, {
          method: 'OPTIONS',
          headers: {
            Origin: approvedCrossOrigin,
            'X-Forwarded-Host': prodHost,
            'X-Forwarded-Proto': 'https',
          },
        });
        expect(approvedOptions.status).toBe(204);
        expect(approvedOptions.headers.get('access-control-allow-origin')).toBe(approvedCrossOrigin);
        expect(approvedOptions.headers.get('access-control-allow-headers')).toBe(
          'Authorization, Content-Type'
        );

        const lockedBusinessRes = await fetch(`${srv.baseUrl}/api/regulated/subscriptions/checkout`, {
          method: 'POST',
          headers: {
            Origin: approvedCrossOrigin,
            'X-Forwarded-Host': prodHost,
            'X-Forwarded-Proto': 'https',
            Authorization: 'Bearer token-member-active',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ planId: 'equity-cash' }),
        });
        expect(lockedBusinessRes.status).toBe(403);
        expect(((await lockedBusinessRes.json()) as { error: string }).error).toBe(
          'REGULATORY_GATE_LOCKED'
        );
        expect(lockedBusinessRes.headers.get('access-control-allow-origin')).toBe(
          approvedCrossOrigin
        );

        // 6. Helper unit validation: wildcard '*' is rejected cleanly
        expect(parseStrictAllowedOrigins('*,https://evil.example/*,https://app.alfaresearch.in')).toEqual([
          'https://app.alfaresearch.in',
        ]);
        expect(
          resolveIncomingRequestOrigin({
            'x-forwarded-host': 'alfa-research.vercel.app',
            'x-forwarded-proto': 'http',
          })
        ).toBeNull();
        expect(
          evaluateApiRequestOrigin({
            rawOriginHeader: 'https://alfa-research.vercel.app',
            incomingOrigin: 'https://alfa-research.vercel.app',
            allowedOrigins: [],
          })
        ).toEqual({ allowed: true, isSameOrigin: true, corsOrigin: null });
      } finally {
        await new Promise<void>((resolve) => srv.server.close(() => resolve()));
      }
    });

    it('extracts right-most verified Vercel client IP, ignores x-forwarded-for, and fails closed on malformed right-most hops', async () => {
      // Multi-hop chain: right-most IP wins over left-most spoofed IP
      expect(
        extractVerifiedVercelClientIp(
          new Headers({ 'x-vercel-forwarded-for': '198.51.100.1, 203.0.113.99' })
        )
      ).toBe('203.0.113.99');

      // Malformed right-most hop MUST fail closed to null (never walk left into spoofed value)
      expect(
        extractVerifiedVercelClientIp(
          new Headers({ 'x-vercel-forwarded-for': '203.0.113.99, not-an-ip' })
        )
      ).toBeNull();

      // IPv6 valid, bracketed/port/garbage rejected
      expect(
        extractVerifiedVercelClientIp(new Headers({ 'x-vercel-forwarded-for': '2001:db8::cafe' }))
      ).toBe('2001:db8::cafe');
      expect(
        extractVerifiedVercelClientIp(new Headers({ 'x-vercel-forwarded-for': '[2001:db8::1]:443' }))
      ).toBeNull();
      expect(
        extractVerifiedVercelClientIp(new Headers({ 'x-vercel-forwarded-for': '203.0.113.10:8080' }))
      ).toBeNull();

      // Fallback to x-real-ip ONLY when x-vercel-forwarded-for is absent
      expect(extractVerifiedVercelClientIp(new Headers({ 'x-real-ip': '198.51.100.77' }))).toBe(
        '198.51.100.77'
      );
      expect(
        extractVerifiedVercelClientIp(
          new Headers({
            'x-vercel-forwarded-for': 'garbage-value',
            'x-real-ip': '198.51.100.77',
          })
        )
      ).toBeNull();

      // Generic x-forwarded-for is strictly ignored by extractor
      expect(
        extractVerifiedVercelClientIp(new Headers({ 'x-forwarded-for': '203.0.113.55' }))
      ).toBeNull();
      expect(extractVerifiedVercelClientIp(new Headers())).toBeNull();

      // Integrated live test with trustVercelClientIp=true
      const srv = await startServer({
        apiOnlyMode: true,
        requireProxySecret: false,
        trustVercelClientIp: true,
        isAdminIamEnabledFn: () => true,
        resolveServerConfigFn: () => ({
          projectId: BOOTSTRAP_TARGET_PROJECT_ID,
          effectiveClientProjectId: BOOTSTRAP_TARGET_PROJECT_ID,
          firestoreDatabaseId: BOOTSTRAP_TARGET_DATABASE_ID,
          configSource: 'environment',
          clientServerProjectMismatch: false,
        }),
        bootstrapRateLimit: { maxPerIp: 1, maxGlobal: 20, windowMs: 60_000 },
        tokenVerifier: async () => {
          throw new Error('INVALID_TOKEN');
        },
      });
      try {
        const ip1a = await fetch(`${srv.baseUrl}/api/admin/bootstrap-super-admin`, {
          method: 'POST',
          headers: {
            Authorization: 'Bearer bad',
            'x-vercel-forwarded-for': '198.51.100.1, 203.0.113.10',
          },
        });
        const ip1b = await fetch(`${srv.baseUrl}/api/admin/bootstrap-super-admin`, {
          method: 'POST',
          headers: {
            Authorization: 'Bearer bad',
            'x-vercel-forwarded-for': '198.51.100.99, 203.0.113.10',
          },
        });
        const ip2a = await fetch(`${srv.baseUrl}/api/admin/bootstrap-super-admin`, {
          method: 'POST',
          headers: {
            Authorization: 'Bearer bad',
            'x-vercel-forwarded-for': '203.0.113.11',
          },
        });
        expect(ip1a.status).toBe(401);
        expect(ip1b.status).toBe(429);
        expect(ip2a.status).toBe(401);
      } finally {
        await new Promise<void>((resolve) => srv.server.close(() => resolve()));
      }
    });

    it('minimizes unauthenticated /api/health in production/apiOnlyMode while isolating per-instance serverless rate limits vs external WAF/store hooks', async () => {
      // 1. Two independent createApp() serverless instances do NOT share in-memory rate limits,
      //    while externalRateLimitCheck enforces cross-instance fail-closed limits
      const sharedExternalCounts = new Map<string, number>();
      const externalLimiter = async ({
        route,
        clientIp,
      }: {
        route: 'enquiries' | 'bootstrap' | 'recover_claims';
        clientIp: string;
      }) => {
        const key = `${route}:${clientIp}`;
        const next = (sharedExternalCounts.get(key) ?? 0) + 1;
        sharedExternalCounts.set(key, next);
        return next <= 3 ? { allowed: true } : { allowed: false, status: 429 as const };
      };

      const instanceA = await startServer({
        apiOnlyMode: true,
        requireProxySecret: false,
        rateLimitMaxRequests: 2,
        rateLimitWindowMs: 60_000,
        enquiryWriter: async () => ({ persisted: true, documentId: 'ENQ-A' }),
      });
      const instanceB = await startServer({
        apiOnlyMode: true,
        requireProxySecret: false,
        rateLimitMaxRequests: 2,
        rateLimitWindowMs: 60_000,
        enquiryWriter: async () => ({ persisted: true, documentId: 'ENQ-B' }),
      });

      const validBody = JSON.stringify({
        fullName: 'Serverless Rate Tester',
        email: 'rate@example.com',
        phone: '+91 9876543210',
        category: 'general_enquiry',
        subject: 'Rate limit isolation check',
        message: 'Testing per-instance serverless rate limiter bounds honestly.',
        consentAccepted: true,
        elapsedMs: 3000,
      });

      try {
        // Exhaust instanceA (max 2 -> 3rd returns 429)
        expect(
          (
            await fetch(`${instanceA.baseUrl}/api/enquiries`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: validBody,
            })
          ).status
        ).toBe(201);
        expect(
          (
            await fetch(`${instanceA.baseUrl}/api/enquiries`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: validBody,
            })
          ).status
        ).toBe(201);
        expect(
          (
            await fetch(`${instanceA.baseUrl}/api/enquiries`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: validBody,
            })
          ).status
        ).toBe(429);

        // Fresh instanceB starts with an empty Map -> NOT blocked (proves in-memory Maps are per-instance)
        expect(
          (
            await fetch(`${instanceB.baseUrl}/api/enquiries`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: validBody,
            })
          ).status
        ).toBe(201);

        // Minimized /api/health hides internal Firebase metadata, while authenticated admin retains diagnostics
        const healthRes = await fetch(`${instanceA.baseUrl}/api/health`);
        expect(healthRes.status).toBe(200);
        expect(await healthRes.json()).toEqual({
          ok: true,
          regulatoryStatus: 'DEVELOPMENT_EDUCATIONAL',
        });
      } finally {
        await new Promise<void>((resolve) => instanceA.server.close(() => resolve()));
        await new Promise<void>((resolve) => instanceB.server.close(() => resolve()));
      }

      // With externalRateLimitCheck hook, two separate instances share global quota & fail closed if external check throws
      const extA = await startServer({
        apiOnlyMode: true,
        requireProxySecret: false,
        trustVercelClientIp: true,
        rateLimitMaxRequests: 10,
        externalRateLimitCheck: externalLimiter,
        enquiryWriter: async () => ({ persisted: true, documentId: 'ENQ-EXT-A' }),
      });
      const extB = await startServer({
        apiOnlyMode: true,
        requireProxySecret: false,
        trustVercelClientIp: true,
        rateLimitMaxRequests: 10,
        externalRateLimitCheck: externalLimiter,
        enquiryWriter: async () => ({ persisted: true, documentId: 'ENQ-EXT-B' }),
      });
      const brokenExt = await startServer({
        apiOnlyMode: true,
        requireProxySecret: false,
        externalRateLimitCheck: async () => {
          throw new Error('WAF_OR_REDIS_UNREACHABLE');
        },
      });
      try {
        for (const srvTarget of [extA, extB, extA]) {
          const okRes = await fetch(`${srvTarget.baseUrl}/api/enquiries`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Vercel-Forwarded-For': '198.51.100.88',
            },
            body: validBody,
          });
          expect(okRes.status).toBe(201);
        }
        // 4th request hits extB but shared external limiter enforces 429 across instances
        const blockedAcrossInstances = await fetch(`${extB.baseUrl}/api/enquiries`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Vercel-Forwarded-For': '198.51.100.88',
          },
          body: validBody,
        });
        expect(blockedAcrossInstances.status).toBe(429);

        // Fail-closed 503 if external rate-limit check errors
        const errRes = await fetch(`${brokenExt.baseUrl}/api/enquiries`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: validBody,
        });
        expect(errRes.status).toBe(503);
        expect(((await errRes.json()) as { error: string }).error).toBe('RATE_LIMITER_UNAVAILABLE');
      } finally {
        await new Promise<void>((resolve) => extA.server.close(() => resolve()));
        await new Promise<void>((resolve) => extB.server.close(() => resolve()));
        await new Promise<void>((resolve) => brokenExt.server.close(() => resolve()));
      }
    });

    it('enforces atomic bootstrap concurrency across two independent serverless app instances sharing transactional Firestore state', async () => {
      const now = Math.floor(Date.now() / 1000);
      const token = makeDecodedToken({
        uid: 'uid-saurav-concurrent',
        email: BOOTSTRAPPED_SUPER_ADMIN_EMAIL,
        email_verified: true,
        aud: BOOTSTRAP_TARGET_PROJECT_ID,
        iss: `https://securetoken.google.com/${BOOTSTRAP_TARGET_PROJECT_ID}`,
        auth_time: now - 10,
        firebase: { identities: { 'google.com': ['g-123'] }, sign_in_provider: 'google.com' },
      });

      let txLock = false;
      let txCommits = 0;
      let retired = false;
      const users = new Map<string, { role: UserRole; status: AccountStatus; email: string }>();
      const claims = new Map<string, Record<string, unknown>>();
      const auditLogs: Array<{ id: string }> = [];

      const sharedDeps: FirstSuperAdminBootstrapDeps = {
        isIamEnabled: () => true,
        resolveServerConfig: () => ({
          projectId: BOOTSTRAP_TARGET_PROJECT_ID,
          effectiveClientProjectId: BOOTSTRAP_TARGET_PROJECT_ID,
          firestoreDatabaseId: BOOTSTRAP_TARGET_DATABASE_ID,
          configSource: 'environment',
          clientServerProjectMismatch: false,
        }),
        verifyAuthUser: async () => ({
          disabled: false,
          emailVerified: true,
          email: BOOTSTRAPPED_SUPER_ADMIN_EMAIL,
          displayName: 'Saurav Founder',
          hasGoogleProvider: true,
          googleProviderEmail: BOOTSTRAPPED_SUPER_ADMIN_EMAIL,
        }),
        runBootstrapTransaction: async ({ uid, email, auditLogId }) => {
          if (txLock) {
            throw new BootstrapError(
              'BOOTSTRAP_CONCURRENT_REQUEST',
              409,
              'Super Admin bootstrap aborted due to concurrent Firestore transaction conflict.'
            );
          }
          txLock = true;
          try {
            await new Promise((resolve) => setTimeout(resolve, 40));
            if (retired || users.size > 0) {
              throw new BootstrapError(
                'BOOTSTRAP_ALREADY_RETIRED',
                409,
                'Super Admin bootstrap has already completed.'
              );
            }
            retired = true;
            users.set(uid, { role: 'SUPER_ADMIN', status: 'ACTIVE', email });
            txCommits += 1;
            auditLogs.push({ id: auditLogId });
          } finally {
            txLock = false;
          }
        },
        setCustomClaims: async (uid, customClaims) => {
          claims.set(uid, customClaims);
        },
      };

      const makeInstance = () => {
        const service = createSuperAdminBootstrapService();
        return startServer({
          apiOnlyMode: true,
          requireProxySecret: false,
          isAdminIamEnabledFn: () => true,
          resolveServerConfigFn: sharedDeps.resolveServerConfig,
          tokenVerifier: async (t) => {
            if (t !== 'tok-saurav') throw new Error('INVALID_TOKEN');
            return token;
          },
          bootstrapSuperAdminHandler: (decoded) =>
            service.bootstrapFirstSuperAdmin(decoded, sharedDeps),
        });
      };

      const srvA = await makeInstance();
      const srvB = await makeInstance();
      try {
        const [resA, resB] = await Promise.all([
          fetch(`${srvA.baseUrl}/api/admin/bootstrap-super-admin`, {
            method: 'POST',
            headers: { Authorization: 'Bearer tok-saurav' },
          }),
          fetch(`${srvB.baseUrl}/api/admin/bootstrap-super-admin`, {
            method: 'POST',
            headers: { Authorization: 'Bearer tok-saurav' },
          }),
        ]);
        const statuses = [resA.status, resB.status].sort();
        expect(statuses).toEqual([201, 409]);
        expect(txCommits).toBe(1);
        expect(users.size).toBe(1);
        expect(retired).toBe(true);
        expect(claims.get('uid-saurav-concurrent')).toEqual({
          role: 'SUPER_ADMIN',
          accountStatus: 'ACTIVE',
        });
      } finally {
        await new Promise<void>((resolve) => srvA.server.close(() => resolve()));
        await new Promise<void>((resolve) => srvB.server.close(() => resolve()));
      }
    });
  });

  describe('8. Phase 2J.3 — Native Node 22 ESM Execution & Serverless Readiness Verification', () => {
    it('enforces explicit .js relative imports across /api/index.ts & server.ts and executes cleanly in native Node.js 22 ESM', async () => {
      const rootDir = process.cwd();
      const entryPath = path.resolve(rootDir, 'api/index.ts');
      const indexSource = fs.readFileSync(entryPath, 'utf8');

      // 1. Explicit .js relative specifier & single default Express export
      expect(indexSource).toContain("from '../server.js'");
      expect(indexSource).not.toMatch(/from\s+['"]\.\.\/server['"]/);
      expect(Object.keys(vercelApiEntry)).toEqual(['default']);
      expect(typeof vercelApiEntry.default).toBe('function');

      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'alfa-2j3-esm-'));
      try {
        // 2. Verify independent bundling of /api/index.ts with esbuild Node22 ESM succeeds cleanly
        const bundleOut = path.join(tmpDir, 'bundled-api-index.mjs');
        const bundleResult = await esbuild.build({
          entryPoints: [entryPath],
          bundle: true,
          platform: 'node',
          target: 'node22',
          format: 'esm',
          packages: 'external',
          metafile: true,
          outfile: bundleOut,
        });
        const externalPkgs = [
          ...new Set(
            Object.values(bundleResult.metafile.outputs)[0].imports.map((i) => i.path)
          ),
        ];
        expect(externalPkgs).toContain('express');
        expect(externalPkgs).toContain('zod');
        expect(externalPkgs).toContain('firebase-admin/app');
        expect(externalPkgs).not.toContain('react');
        expect(externalPkgs).not.toContain('react-dom');
        expect(externalPkgs).not.toContain('lightweight-charts');
        expect(externalPkgs).not.toContain('firebase/firestore');

        // 3. Verify TRUE native Node.js 22 ESM unbundled execution (bundle: false + node_modules symlink)
        fs.writeFileSync(
          path.join(tmpDir, 'package.json'),
          JSON.stringify({ type: 'module' }),
          'utf8'
        );
        fs.symlinkSync(
          path.resolve(rootDir, 'node_modules'),
          path.join(tmpDir, 'node_modules'),
          'dir'
        );

        const tsSources = [
          entryPath,
          path.resolve(rootDir, 'server.ts'),
          path.resolve(rootDir, 'src/lib/requestSecurity.ts'),
          path.resolve(rootDir, 'src/lib/firebaseAdmin.ts'),
          path.resolve(rootDir, 'src/middleware/authMiddleware.ts'),
          path.resolve(rootDir, 'src/middleware/roleMiddleware.ts'),
          path.resolve(rootDir, 'src/services/complianceService.ts'),
          path.resolve(rootDir, 'src/config/rbac.ts'),
          path.resolve(rootDir, 'src/types/domain.ts'),
        ];

        await esbuild.build({
          entryPoints: tsSources,
          outbase: rootDir,
          bundle: false,
          platform: 'node',
          target: 'node22',
          format: 'esm',
          outdir: tmpDir,
        });

        const compiledIndexUrl = pathToFileURL(path.join(tmpDir, 'api/index.js')).href;
        const nodeProbe = execFileSync(
          process.execPath,
          [
            '--input-type=module',
            '-e',
            `
              import http from 'node:http';
              const mod = await import(${JSON.stringify(compiledIndexUrl)});
              const keys = Object.keys(mod);
              const srv = http.createServer(mod.default);
              await new Promise((r) => srv.listen(0, '127.0.0.1', r));
              const port = srv.address().port;
              const hRes = await fetch('http://127.0.0.1:' + port + '/api/index?__alfa_path=health');
              const hJson = await hRes.json();
              const bRes = await fetch('http://127.0.0.1:' + port + '/api/index?__alfa_path=admin/bootstrap-super-admin', {
                method: 'POST',
                headers: { Authorization: 'Bearer fake-token' }
              });
              const bJson = await bRes.json();
              await new Promise((r) => srv.close(r));
              console.log(JSON.stringify({
                keys,
                isFn: typeof mod.default === 'function',
                healthStatus: hRes.status,
                healthOk: hJson.ok,
                bootStatus: bRes.status,
                bootError: bJson.error
              }));
            `,
          ],
          {
            env: {
              PATH: process.env.PATH,
              VERCEL: '1',
              NODE_ENV: 'production',
              FIREBASE_PROJECT_ID: 'alfa-research',
              VITE_FIREBASE_PROJECT_ID: 'alfa-research',
              FIREBASE_ADMIN_IAM_ENABLED: 'true',
            },
            encoding: 'utf8',
          }
        );

        const probeResult = JSON.parse(nodeProbe.trim()) as {
          keys: string[];
          isFn: boolean;
          healthStatus: number;
          healthOk: boolean;
          bootStatus: number;
          bootError: string;
        };
        expect(probeResult).toEqual({
          keys: ['default'],
          isFn: true,
          healthStatus: 200,
          healthOk: true,
          // VERCEL=1 + FIREBASE_ADMIN_IAM_ENABLED=true without credentials MUST fail closed with 503 ADMIN_IAM_UNAVAILABLE
          bootStatus: 503,
          bootError: 'ADMIN_IAM_UNAVAILABLE',
        });
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    });
  });

  describe('9. Phase 2J.5 — Targeted Security Patch Regression Tests (M-1, L-1, L-3)', () => {
    async function startPatchServer(appOptions: Parameters<typeof createApp>[0]) {
      const app = createApp(appOptions);
      const srv = await new Promise<http.Server>((resolve) => {
        const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
      });
      const address = srv.address() as AddressInfo;
      return {
        server: srv,
        baseUrl: `http://127.0.0.1:${address.port}`,
      };
    }

    it('M-1: fails closed to "unknown" when trustVercelClientIp is true and never falls back to req.ip or spoofed x-forwarded-for, while preserving local dev behavior', async () => {
      const vercelSrv = await startPatchServer({
        apiOnlyMode: true,
        requireProxySecret: false,
        trustVercelClientIp: true,
        isAdminIamEnabledFn: () => true,
        resolveServerConfigFn: () => ({
          projectId: BOOTSTRAP_TARGET_PROJECT_ID,
          effectiveClientProjectId: BOOTSTRAP_TARGET_PROJECT_ID,
          firestoreDatabaseId: BOOTSTRAP_TARGET_DATABASE_ID,
          configSource: 'environment',
          clientServerProjectMismatch: false,
        }),
        bootstrapRateLimit: { maxPerIp: 1, maxGlobal: 50, windowMs: 60_000 },
        tokenVerifier: async () => {
          throw new Error('INVALID_TOKEN');
        },
      });

      try {
        // 1. Valid x-vercel-forwarded-for (right-most hop) overrides spoofed x-forwarded-for
        const vffFirst = await fetch(`${vercelSrv.baseUrl}/api/admin/bootstrap-super-admin`, {
          method: 'POST',
          headers: {
            Authorization: 'Bearer bad',
            'x-vercel-forwarded-for': '198.51.100.1, 203.0.113.41',
            'x-forwarded-for': '192.0.2.10',
          },
        });
        const vffSecondDifferentSpoofXff = await fetch(
          `${vercelSrv.baseUrl}/api/admin/bootstrap-super-admin`,
          {
            method: 'POST',
            headers: {
              Authorization: 'Bearer bad',
              'x-vercel-forwarded-for': '198.51.100.99, 203.0.113.41',
              'x-forwarded-for': '192.0.2.99',
            },
          }
        );
        expect(vffFirst.status).toBe(401);
        expect(vffSecondDifferentSpoofXff.status).toBe(429);

        // 2. Valid x-real-ip fallback when x-vercel-forwarded-for is absent (gets its own bucket)
        const realIpFirst = await fetch(`${vercelSrv.baseUrl}/api/admin/bootstrap-super-admin`, {
          method: 'POST',
          headers: {
            Authorization: 'Bearer bad',
            'x-real-ip': '203.0.113.42',
            'x-forwarded-for': '192.0.2.10',
          },
        });
        const realIpSecond = await fetch(`${vercelSrv.baseUrl}/api/admin/bootstrap-super-admin`, {
          method: 'POST',
          headers: {
            Authorization: 'Bearer bad',
            'x-real-ip': '203.0.113.42',
            'x-forwarded-for': '192.0.2.88',
          },
        });
        expect(realIpFirst.status).toBe(401);
        expect(realIpSecond.status).toBe(429);

        // 3. Missing trusted headers + spoofed x-forwarded-for MUST collapse to 'unknown' (NEVER req.ip / x-forwarded-for)
        const missingHeadersFirst = await fetch(
          `${vercelSrv.baseUrl}/api/admin/bootstrap-super-admin`,
          {
            method: 'POST',
            headers: {
              Authorization: 'Bearer bad',
              'x-forwarded-for': '198.51.100.201',
            },
          }
        );
        expect(missingHeadersFirst.status).toBe(401);

        // Different spoofed x-forwarded-for STILL hits 'unknown' bucket -> 429 immediately!
        const missingHeadersDifferentSpoof = await fetch(
          `${vercelSrv.baseUrl}/api/admin/bootstrap-super-admin`,
          {
            method: 'POST',
            headers: {
              Authorization: 'Bearer bad',
              'x-forwarded-for': '198.51.100.202',
            },
          }
        );
        expect(missingHeadersDifferentSpoof.status).toBe(429);

        // 4. Malformed right-most Vercel IP + spoofed x-forwarded-for ALSO fails closed to 'unknown' -> 429
        const malformedRightmostWithSpoof = await fetch(
          `${vercelSrv.baseUrl}/api/admin/bootstrap-super-admin`,
          {
            method: 'POST',
            headers: {
              Authorization: 'Bearer bad',
              'x-vercel-forwarded-for': '203.0.113.99, malformed-hop',
              'x-forwarded-for': '198.51.100.203',
            },
          }
        );
        expect(malformedRightmostWithSpoof.status).toBe(429);
      } finally {
        await new Promise<void>((resolve) => vercelSrv.server.close(() => resolve()));
      }

      // 5. Local-development behavior (trustVercelClientIp: false) preserves req.ip / trust-proxy behavior
      const localSrv = await startPatchServer({
        apiOnlyMode: true,
        requireProxySecret: false,
        trustVercelClientIp: false,
        isAdminIamEnabledFn: () => true,
        resolveServerConfigFn: () => ({
          projectId: BOOTSTRAP_TARGET_PROJECT_ID,
          effectiveClientProjectId: BOOTSTRAP_TARGET_PROJECT_ID,
          firestoreDatabaseId: BOOTSTRAP_TARGET_DATABASE_ID,
          configSource: 'environment',
          clientServerProjectMismatch: false,
        }),
        bootstrapRateLimit: { maxPerIp: 1, maxGlobal: 50, windowMs: 60_000 },
        tokenVerifier: async () => {
          throw new Error('INVALID_TOKEN');
        },
      });
      try {
        const localIp1 = await fetch(`${localSrv.baseUrl}/api/admin/bootstrap-super-admin`, {
          method: 'POST',
          headers: {
            Authorization: 'Bearer bad',
            'x-forwarded-for': '198.51.100.21',
          },
        });
        const localIp2 = await fetch(`${localSrv.baseUrl}/api/admin/bootstrap-super-admin`, {
          method: 'POST',
          headers: {
            Authorization: 'Bearer bad',
            'x-forwarded-for': '198.51.100.22',
          },
        });
        const localIp1Repeat = await fetch(`${localSrv.baseUrl}/api/admin/bootstrap-super-admin`, {
          method: 'POST',
          headers: {
            Authorization: 'Bearer bad',
            'x-forwarded-for': '198.51.100.21',
          },
        });
        expect(localIp1.status).toBe(401);
        expect(localIp2.status).toBe(401);
        expect(localIp1Repeat.status).toBe(429);
      } finally {
        await new Promise<void>((resolve) => localSrv.server.close(() => resolve()));
      }
    });

    it('L-1: enforces strict origin parsing without parseAllowedOrigins fallback while preserving Preview/Production same-origin and localhost dev', async () => {
      // 1. Unit checks for strict parser
      expect(
        parseStrictAllowedOrigins(
          [
            '',
            'not-a-url',
            '*',
            'https://*.alfaresearch.in',
            'https://user:pass@partner.alfaresearch.in',
            'https://partner.alfaresearch.in/subpath',
            'https://partner.alfaresearch.in?query=1',
            'https://partner.alfaresearch.in#hash',
            'http://localhost:3000',
            'http://partner.alfaresearch.in',
          ].join(','),
          false
        )
      ).toEqual([]);

      // Localhost dev allows ONLY valid loopback HTTP origins when opted in, never non-localhost HTTP
      expect(
        parseStrictAllowedOrigins(
          'http://localhost:3000,http://127.0.0.1:5173,http://evil.example,https://user:pass@localhost:3000,http://localhost:3000/path',
          true
        )
      ).toEqual(['http://localhost:3000', 'http://127.0.0.1:5173']);

      const prevAllowedOrigins = process.env.ALLOWED_ORIGINS;
      const prevVercel = process.env.VERCEL;
      const prevNodeEnv = process.env.NODE_ENV;

      try {
        // 2. Production Vercel mode with HTTP / credentialed / path / malformed / empty ALLOWED_ORIGINS
        process.env.VERCEL = '1';
        process.env.NODE_ENV = 'production';

        for (const badEnvValue of [
          '',
          'http://localhost:3000',
          'http://partner.alfaresearch.in',
          'https://user:pass@partner.alfaresearch.in',
          'https://partner.alfaresearch.in/app',
          'not-a-valid-url',
        ]) {
          process.env.ALLOWED_ORIGINS = badEnvValue;
          const prodSrv = await startPatchServer({
            apiOnlyMode: true,
            requireProxySecret: false,
            enforceOriginProtection: true,
            normalizeVercelRewritePath: true,
          });
          try {
            // Cross-origin MUST fail closed (even if domain matches stripped host from malformed/credentialed/HTTP entry)
            for (const candidateCrossOrigin of [
              'http://localhost:3000',
              'https://partner.alfaresearch.in',
              'http://partner.alfaresearch.in',
            ]) {
              const blocked = await fetch(
                `${prodSrv.baseUrl}/api/index?${VERCEL_INTERNAL_PATH_PARAM}=health`,
                {
                  headers: {
                    Origin: candidateCrossOrigin,
                    'X-Forwarded-Host': 'alfa-research.vercel.app',
                    'X-Forwarded-Proto': 'https',
                  },
                }
              );
              expect(blocked.status).toBe(403);
              expect(((await blocked.json()) as { error: string }).error).toBe('CORS_ORIGIN_DENIED');
              expect(blocked.headers.get('access-control-allow-origin')).toBeNull();
            }

            // Legitimate same-origin Vercel Preview & Production requests still succeed cleanly
            for (const host of [
              'alfa-research.vercel.app',
              'alfa-research-git-patch-2j5.vercel.app',
            ]) {
              const sameOriginRes = await fetch(
                `${prodSrv.baseUrl}/api/index?${VERCEL_INTERNAL_PATH_PARAM}=health`,
                {
                  headers: {
                    Origin: `https://${host}`,
                    'X-Forwarded-Host': host,
                    'X-Forwarded-Proto': 'https',
                  },
                }
              );
              expect(sameOriginRes.status).toBe(200);
              expect(sameOriginRes.headers.get('access-control-allow-origin')).toBeNull();
            }
          } finally {
            await new Promise<void>((resolve) => prodSrv.server.close(() => resolve()));
          }
        }

        // 3. Valid localhost development configuration works cleanly without leaking non-localhost HTTP
        delete process.env.VERCEL;
        process.env.NODE_ENV = 'development';
        process.env.ALLOWED_ORIGINS = 'http://localhost:3000,http://evil.example';
        const devSrv = await startPatchServer({
          apiOnlyMode: true,
          requireProxySecret: false,
          enforceOriginProtection: true,
        });
        try {
          const localhostAllowed = await fetch(`${devSrv.baseUrl}/api/health`, {
            headers: {
              Origin: 'http://localhost:3000',
              Host: '127.0.0.1:3000',
            },
          });
          expect(localhostAllowed.status).toBe(200);
          expect(localhostAllowed.headers.get('access-control-allow-origin')).toBe(
            'http://localhost:3000'
          );

          const nonLocalhostHttpDenied = await fetch(`${devSrv.baseUrl}/api/health`, {
            headers: {
              Origin: 'http://evil.example',
              Host: '127.0.0.1:3000',
            },
          });
          expect(nonLocalhostHttpDenied.status).toBe(403);
          expect(((await nonLocalhostHttpDenied.json()) as { error: string }).error).toBe(
            'CORS_ORIGIN_DENIED'
          );
        } finally {
          await new Promise<void>((resolve) => devSrv.server.close(() => resolve()));
        }
      } finally {
        if (prevAllowedOrigins === undefined) {
          delete process.env.ALLOWED_ORIGINS;
        } else {
          process.env.ALLOWED_ORIGINS = prevAllowedOrigins;
        }
        if (prevVercel === undefined) {
          delete process.env.VERCEL;
        } else {
          process.env.VERCEL = prevVercel;
        }
        if (prevNodeEnv === undefined) {
          delete process.env.NODE_ENV;
        } else {
          process.env.NODE_ENV = prevNodeEnv;
        }
      }
    });

    it('L-3: applies identical strict traversal, encoded separator, null-byte, backslash, and recursion validation to direct /api/* paths', async () => {
      // Valid direct /api/* routes normalize cleanly with query strings preserved
      expect(normalizeVercelApiRequestUrl('/api/health')).toEqual({
        ok: true,
        normalizedUrl: '/api/health',
      });
      expect(normalizeVercelApiRequestUrl('/api/health/')).toEqual({
        ok: true,
        normalizedUrl: '/api/health',
      });
      expect(normalizeVercelApiRequestUrl('/api/admin/users/uid_123?tag=a&tag=b')).toEqual({
        ok: true,
        normalizedUrl: '/api/admin/users/uid_123?tag=a&tag=b',
      });
      expect(normalizeVercelApiRequestUrl('/api')).toEqual({
        ok: true,
        normalizedUrl: '/api',
      });
      expect(normalizeVercelApiRequestUrl('/api/')).toEqual({
        ok: true,
        normalizedUrl: '/api',
      });

      // Direct /api/* path attacks MUST fail closed identically to ?__alfa_path=
      const maliciousDirectApiUrls = [
        '/api/admin/../health',
        '/api/admin/./health',
        '/api/..',
        '/api/admin%2f..%2fhealth',
        '/api/admin%2F..%2Fhealth',
        '/api/admin%252f..%252fhealth',
        '/api/admin%5chealth',
        '/api/admin%5Chealth',
        '/api/admin%00health',
        '/api/admin\\health',
        '/api//health',
        '/api/admin@evil.example',
        '/api/https://evil.example/health',
        '/api/health.json',
        '/api/%E0%A4%A',
        '/api/health?__alfa_path=admin/overview',
      ];

      for (const badDirectUrl of maliciousDirectApiUrls) {
        const res = normalizeVercelApiRequestUrl(badDirectUrl);
        expect(res.ok, `Expected rejection for direct API path: ${badDirectUrl}`).toBe(false);
        if (!res.ok) {
          expect(res.status).toBe(400);
          expect(res.error).toBe('INVALID_REQUEST_PATH');
        }
      }

      // Direct recursion segments fail closed with 404 NOT_FOUND
      for (const directRecursiveUrl of [
        '/api/index',
        '/api/index/',
        '/api/index/test',
        '/api/_proxy',
        '/api/proxy/health',
      ]) {
        expect(normalizeVercelApiRequestUrl(directRecursiveUrl)).toMatchObject({
          ok: false,
          status: 404,
          error: 'NOT_FOUND',
        });
      }

      // Live HTTP check against Express middleware with normalizeVercelRewritePath=true
      const srv = await startPatchServer({
        apiOnlyMode: true,
        requireProxySecret: false,
        normalizeVercelRewritePath: true,
      });
      try {
        const directHealth = await fetch(`${srv.baseUrl}/api/health?foo=bar`);
        expect(directHealth.status).toBe(200);

        const directEncodedRes = await fetch(`${srv.baseUrl}/api/admin%2f..%2fhealth`);
        expect(directEncodedRes.status).toBe(400);
        expect(((await directEncodedRes.json()) as { error: string }).error).toBe(
          'INVALID_REQUEST_PATH'
        );

        const directOverrideRes = await fetch(
          `${srv.baseUrl}/api/health?${VERCEL_INTERNAL_PATH_PARAM}=admin/overview`
        );
        expect(directOverrideRes.status).toBe(400);
        expect(((await directOverrideRes.json()) as { error: string }).error).toBe(
          'INVALID_REQUEST_PATH'
        );

        const directProxyRes = await fetch(`${srv.baseUrl}/api/_proxy`);
        expect(directProxyRes.status).toBe(404);
        expect(((await directProxyRes.json()) as { error: string }).error).toBe('NOT_FOUND');
      } finally {
        await new Promise<void>((resolve) => srv.server.close(() => resolve()));
      }
    });
  });

  describe('10. Vercel Node.js ERR_REQUIRE_ESM & JWKS Verification Regression Tests', () => {
    it('loads firebase-admin/auth, jwks-rsa, and compiled /api/index.ts with --no-experimental-require-module without ERR_REQUIRE_ESM', async () => {
      const rootDir = process.cwd();
      const jwksPkgPath = path.resolve(rootDir, 'node_modules/jwks-rsa/package.json');
      const jwksPkg = JSON.parse(fs.readFileSync(jwksPkgPath, 'utf8')) as {
        version: string;
        dependencies?: Record<string, string>;
      };

      const nestedJosePkgPath = path.resolve(
        rootDir,
        'node_modules/jwks-rsa/node_modules/jose/package.json'
      );
      const rootJosePkgPath = path.resolve(rootDir, 'node_modules/jose/package.json');
      const resolvedJosePkgPath = fs.existsSync(nestedJosePkgPath)
        ? nestedJosePkgPath
        : rootJosePkgPath;
      const resolvedJosePkg = JSON.parse(fs.readFileSync(resolvedJosePkgPath, 'utf8')) as {
        version: string;
        exports?: { '.'?: { require?: string } };
      };

      expect(jwksPkg.version.startsWith('3.')).toBe(true);
      expect(resolvedJosePkg.version.startsWith('4.')).toBe(true);
      expect(resolvedJosePkg.exports?.['.']?.require).toBe('./dist/node/cjs/index.js');

      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'alfa-no-req-esm-'));
      try {
        fs.writeFileSync(
          path.join(tmpDir, 'package.json'),
          JSON.stringify({ type: 'module' }),
          'utf8'
        );
        fs.symlinkSync(
          path.resolve(rootDir, 'node_modules'),
          path.join(tmpDir, 'node_modules'),
          'dir'
        );

        await esbuild.build({
          entryPoints: [
            path.resolve(rootDir, 'api/index.ts'),
            path.resolve(rootDir, 'server.ts'),
            path.resolve(rootDir, 'src/lib/requestSecurity.ts'),
            path.resolve(rootDir, 'src/lib/firebaseAdmin.ts'),
            path.resolve(rootDir, 'src/middleware/authMiddleware.ts'),
            path.resolve(rootDir, 'src/middleware/roleMiddleware.ts'),
            path.resolve(rootDir, 'src/services/complianceService.ts'),
            path.resolve(rootDir, 'src/config/rbac.ts'),
            path.resolve(rootDir, 'src/types/domain.ts'),
          ],
          outbase: rootDir,
          bundle: false,
          platform: 'node',
          target: 'node22',
          format: 'esm',
          outdir: tmpDir,
        });

        const compiledIndexUrl = pathToFileURL(path.join(tmpDir, 'api/index.js')).href;
        const unsignedJwtHeader = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString(
          'base64url'
        );
        const unsignedJwtPayload = Buffer.from(
          JSON.stringify({
            iss: 'https://securetoken.google.com/alfa-research',
            aud: 'alfa-research',
            sub: 'forged-uid',
            role: 'SUPER_ADMIN',
          })
        ).toString('base64url');
        const unsignedJwt = `${unsignedJwtHeader}.${unsignedJwtPayload}.`;

        const probeOutput = execFileSync(
          process.execPath,
          [
            '--no-experimental-require-module',
            '--input-type=module',
            '-e',
            `
              import http from 'node:http';
              import { getAuth } from 'firebase-admin/auth';
              const mod = await import(${JSON.stringify(compiledIndexUrl)});
              const srv = http.createServer(mod.default);
              await new Promise((r) => srv.listen(0, '127.0.0.1', r));
              const port = srv.address().port;
              const healthRes = await fetch('http://127.0.0.1:' + port + '/api/index?__alfa_path=health');
              const unauthRes = await fetch('http://127.0.0.1:' + port + '/api/index?__alfa_path=auth/me');
              const invalidRes = await fetch('http://127.0.0.1:' + port + '/api/index?__alfa_path=auth/me', {
                headers: { Authorization: 'Bearer invalid.jwt.token' }
              });
              const unsignedRes = await fetch('http://127.0.0.1:' + port + '/api/index?__alfa_path=auth/me', {
                headers: { Authorization: 'Bearer ' + ${JSON.stringify(unsignedJwt)} }
              });
              await new Promise((r) => srv.close(r));
              console.log(JSON.stringify({
                hasGetAuth: typeof getAuth === 'function',
                healthStatus: healthRes.status,
                unauthStatus: unauthRes.status,
                unauthError: (await unauthRes.json()).error,
                invalidStatus: invalidRes.status,
                invalidError: (await invalidRes.json()).error,
                unsignedStatus: unsignedRes.status,
                unsignedError: (await unsignedRes.json()).error,
              }));
            `,
          ],
          {
            env: {
              PATH: process.env.PATH,
              VERCEL: '1',
              NODE_ENV: 'production',
              FIREBASE_PROJECT_ID: 'alfa-research',
              VITE_FIREBASE_PROJECT_ID: 'alfa-research',
              FIREBASE_ADMIN_IAM_ENABLED: 'false',
            },
            encoding: 'utf8',
          }
        );

        expect(JSON.parse(probeOutput.trim())).toEqual({
          hasGetAuth: true,
          healthStatus: 200,
          unauthStatus: 401,
          unauthError: 'UNAUTHENTICATED',
          invalidStatus: 401,
          invalidError: 'INVALID_CREDENTIALS',
          unsignedStatus: 401,
          unsignedError: 'INVALID_CREDENTIALS',
        });
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    });

    it('retrieves and caches JWKS keys via jwks-rsa + jose CJS under --no-experimental-require-module and rejects tampered, expired, unknown-kid, and invalid-claim tokens', () => {
      const output = execFileSync(
        process.execPath,
        [
          '--no-experimental-require-module',
          '--input-type=module',
          '-e',
          `
            import http from 'node:http';
            import crypto from 'node:crypto';
            import { createRequire } from 'node:module';

            const req = createRequire(import.meta.url);
            const adminReq = createRequire(req.resolve('firebase-admin/auth'));
            const jwksRsa = adminReq('jwks-rsa');
            const jwt = adminReq('jsonwebtoken');

            const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
            const publicJwk = {
              ...publicKey.export({ format: 'jwk' }),
              kid: 'alfa-test-kid-1',
              use: 'sig',
              alg: 'RS256',
            };

            let jwksFetches = 0;
            const jwksServer = http.createServer((request, response) => {
              if (request.url === '/jwks.json') {
                jwksFetches += 1;
                response.writeHead(200, { 'Content-Type': 'application/json' });
                response.end(JSON.stringify({ keys: [publicJwk] }));
                return;
              }
              response.writeHead(404);
              response.end();
            });

            await new Promise((resolve) => jwksServer.listen(0, '127.0.0.1', resolve));
            const port = jwksServer.address().port;

            try {
              const client = jwksRsa({
                jwksUri: 'http://127.0.0.1:' + port + '/jwks.json',
                cache: true,
                rateLimit: true,
              });

              const key1 = await client.getSigningKey('alfa-test-kid-1');
              const key2 = await client.getSigningKey('alfa-test-kid-1');
              const jwksFetchesAfterCachedLookup = jwksFetches;
              const pem = key1.getPublicKey();

              const validToken = jwt.sign(
                { sub: 'uid-valid-1', email_verified: true },
                privateKey,
                {
                  algorithm: 'RS256',
                  keyid: 'alfa-test-kid-1',
                  issuer: 'https://securetoken.google.com/alfa-research',
                  audience: 'alfa-research',
                  expiresIn: '5m',
                }
              );

              const decodedValid = jwt.verify(validToken, pem, {
                algorithms: ['RS256'],
                issuer: 'https://securetoken.google.com/alfa-research',
                audience: 'alfa-research',
              });

              const parts = validToken.split('.');
              const tamperedToken = parts[0] + '.' + parts[1] + '.tamperedSigXYZ';

              const expiredToken = jwt.sign(
                { sub: 'uid-expired' },
                privateKey,
                {
                  algorithm: 'RS256',
                  keyid: 'alfa-test-kid-1',
                  issuer: 'https://securetoken.google.com/alfa-research',
                  audience: 'alfa-research',
                  expiresIn: '-10s',
                }
              );

              const hs256Token = jwt.sign(
                { sub: 'uid-alg-confusion' },
                pem,
                {
                  algorithm: 'HS256',
                  issuer: 'https://securetoken.google.com/alfa-research',
                  audience: 'alfa-research',
                }
              );

              const wrongProjectToken = jwt.sign(
                { sub: 'uid-wrong-proj' },
                privateKey,
                {
                  algorithm: 'RS256',
                  keyid: 'alfa-test-kid-1',
                  issuer: 'https://securetoken.google.com/omega-safeguard-r2sm5',
                  audience: 'omega-safeguard-r2sm5',
                  expiresIn: '5m',
                }
              );

              const checkReject = (fn) => {
                try {
                  fn();
                  return false;
                } catch {
                  return true;
                }
              };

              let unknownKidRejected = false;
              try {
                await client.getSigningKey('unknown-kid-999');
              } catch {
                unknownKidRejected = true;
              }

              console.log(JSON.stringify({
                samePem: pem === key2.getPublicKey() && pem.includes('BEGIN PUBLIC KEY'),
                jwksFetchesAfterCachedLookup,
                jwksFetchesAfterUnknownKid: jwksFetches,
                validSub: decodedValid.sub,
                tamperedRejected: checkReject(() => jwt.verify(tamperedToken, pem, { algorithms: ['RS256'] })),
                expiredRejected: checkReject(() => jwt.verify(expiredToken, pem, { algorithms: ['RS256'] })),
                hs256Rejected: checkReject(() => jwt.verify(hs256Token, pem, { algorithms: ['RS256'] })),
                wrongProjectRejected: checkReject(() =>
                  jwt.verify(wrongProjectToken, pem, {
                    algorithms: ['RS256'],
                    issuer: 'https://securetoken.google.com/alfa-research',
                    audience: 'alfa-research',
                  })
                ),
                unknownKidRejected,
              }));
            } finally {
              await new Promise((resolve) => jwksServer.close(resolve));
            }
          `,
        ],
        { encoding: 'utf8' }
      );

      expect(JSON.parse(output.trim())).toEqual({
        samePem: true,
        jwksFetchesAfterCachedLookup: 1,
        jwksFetchesAfterUnknownKid: 2,
        validSub: 'uid-valid-1',
        tamperedRejected: true,
        expiredRejected: true,
        hs256Rejected: true,
        wrongProjectRejected: true,
        unknownKidRejected: true,
      });
    });

    it('rejects empty, oversized, malformed, and unsigned tokens fail-closed in verifyFirebaseIdToken()', async () => {
      const { verifyFirebaseIdToken } = await import('../src/lib/firebaseAdmin');

      const prevProj = process.env.FIREBASE_PROJECT_ID;
      const prevViteProj = process.env.VITE_FIREBASE_PROJECT_ID;
      const prevIam = process.env.FIREBASE_ADMIN_IAM_ENABLED;
      process.env.FIREBASE_PROJECT_ID = 'alfa-research';
      process.env.VITE_FIREBASE_PROJECT_ID = 'alfa-research';
      process.env.FIREBASE_ADMIN_IAM_ENABLED = 'false';

      try {
        await expect(verifyFirebaseIdToken('')).rejects.toThrow('INVALID_TOKEN_FORMAT');
        await expect(verifyFirebaseIdToken('a'.repeat(8193))).rejects.toThrow(
          'INVALID_TOKEN_FORMAT'
        );
        await expect(verifyFirebaseIdToken('not-a-valid-jwt')).rejects.toThrow();

        const unsignedHeader = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString(
          'base64url'
        );
        const unsignedPayload = Buffer.from(
          JSON.stringify({
            iss: 'https://securetoken.google.com/alfa-research',
            aud: 'alfa-research',
            sub: 'forged-uid',
            email: 'saurav3498@gmail.com',
            email_verified: true,
            role: 'SUPER_ADMIN',
            exp: Math.floor(Date.now() / 1000) + 3600,
          })
        ).toString('base64url');
        await expect(
          verifyFirebaseIdToken(`${unsignedHeader}.${unsignedPayload}.`)
        ).rejects.toThrow();
      } finally {
        if (prevProj === undefined) delete process.env.FIREBASE_PROJECT_ID;
        else process.env.FIREBASE_PROJECT_ID = prevProj;
        if (prevViteProj === undefined) delete process.env.VITE_FIREBASE_PROJECT_ID;
        else process.env.VITE_FIREBASE_PROJECT_ID = prevViteProj;
        if (prevIam === undefined) delete process.env.FIREBASE_ADMIN_IAM_ENABLED;
        else process.env.FIREBASE_ADMIN_IAM_ENABLED = prevIam;
      }
    });
  });

  describe('11. Vercel Original-Path-Preserving Rewrite Normalization Regression Tests', () => {
    it('accepts Vercel original-path-preserving rewrites when rawPathname and __alfa_path independently validate to the exact same URL, while rejecting mismatches and traversal', () => {
      // 1. Original-path-preserving rewrite formats delivered by Vercel
      expect(normalizeVercelApiRequestUrl('/api/health?__alfa_path=health')).toEqual({
        ok: true,
        normalizedUrl: '/api/health',
      });
      expect(normalizeVercelApiRequestUrl('/api/health/?__alfa_path=health')).toEqual({
        ok: true,
        normalizedUrl: '/api/health',
      });
      expect(normalizeVercelApiRequestUrl('/api/auth/me?__alfa_path=auth/me')).toEqual({
        ok: true,
        normalizedUrl: '/api/auth/me',
      });
      expect(
        normalizeVercelApiRequestUrl(
          '/api/admin/users/uid_123/role?__alfa_path=admin/users/uid_123/role&tag=a&tag=b'
        )
      ).toEqual({
        ok: true,
        normalizedUrl: '/api/admin/users/uid_123/role?tag=a&tag=b',
      });
      expect(
        normalizeVercelApiRequestUrl(
          '/api/regulated/subscriptions/checkout?__alfa_path=regulated%2Fsubscriptions%2Fcheckout&plan=equity-cash'
        )
      ).toEqual({
        ok: true,
        normalizedUrl: '/api/regulated/subscriptions/checkout?plan=equity-cash',
      });
      expect(normalizeVercelApiRequestUrl('/api?__alfa_path=')).toEqual({
        ok: true,
        normalizedUrl: '/api',
      });
      expect(normalizeVercelApiRequestUrl('/api/?__alfa_path=')).toEqual({
        ok: true,
        normalizedUrl: '/api',
      });

      // 2. Existing /api/index rewrite and direct /api/health formats continue working
      expect(normalizeVercelApiRequestUrl('/api/index?__alfa_path=health')).toEqual({
        ok: true,
        normalizedUrl: '/api/health',
      });
      expect(normalizeVercelApiRequestUrl('/api/index/?__alfa_path=auth/me&tag=a')).toEqual({
        ok: true,
        normalizedUrl: '/api/auth/me?tag=a',
      });
      expect(normalizeVercelApiRequestUrl('/api/health')).toEqual({
        ok: true,
        normalizedUrl: '/api/health',
      });

      // 3. Mismatched path vs __alfa_path parameter, traversal, encoding, and duplicate params MUST fail closed
      const rejectedCases = [
        '/api/health?__alfa_path=admin/overview',
        '/api?__alfa_path=health',
        '/api/health?__alfa_path=',
        '/api/health?__alfa_path=_proxy',
        '/api/admin/../health?__alfa_path=health',
        '/api/health?__alfa_path=admin/../health',
        '/api/admin/../health?__alfa_path=admin/../health',
        '/api/admin%2f..%2fhealth?__alfa_path=health',
        '/api/health?__alfa_path=admin%252f..%252fhealth',
        '/api/health?__alfa_path=/health',
        '/api/health?__alfa_path=health&__alfa_path=health',
        '/other/health?__alfa_path=health',
      ];
      for (const badUrl of rejectedCases) {
        expect(normalizeVercelApiRequestUrl(badUrl), `Expected 400 for ${badUrl}`).toMatchObject({
          ok: false,
          status: 400,
          error: 'INVALID_REQUEST_PATH',
        });
      }

      // 4. Forbidden first segment matching in both -> 404 NOT_FOUND
      expect(normalizeVercelApiRequestUrl('/api/_proxy?__alfa_path=_proxy')).toMatchObject({
        ok: false,
        status: 404,
        error: 'NOT_FOUND',
      });
    });

    it('routes live HTTP requests for /api/health?__alfa_path=health, /api/auth/me?__alfa_path=auth/me, and nested queries through Express while failing closed on mismatches', async () => {
      const srv = await startTestServer({
        apiOnlyMode: true,
        requireProxySecret: false,
        trustVercelClientIp: true,
        enforceOriginProtection: true,
        normalizeVercelRewritePath: true,
        allowInsecureLocalhost: true,
        isAdminIamEnabledFn: () => true,
      });

      try {
        // Original-path-preserving rewrite: /api/health?__alfa_path=health -> 200
        const healthRes = await fetch(
          `${srv.baseUrl}/api/health?${VERCEL_INTERNAL_PATH_PARAM}=health`
        );
        expect(healthRes.status).toBe(200);
        expect(await healthRes.json()).toEqual({
          ok: true,
          regulatoryStatus: 'DEVELOPMENT_EDUCATIONAL',
        });

        // Original-path-preserving rewrite: /api/auth/me?__alfa_path=auth/me -> 200 with Bearer token
        const meRes = await fetch(
          `${srv.baseUrl}/api/auth/me?${VERCEL_INTERNAL_PATH_PARAM}=auth/me&tag=a`,
          {
            headers: { Authorization: 'Bearer token-member' },
          }
        );
        expect(meRes.status).toBe(200);
        expect(await meRes.json()).toMatchObject({
          uid: 'uid-member-1',
          role: 'MEMBER',
          status: 'UNVERIFIED',
        });

        // Bare /api?__alfa_path= -> 404 NOT_FOUND
        const bareRes = await fetch(`${srv.baseUrl}/api?${VERCEL_INTERNAL_PATH_PARAM}=`);
        expect(bareRes.status).toBe(404);
        expect(((await bareRes.json()) as { error: string }).error).toBe('NOT_FOUND');

        // Legacy /api/index?__alfa_path=health and direct /api/health still succeed
        expect((await fetch(`${srv.baseUrl}/api/index?${VERCEL_INTERNAL_PATH_PARAM}=health`)).status).toBe(
          200
        );
        expect((await fetch(`${srv.baseUrl}/api/health`)).status).toBe(200);

        // Mismatched override and traversal remain 400 INVALID_REQUEST_PATH
        const mismatchRes = await fetch(
          `${srv.baseUrl}/api/health?${VERCEL_INTERNAL_PATH_PARAM}=admin/overview`
        );
        expect(mismatchRes.status).toBe(400);
        expect(((await mismatchRes.json()) as { error: string }).error).toBe(
          'INVALID_REQUEST_PATH'
        );

        const traversalRes = await fetch(
          `${srv.baseUrl}/api/health?${VERCEL_INTERNAL_PATH_PARAM}=admin/../health`
        );
        expect(traversalRes.status).toBe(400);
        expect(((await traversalRes.json()) as { error: string }).error).toBe(
          'INVALID_REQUEST_PATH'
        );
      } finally {
        await new Promise<void>((resolve) => srv.server.close(() => resolve()));
      }
    });
  });
});
