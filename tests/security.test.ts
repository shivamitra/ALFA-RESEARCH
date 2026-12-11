import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AddressInfo } from 'net';
import type http from 'http';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { createApp } from '../server';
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
  }),
  'token-editor': makeDecodedToken({
    uid: 'uid-editor-1',
    email: 'editor@example.com',
    email_verified: true,
    role: 'RESEARCH_EDITOR',
  }),
  'token-admin': makeDecodedToken({
    uid: 'uid-admin-1',
    email: 'admin@example.com',
    email_verified: true,
    role: 'ADMIN',
  }),
  'token-superadmin': makeDecodedToken({
    uid: 'uid-super-1',
    email: BOOTSTRAPPED_SUPER_ADMIN_EMAIL.toUpperCase(),
    email_verified: true,
    role: 'SUPER_ADMIN',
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

    it('accepts active member token and ignores spoofed client role headers', async () => {
      const res = await fetch(`${baseUrl}/api/auth/me`, {
        headers: {
          Authorization: 'Bearer token-member',
          'x-user-role': 'SUPER_ADMIN',
          'x-role': 'ADMIN',
        },
      });
      expect(res.status).toBe(200);
      const body = (await res.json()) as { uid: string; role: string; status: string };
      expect(body.uid).toBe('uid-member-1');
      expect(body.role).toBe('MEMBER');
      expect(body.status).toBe('ACTIVE');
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
});
