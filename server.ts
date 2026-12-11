import 'dotenv/config';
import express, { type Express } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import crypto from 'crypto';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';
import {
  AdminIamUnavailableError,
  BOOTSTRAP_RECOVERY_ENDPOINT,
  BOOTSTRAP_TARGET_DATABASE_ID,
  BOOTSTRAP_TARGET_PROJECT_ID,
  BootstrapError,
  bootstrapFirstSuperAdminAsAdmin,
  fetchAuthoritativeComplianceConfig,
  getServerFirebaseStatus,
  isAdminIamEnabled,
  isFirebaseAuthIamError,
  logBootstrapSecurityEvent,
  persistComplianceSettingsAsAdmin,
  recordTrustedPaymentAsAdmin,
  recordTrustedSubscriptionAsAdmin,
  recoverBootstrapSuperAdminClaimsAsAdmin,
  REQUIRED_ADMIN_IAM_ROLES,
  resolveServerProjectConfig,
  syncUserRoleAndStatusAsAdmin,
  verifyFirebaseIdToken,
  writeEnquiryAsAdmin,
  type AdminEnquiryInput,
  type FirstSuperAdminBootstrapResult,
  type RecoverBootstrapClaimsResult,
  type ResolvedServerFirebaseConfig,
  type SyncUserAccessParams,
  type SyncUserAccessResult,
  type TrustedPaymentInput,
  type TrustedSubscriptionInput,
} from './src/lib/firebaseAdmin';
import type { DecodedIdToken } from 'firebase-admin/auth';
import {
  createAuthMiddleware,
  type AuthenticatedRequest,
  type TokenVerifier,
  type UserAccessResolver,
} from './src/middleware/authMiddleware';
import {
  createRegulatoryGateMiddleware,
  requirePermission,
  requireRole,
} from './src/middleware/roleMiddleware';
import {
  createDefaultComplianceConfig,
  serializeComplianceStatus,
  validateComplianceUpdate,
  type ServerComplianceConfig,
} from './src/services/complianceService';
import {
  canChangeUserRole,
  isValidRole,
  ROLE_PERMISSIONS_MATRIX,
} from './src/config/rbac';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

function sanitizeText(value: string): string {
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
}

const enquirySchema = z.object({
  fullName: z
    .string()
    .transform(sanitizeText)
    .pipe(
      z
        .string()
        .min(2, 'Please enter your full name (at least 2 characters).')
        .max(120, 'Name must be 120 characters or fewer.')
    ),
  email: z
    .string()
    .transform((v) => sanitizeText(v).toLowerCase())
    .pipe(z.string().email('Please provide a valid email address.').max(160)),
  phone: z
    .string()
    .transform(sanitizeText)
    .refine(
      (val) => /^[+]?[0-9\s\-()]{8,20}$/.test(val),
      'Please enter a valid mobile number (8–20 digits).'
    ),
  category: z
    .enum([
      'general_enquiry',
      'methodology_question',
      'educational_content',
      'membership_information',
      'compliance_or_legal',
      'institutional_media',
    ])
    .optional()
    .default('general_enquiry'),
  subject: z
    .string()
    .transform(sanitizeText)
    .pipe(
      z
        .string()
        .min(4, 'Subject must be at least 4 characters.')
        .max(150, 'Subject must be 150 characters or fewer.')
    ),
  message: z
    .string()
    .transform(sanitizeText)
    .pipe(
      z
        .string()
        .min(20, 'Please provide at least 20 characters in your message.')
        .max(2500, 'Message must be 2,500 characters or fewer.')
    ),
  consentAccepted: z.literal(true, {
    message: 'Please acknowledge the draft Privacy Policy and disclaimer before submitting.',
  }),
  companyWebsite: z.string().max(200).optional().default(''),
  elapsedMs: z.number().int().min(0).max(86_400_000).optional().default(0),
});

const roleEvaluationSchema = z.object({
  targetUid: z.string().min(1).max(128),
  targetEmail: z.string().email().max(160).optional(),
  currentTargetRole: z.string(),
  nextRole: z.string(),
  hasOtherSuperAdmin: z.boolean().optional(),
});

const userAccessUpdateSchema = z
  .object({
    targetUid: z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/),
    nextRole: z
      .enum(['SUPER_ADMIN', 'ADMIN', 'RESEARCH_EDITOR', 'SUPPORT_STAFF', 'MEMBER'])
      .optional(),
    nextStatus: z.enum(['ACTIVE', 'PENDING_VERIFICATION', 'SUSPENDED', 'CLOSED']).optional(),
  })
  .refine((v) => v.nextRole !== undefined || v.nextStatus !== undefined, {
    message: 'At least one of nextRole or nextStatus must be provided.',
  });

const verificationChecklistSchema = z
  .object({
    registrationEligibilityVerified: z.boolean(),
    entityDisclosuresRecorded: z.boolean(),
    qualificationsVerified: z.boolean(),
    complianceOfficerRecorded: z.boolean(),
    clientDocumentationApproved: z.boolean(),
    riskDisclosuresApproved: z.boolean(),
    feeStructureApproved: z.boolean(),
    auditProceduresEstablished: z.boolean(),
    legalSignOffCompleted: z.boolean(),
  })
  .strict();

const complianceUpdateSchema = z
  .object({
    regulatoryStatus: z.enum(['DEVELOPMENT_EDUCATIONAL', 'AUTHORIZED_RESEARCH']),
    registrationVerified: z.boolean(),
    requiredDisclosuresApproved: z.boolean(),
    legalReviewCompleted: z.boolean(),
    paidResearchDistributionEnabled: z.boolean(),
    paidSubscriptionCollectionEnabled: z.boolean(),
    verificationChecklist: verificationChecklistSchema.optional(),
  })
  .strict();

const researchDraftSchema = z.object({
  symbol: z.string().transform(sanitizeText).pipe(z.string().min(1).max(32)),
  segment: z.enum(['EQUITY_CASH', 'FUTURES_OPTIONS', 'MARKET_INTELLIGENCE']),
  direction: z.enum(['LONG', 'SHORT', 'NEUTRAL']),
  rationale: z.string().transform(sanitizeText).pipe(z.string().min(20).max(2000)),
  isDemoContent: z.boolean().default(true),
});

const trustedSubscriptionSchema = z.object({
  uid: z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/),
  planId: z.enum(['educational-access', 'equity-cash', 'futures-options', 'combined-research']),
  billingPeriod: z.enum(['monthly', 'quarterly', 'annual']),
  status: z.enum(['INACTIVE', 'PENDING_REGULATORY_ACTIVATION', 'ACTIVE', 'CANCELLED', 'EXPIRED']),
});

const trustedPaymentSchema = z.object({
  uid: z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/),
  subscriptionId: z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/),
  amountInr: z.number().min(0).max(10_000_000),
  provider: z.enum(['razorpay_test', 'razorpay_live']),
  providerOrderId: z.string().min(1).max(128),
  status: z.enum(['CREATED', 'AUTHORIZED', 'CAPTURED', 'FAILED', 'REFUNDED']),
});

const emptyBootstrapBodySchema = z.object({}).strict();

export interface BootstrapRateLimitOptions {
  windowMs?: number;
  maxPerIp?: number;
  maxGlobal?: number;
  maxTrackedIps?: number;
  /** Optional custom evaluator for testing fail-closed limiter errors. */
  checkAllowed?: (ipKey: string) => { allowed: boolean; scope?: 'ip' | 'global' };
}

export interface CreateAppOptions {
  tokenVerifier?: TokenVerifier;
  userAccessResolver?: UserAccessResolver;
  complianceConfig?: ServerComplianceConfig | null;
  complianceLoader?: () => Promise<ServerComplianceConfig | null>;
  rateLimitMaxRequests?: number;
  rateLimitWindowMs?: number;
  bootstrapRateLimit?: BootstrapRateLimitOptions;
  isAdminIamEnabledFn?: () => boolean;
  resolveServerConfigFn?: () => ResolvedServerFirebaseConfig;
  enquiryWriter?: (input: AdminEnquiryInput) => Promise<{ persisted: true; documentId: string }>;
  roleSyncHandler?: (params: SyncUserAccessParams) => Promise<SyncUserAccessResult>;
  bootstrapSuperAdminHandler?: (decoded: DecodedIdToken) => Promise<FirstSuperAdminBootstrapResult>;
  bootstrapRecoverClaimsHandler?: (decoded: DecodedIdToken) => Promise<RecoverBootstrapClaimsResult>;
  compliancePersister?: (params: {
    actorUid: string;
    actorRole: 'SUPER_ADMIN';
    nextConfig: ServerComplianceConfig;
  }) => Promise<{ auditLogId: string }>;
  subscriptionWriter?: (
    input: TrustedSubscriptionInput
  ) => Promise<{ subscriptionId: string; auditLogId: string }>;
  paymentWriter?: (input: TrustedPaymentInput) => Promise<{ paymentId: string }>;
}

export function validateServerEnv(): {
  environment: string;
  firebaseConfigured: boolean;
  warnings: string[];
} {
  const environment = process.env.NODE_ENV || 'development';
  const fbStatus = getServerFirebaseStatus();
  const warnings: string[] = [];

  if (!fbStatus.configured) {
    warnings.push(
      'Firebase project configuration is missing. Protected auth endpoints will return 401/503 until configured.'
    );
  }

  if (fbStatus.clientServerProjectMismatch) {
    warnings.push(
      'FIREBASE_PROJECT_ID and VITE_FIREBASE_PROJECT_ID are set to different projects. Align both variables so client authentication and server token verification target the same Firebase project atomically.'
    );
  }

  return {
    environment,
    firebaseConfigured: fbStatus.configured,
    warnings,
  };
}

export function createApp(options: CreateAppOptions = {}): Express {
  const app = express();

  // Server-enforced Regulatory Activation Gate state.
  // CRITICAL SERVER-SIDE RULE:
  // - paidResearchDistributionEnabled, paidSubscriptionCollectionEnabled, and all 9 checklist items
  //   MUST remain FALSE by default.
  // - When Admin IAM is enabled (or an explicit complianceLoader is supplied), authoritative
  //   compliance state is loaded from `/complianceSettings/global` rather than trusting stale
  //   per-instance process memory.
  // - Any load error or missing document FAILS CLOSED (never activating regulated/paid flags).
  let localFallbackComplianceState: ServerComplianceConfig | null =
    options.complianceConfig === undefined
      ? createDefaultComplianceConfig()
      : options.complianceConfig;

  const loadAuthoritativeComplianceState = async (): Promise<ServerComplianceConfig | null> => {
    if (options.complianceLoader) {
      try {
        return await options.complianceLoader();
      } catch {
        return null;
      }
    }
    if (options.complianceConfig === undefined && isAdminIamEnabled()) {
      return fetchAuthoritativeComplianceConfig();
    }
    return localFallbackComplianceState;
  };

  const getComplianceState = () => loadAuthoritativeComplianceState();

  const enquiryWriter = options.enquiryWriter ?? writeEnquiryAsAdmin;
  const roleSyncHandler = options.roleSyncHandler ?? syncUserRoleAndStatusAsAdmin;
  const bootstrapSuperAdminHandler =
    options.bootstrapSuperAdminHandler ?? bootstrapFirstSuperAdminAsAdmin;
  const bootstrapRecoverClaimsHandler =
    options.bootstrapRecoverClaimsHandler ?? recoverBootstrapSuperAdminClaimsAsAdmin;
  const checkAdminIamEnabled = options.isAdminIamEnabledFn ?? isAdminIamEnabled;
  const resolveBootstrapServerConfig = options.resolveServerConfigFn ?? resolveServerProjectConfig;
  const tokenVerifier = options.tokenVerifier ?? verifyFirebaseIdToken;
  const compliancePersister = options.compliancePersister ?? persistComplianceSettingsAsAdmin;
  const subscriptionWriter = options.subscriptionWriter ?? recordTrustedSubscriptionAsAdmin;
  const paymentWriter = options.paymentWriter ?? recordTrustedPaymentAsAdmin;

  // Per-instance sliding-window rate limiter for public enquiry endpoint
  const enquiryRateLimitMap = new Map<string, { timestamps: number[] }>();
  const rateLimitWindowMs = options.rateLimitWindowMs ?? 15 * 60 * 1000;
  const rateLimitMaxRequests = options.rateLimitMaxRequests ?? 5;

  function isRateLimited(ipKey: string): boolean {
    const now = Date.now();
    const entry = enquiryRateLimitMap.get(ipKey) ?? { timestamps: [] };
    entry.timestamps = entry.timestamps.filter((ts) => now - ts < rateLimitWindowMs);

    if (entry.timestamps.length >= rateLimitMaxRequests) {
      enquiryRateLimitMap.set(ipKey, entry);
      return true;
    }

    entry.timestamps.push(now);
    enquiryRateLimitMap.set(ipKey, entry);
    return false;
  }

  // Strict per-IP + global sliding-window rate limiter for one-time bootstrap & claims recovery.
  // Runs BEFORE expensive token verification and FAILS CLOSED if limiter state or config is invalid.
  const bootstrapWindowMs = options.bootstrapRateLimit?.windowMs ?? 15 * 60 * 1000;
  const bootstrapMaxPerIp = options.bootstrapRateLimit?.maxPerIp ?? 5;
  const bootstrapMaxGlobal = options.bootstrapRateLimit?.maxGlobal ?? 15;
  const bootstrapMaxTrackedIps = options.bootstrapRateLimit?.maxTrackedIps ?? 500;
  const bootstrapIpBuckets = new Map<string, number[]>();
  let bootstrapGlobalTimestamps: number[] = [];

  function enforceBootstrapRateLimit(
    ipKey: string
  ): { ok: true } | { ok: false; status: 429 | 503; error: string; scope?: string } {
    try {
      if (options.bootstrapRateLimit?.checkAllowed) {
        const verdict = options.bootstrapRateLimit.checkAllowed(ipKey);
        if (!verdict || typeof verdict.allowed !== 'boolean') {
          return { ok: false, status: 503, error: 'RATE_LIMITER_UNAVAILABLE' };
        }
        return verdict.allowed
          ? { ok: true }
          : { ok: false, status: 429, error: 'RATE_LIMITED', scope: verdict.scope ?? 'ip' };
      }

      if (
        !Number.isFinite(bootstrapWindowMs) ||
        bootstrapWindowMs <= 0 ||
        !Number.isFinite(bootstrapMaxPerIp) ||
        bootstrapMaxPerIp <= 0 ||
        !Number.isFinite(bootstrapMaxGlobal) ||
        bootstrapMaxGlobal <= 0
      ) {
        return { ok: false, status: 503, error: 'RATE_LIMITER_UNAVAILABLE' };
      }

      const now = Date.now();
      bootstrapGlobalTimestamps = bootstrapGlobalTimestamps.filter(
        (ts) => now - ts < bootstrapWindowMs
      );
      if (bootstrapGlobalTimestamps.length >= bootstrapMaxGlobal) {
        return { ok: false, status: 429, error: 'RATE_LIMITED', scope: 'global' };
      }

      const normalizedIp = ipKey.trim() || 'unknown';
      if (!bootstrapIpBuckets.has(normalizedIp) && bootstrapIpBuckets.size >= bootstrapMaxTrackedIps) {
        // Evict stale IP buckets first; fail closed if map remains full
        for (const [key, stamps] of bootstrapIpBuckets.entries()) {
          const fresh = stamps.filter((ts) => now - ts < bootstrapWindowMs);
          if (fresh.length === 0) {
            bootstrapIpBuckets.delete(key);
          } else {
            bootstrapIpBuckets.set(key, fresh);
          }
        }
        if (bootstrapIpBuckets.size >= bootstrapMaxTrackedIps) {
          return { ok: false, status: 429, error: 'RATE_LIMITED', scope: 'global' };
        }
      }

      const existing = (bootstrapIpBuckets.get(normalizedIp) ?? []).filter(
        (ts) => now - ts < bootstrapWindowMs
      );
      if (existing.length >= bootstrapMaxPerIp) {
        bootstrapIpBuckets.set(normalizedIp, existing);
        return { ok: false, status: 429, error: 'RATE_LIMITED', scope: 'ip' };
      }

      existing.push(now);
      bootstrapIpBuckets.set(normalizedIp, existing);
      bootstrapGlobalTimestamps.push(now);
      return { ok: true };
    } catch {
      // Fail closed if limiter cannot enforce its limits
      return { ok: false, status: 503, error: 'RATE_LIMITER_UNAVAILABLE' };
    }
  }

  const authenticate = createAuthMiddleware(options.tokenVerifier, options.userAccessResolver);
  const requireRegulatedResearchGate = createRegulatoryGateMiddleware(
    getComplianceState,
    'research'
  );
  const requirePaidSubscriptionGate = createRegulatoryGateMiddleware(
    getComplianceState,
    'payment'
  );

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '64kb' }));

  // Structured JSON response for malformed JSON request bodies (never leak HTML/stack traces)
  app.use(
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      const syntaxErr = err instanceof SyntaxError ? (err as SyntaxError & { status?: unknown }) : null;
      if (syntaxErr && syntaxErr.status === 400) {
        res.status(400).json({
          ok: false,
          error: 'MALFORMED_JSON',
          message: 'Request body must be valid JSON.',
        });
        return;
      }
      next(err);
    }
  );

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  app.get('/api/health', async (_req, res) => {
    const fb = getServerFirebaseStatus();
    const state = await loadAuthoritativeComplianceState();
    res.json({
      ok: true,
      regulatoryStatus: state?.regulatoryStatus ?? 'DEVELOPMENT_EDUCATIONAL',
      firebase: {
        configured: fb.configured,
        projectId: fb.projectId,
        firestoreDatabaseId: fb.firestoreDatabaseId,
        tokenVerificationAvailable: fb.tokenVerificationAvailable,
        adminIamMode: fb.adminIamMode,
        ...(fb.requiredIamRoles ? { requiredIamRoles: fb.requiredIamRoles } : {}),
      },
    });
  });

  // Authoritative Compliance Configuration & Regulatory Activation Gate status
  app.get('/api/compliance/status', async (_req, res) => {
    const state = await loadAuthoritativeComplianceState();
    res.json(serializeComplianceStatus(state ?? createDefaultComplianceConfig()));
  });

  // Verified caller identity, active status & server-resolved RBAC permissions
  app.get('/api/auth/me', authenticate, (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    res.json({
      uid: user.uid,
      email: user.email,
      emailVerified: user.emailVerified,
      role: user.role,
      status: user.status,
      roleSource: user.roleSource,
      permissions: ROLE_PERMISSIONS_MATRIX[user.role],
    });
  });

  // Protected Admin overview route (Active ADMIN and SUPER_ADMIN only)
  app.get(
    '/api/admin/overview',
    authenticate,
    requireRole('SUPER_ADMIN', 'ADMIN'),
    async (req: AuthenticatedRequest, res) => {
      const state = await loadAuthoritativeComplianceState();
      res.json({
        ok: true,
        actorRole: req.authUser!.role,
        compliance: serializeComplianceStatus(state ?? createDefaultComplianceConfig()),
        firebase: getServerFirebaseStatus(),
      });
    }
  );

  // Shared strict pre-verification & token authentication gate for one-time Super Admin
  // bootstrap and idempotent claims recovery routes.
  async function authenticateBootstrapRoute(
    req: express.Request,
    res: express.Response,
    routeName: 'bootstrap' | 'recover_claims'
  ): Promise<DecodedIdToken | null> {
    // 1. Strict rate limiting BEFORE any expensive token verification or Firebase calls
    const limitResult = enforceBootstrapRateLimit(req.ip || 'unknown');
    if (!limitResult.ok) {
      logBootstrapSecurityEvent('warn', `${routeName}_rate_limited`, {
        status: limitResult.status,
        errorCode: limitResult.error,
        scope: limitResult.scope ?? 'unknown',
      });
      res.status(limitResult.status).json({
        ok: false,
        committed: false,
        error: limitResult.error,
        message:
          limitResult.status === 429
            ? 'Too many administrative bootstrap requests. Please wait before trying again.'
            : 'Bootstrap rate limiter is unavailable. Request failed closed.',
      });
      return null;
    }

    // 2. Reject any non-empty request body (JSON or non-JSON) — never accept role/uid/email from body
    const contentLengthHeader = Number(req.headers['content-length'] ?? 0);
    const contentType = String(req.headers['content-type'] ?? '').toLowerCase();
    if (
      Number.isFinite(contentLengthHeader) &&
      contentLengthHeader > 0 &&
      !contentType.includes('application/json')
    ) {
      logBootstrapSecurityEvent('warn', `${routeName}_invalid_content_type`, {
        status: 400,
        errorCode: 'VALIDATION_ERROR',
      });
      res.status(400).json({
        ok: false,
        committed: false,
        error: 'VALIDATION_ERROR',
        message:
          'Bootstrap endpoint does not accept request body parameters. Send an empty body or {}.',
      });
      return null;
    }

    const bodyValue = req.body === undefined ? {} : req.body;
    const parsedBody = emptyBootstrapBodySchema.safeParse(bodyValue);
    if (!parsedBody.success) {
      logBootstrapSecurityEvent('warn', `${routeName}_rejected_body`, {
        status: 400,
        errorCode: 'VALIDATION_ERROR',
      });
      res.status(400).json({
        ok: false,
        committed: false,
        error: 'VALIDATION_ERROR',
        message:
          'Bootstrap endpoint does not accept request body parameters. Identity is derived exclusively from the verified Firebase ID token.',
      });
      return null;
    }

    // 3. Require Bearer token presence
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      logBootstrapSecurityEvent('warn', `${routeName}_unauthenticated`, {
        status: 401,
        errorCode: 'UNAUTHENTICATED',
      });
      res.status(401).json({
        ok: false,
        committed: false,
        error: 'UNAUTHENTICATED',
        message: 'Authentication required. Provide a valid Firebase ID token via Bearer header.',
      });
      return null;
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      res.status(401).json({
        ok: false,
        committed: false,
        error: 'UNAUTHENTICATED',
        message: 'Authentication token is empty.',
      });
      return null;
    }

    // 4. Verify Admin IAM and target project/database BEFORE invoking Firebase Auth tokenVerifier
    if (!checkAdminIamEnabled()) {
      logBootstrapSecurityEvent('warn', `${routeName}_iam_disabled`, {
        status: 503,
        errorCode: 'ADMIN_IAM_UNAVAILABLE',
      });
      res.status(503).json({
        ok: false,
        committed: false,
        error: 'ADMIN_IAM_UNAVAILABLE',
        requiredIamRoles: [...REQUIRED_ADMIN_IAM_ROLES],
        message: `Trusted server operation "${routeName}" requires Firebase Admin IAM permissions (${REQUIRED_ADMIN_IAM_ROLES.join(
          ', '
        )}) and FIREBASE_ADMIN_IAM_ENABLED=true on project "${BOOTSTRAP_TARGET_PROJECT_ID}".`,
      });
      return null;
    }

    const serverConfig = resolveBootstrapServerConfig();
    if (
      serverConfig.clientServerProjectMismatch ||
      serverConfig.projectId !== BOOTSTRAP_TARGET_PROJECT_ID ||
      serverConfig.firestoreDatabaseId !== BOOTSTRAP_TARGET_DATABASE_ID
    ) {
      logBootstrapSecurityEvent('warn', `${routeName}_project_mismatch`, {
        status: 403,
        errorCode: 'BOOTSTRAP_PROJECT_MISMATCH',
        mismatch: serverConfig.clientServerProjectMismatch,
      });
      res.status(403).json({
        ok: false,
        committed: false,
        error: 'BOOTSTRAP_PROJECT_MISMATCH',
        message: `First Super Admin bootstrap is restricted exclusively to project "${BOOTSTRAP_TARGET_PROJECT_ID}" and database "${BOOTSTRAP_TARGET_DATABASE_ID}" with aligned client and server project configuration.`,
      });
      return null;
    }

    // 5. Verify Firebase ID token, distinguishing Auth IAM permission errors from invalid credentials
    try {
      const decoded = await tokenVerifier(token);
      if (!decoded || !decoded.uid) {
        res.status(401).json({
          ok: false,
          committed: false,
          error: 'INVALID_CREDENTIALS',
          message: 'Invalid Firebase ID token.',
        });
        return null;
      }
      return decoded;
    } catch (err) {
      if (err instanceof AdminIamUnavailableError || isFirebaseAuthIamError(err)) {
        logBootstrapSecurityEvent('warn', `${routeName}_auth_iam_error`, {
          status: 503,
          errorCode: 'ADMIN_IAM_UNAVAILABLE',
        });
        res.status(503).json({
          ok: false,
          committed: false,
          error: 'ADMIN_IAM_UNAVAILABLE',
          requiredIamRoles: [...REQUIRED_ADMIN_IAM_ROLES],
          message:
            'Firebase Auth Admin IAM permissions are missing or unavailable on project alfa-research. Confirm roles/firebaseauth.admin is granted to the runtime service account.',
        });
        return null;
      }
      const code = err instanceof Error ? err.message : 'TOKEN_VERIFICATION_FAILED';
      logBootstrapSecurityEvent('warn', `${routeName}_invalid_token`, {
        status: 401,
        errorCode:
          code === 'FIREBASE_NOT_CONFIGURED' ? 'AUTH_SERVICE_UNAVAILABLE' : 'INVALID_CREDENTIALS',
      });
      res.status(401).json({
        ok: false,
        committed: false,
        error:
          code === 'FIREBASE_NOT_CONFIGURED' ? 'AUTH_SERVICE_UNAVAILABLE' : 'INVALID_CREDENTIALS',
        message: 'Invalid or expired authentication credentials.',
      });
      return null;
    }
  }

  // Dedicated one-time First Super Admin Bootstrap endpoint (alfa-research / (default) only).
  // Separates pre-commit failures from post-commit Auth custom-claims synchronization failures.
  app.post('/api/admin/bootstrap-super-admin', async (req, res) => {
    const decoded = await authenticateBootstrapRoute(req, res, 'bootstrap');
    if (!decoded) {
      return;
    }

    try {
      const result = await bootstrapSuperAdminHandler(decoded);
      if (result.state === 'BOOTSTRAP_COMMITTED_CLAIMS_PENDING') {
        res.status(202).json({
          ok: false,
          ...result,
          message:
            'Firestore Super Admin profile, permanent retirement marker, and audit log were committed atomically, but Firebase Auth custom-claims synchronization failed. Do not delete or roll back Firestore records; run the idempotent recovery endpoint after verifying Auth Admin IAM.',
        });
        return;
      }

      res.status(201).json({
        ok: true,
        ...result,
      });
    } catch (err) {
      if (err instanceof AdminIamUnavailableError || isFirebaseAuthIamError(err)) {
        logBootstrapSecurityEvent('warn', 'bootstrap_iam_unavailable', {
          status: 503,
          uid: decoded.uid,
          errorCode: 'ADMIN_IAM_UNAVAILABLE',
        });
        res.status(503).json({
          ok: false,
          committed: false,
          error: 'ADMIN_IAM_UNAVAILABLE',
          requiredIamRoles: [...REQUIRED_ADMIN_IAM_ROLES],
          message:
            err instanceof AdminIamUnavailableError
              ? err.message
              : 'Firebase Admin IAM permissions are missing on project alfa-research.',
        });
        return;
      }
      if (err instanceof BootstrapError) {
        logBootstrapSecurityEvent('warn', 'bootstrap_rejected', {
          status: err.httpStatus,
          uid: decoded.uid,
          errorCode: err.code,
        });
        res.status(err.httpStatus).json({
          ok: false,
          committed: false,
          error: err.code,
          message: err.message,
        });
        return;
      }
      logBootstrapSecurityEvent('warn', 'bootstrap_precommit_failed', {
        status: 500,
        uid: decoded.uid,
        errorCode: 'BOOTSTRAP_FAILED',
      });
      res.status(500).json({
        ok: false,
        committed: false,
        error: 'BOOTSTRAP_FAILED',
        message: 'Pre-commit bootstrap failure. Failed closed with zero Firestore changes applied.',
      });
    }
  });

  // Idempotent post-commit custom-claims recovery endpoint for the bootstrapped Super Admin.
  // Never creates profiles, never creates another Super Admin, and never permits self-promotion.
  app.post(BOOTSTRAP_RECOVERY_ENDPOINT, async (req, res) => {
    const decoded = await authenticateBootstrapRoute(req, res, 'recover_claims');
    if (!decoded) {
      return;
    }

    try {
      const result = await bootstrapRecoverClaimsHandler(decoded);
      res.status(200).json({
        ok: true,
        ...result,
      });
    } catch (err) {
      if (err instanceof AdminIamUnavailableError || isFirebaseAuthIamError(err)) {
        logBootstrapSecurityEvent('warn', 'recover_claims_iam_unavailable', {
          status: 503,
          uid: decoded.uid,
          errorCode: 'ADMIN_IAM_UNAVAILABLE',
        });
        res.status(503).json({
          ok: false,
          committed: true,
          claimsSynced: false,
          recoveryRequired: true,
          error: 'ADMIN_IAM_UNAVAILABLE',
          requiredIamRoles: [...REQUIRED_ADMIN_IAM_ROLES],
          message:
            'Firebase Auth Admin IAM permissions (roles/firebaseauth.admin) are required to synchronize custom claims. Committed Firestore records remain intact; retry once IAM is granted.',
        });
        return;
      }
      if (err instanceof BootstrapError) {
        logBootstrapSecurityEvent('warn', 'recover_claims_rejected', {
          status: err.httpStatus,
          uid: decoded.uid,
          errorCode: err.code,
        });
        res.status(err.httpStatus).json({
          ok: false,
          error: err.code,
          message: err.message,
        });
        return;
      }
      logBootstrapSecurityEvent('warn', 'recover_claims_failed', {
        status: 500,
        uid: decoded.uid,
        errorCode: 'BOOTSTRAP_CLAIMS_RECOVERY_FAILED',
      });
      res.status(500).json({
        ok: false,
        claimsSynced: false,
        recoveryRequired: true,
        error: 'BOOTSTRAP_CLAIMS_RECOVERY_FAILED',
        message:
          'Unable to synchronize custom claims during recovery. Firestore records remain intact; safe to retry.',
      });
    }
  });

  // Server-side RBAC role transition validation (blocks Admin -> Super Admin escalation)
  app.post(
    '/api/admin/roles/evaluate',
    authenticate,
    requireRole('SUPER_ADMIN', 'ADMIN'),
    (req: AuthenticatedRequest, res) => {
      const parsed = roleEvaluationSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'VALIDATION_ERROR',
          message: 'Invalid role transition payload.',
        });
        return;
      }

      const { currentTargetRole, nextRole, targetEmail, hasOtherSuperAdmin } = parsed.data;
      if (!isValidRole(currentTargetRole) || !isValidRole(nextRole)) {
        res.status(400).json({
          error: 'INVALID_ROLE',
          message: 'Supplied role is not a valid ALFA RESEARCH role.',
        });
        return;
      }

      const decision = canChangeUserRole(req.authUser!.role, currentTargetRole, nextRole, {
        targetEmail,
        hasOtherSuperAdmin,
      });
      if (!decision.allowed) {
        res.status(403).json({
          error: 'FORBIDDEN_ROLE_ESCALATION',
          message:
            decision.reason ??
            'Only a verified Super Admin may assign or modify roles or administrative boundaries.',
        });
        return;
      }

      res.json({
        ok: true,
        allowed: true,
        actorRole: req.authUser!.role,
        currentTargetRole,
        nextRole,
      });
    }
  );

  // Single authoritative server-side workflow reconciling Firestore /users/{uid}, Auth custom
  // claims, refresh-token revocation on suspension/closure, and immutable audit logging.
  app.post(
    '/api/admin/users/access',
    authenticate,
    requireRole('SUPER_ADMIN', 'ADMIN'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = userAccessUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'VALIDATION_ERROR',
          message: 'Invalid user access update payload.',
        });
        return;
      }

      const actor = req.authUser!;
      if (parsed.data.targetUid === actor.uid && parsed.data.nextRole !== undefined) {
        res.status(403).json({
          error: 'FORBIDDEN_SELF_ROLE_CHANGE',
          message: 'Users cannot modify their own role.',
        });
        return;
      }

      try {
        const result = await roleSyncHandler({
          actorUid: actor.uid,
          actorRole: actor.role,
          targetUid: parsed.data.targetUid,
          nextRole: parsed.data.nextRole,
          nextStatus: parsed.data.nextStatus,
        });
        res.json({ ok: true, ...result });
      } catch (err) {
        if (err instanceof AdminIamUnavailableError) {
          res.status(503).json({
            error: err.code,
            requiredIamRoles: [...err.requiredRoles],
            message: err.message,
          });
          return;
        }
        const msg = err instanceof Error ? err.message : 'ROLE_SYNC_FAILED';
        if (msg.startsWith('FORBIDDEN_')) {
          res.status(403).json({
            error: msg.split(':')[0],
            message: msg.split(':').slice(1).join(':') || 'Role or status transition denied.',
          });
          return;
        }
        if (msg === 'TARGET_USER_NOT_FOUND') {
          res.status(404).json({ error: msg, message: 'Target user profile not found.' });
          return;
        }
        res.status(500).json({ error: 'ROLE_SYNC_FAILED', message: 'Unable to synchronize user access.' });
      }
    }
  );

  // Research draft submission (Active RESEARCH_EDITOR, ADMIN, SUPER_ADMIN)
  app.post(
    '/api/research/drafts',
    authenticate,
    requirePermission('research:create_draft'),
    (req: AuthenticatedRequest, res) => {
      const parsed = researchDraftSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'VALIDATION_ERROR',
          message: 'Research draft payload failed validation.',
        });
        return;
      }

      res.status(201).json({
        ok: true,
        status: 'DRAFT',
        isDemoContent: true,
        authorUid: req.authUser!.uid,
        authorRole: req.authUser!.role,
        draft: parsed.data,
      });
    }
  );

  // Regulated research publication — strictly requires Admin/Super Admin AND unlocked Regulatory Gate
  app.post(
    '/api/research/publish',
    authenticate,
    requirePermission('research:approve_publish'),
    requireRegulatedResearchGate,
    (req: AuthenticatedRequest, res) => {
      res.status(200).json({
        ok: true,
        publishedBy: req.authUser!.uid,
      });
    }
  );

  // Compliance settings update — strictly SUPER_ADMIN only; persists to Firestore + Audit Log via Admin SDK
  app.post(
    '/api/compliance/settings',
    authenticate,
    requireRole('SUPER_ADMIN'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = complianceUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'VALIDATION_ERROR',
          message: 'Invalid compliance configuration payload.',
        });
        return;
      }

      const base = (await loadAuthoritativeComplianceState()) ?? createDefaultComplianceConfig();
      const candidate: ServerComplianceConfig = {
        ...base,
        ...parsed.data,
        verificationChecklist: parsed.data.verificationChecklist ?? base.verificationChecklist,
        lastUpdatedAt: new Date().toISOString(),
      };

      const validation = validateComplianceUpdate(candidate);
      if (!validation.valid) {
        res.status(403).json({
          error: 'COMPLIANCE_INVARIANT_VIOLATION',
          message: validation.reason,
        });
        return;
      }

      try {
        const { auditLogId } = await compliancePersister({
          actorUid: req.authUser!.uid,
          actorRole: 'SUPER_ADMIN',
          nextConfig: candidate,
        });

        localFallbackComplianceState = candidate;
        res.json({
          ok: true,
          updatedBy: req.authUser!.uid,
          auditLogId,
          compliance: {
            ...serializeComplianceStatus(candidate),
            verificationChecklist: candidate.verificationChecklist,
          },
        });
      } catch (err) {
        if (err instanceof AdminIamUnavailableError) {
          res.status(503).json({
            error: err.code,
            requiredIamRoles: [...err.requiredRoles],
            message: err.message,
          });
          return;
        }
        const msg = err instanceof Error ? err.message : '';
        if (msg.startsWith('COMPLIANCE_INVARIANT_VIOLATION:')) {
          res.status(403).json({
            error: 'COMPLIANCE_INVARIANT_VIOLATION',
            message: msg.split(':').slice(1).join(':'),
          });
          return;
        }
        res.status(500).json({
          error: 'COMPLIANCE_PERSIST_FAILED',
          message: 'Unable to persist compliance settings.',
        });
      }
    }
  );

  // Prepared server-only billing routes (client Firestore writes to subscriptions/payments are DENIED).
  // Strictly locked behind Regulatory Activation Gate until authorized and Razorpay webhooks are enabled.
  app.post(
    '/api/billing/subscriptions',
    authenticate,
    requireRole('SUPER_ADMIN', 'ADMIN'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = trustedSubscriptionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'VALIDATION_ERROR', message: 'Invalid subscription payload.' });
        return;
      }

      try {
        const authoritativeCompliance = await loadAuthoritativeComplianceState();
        const result = await subscriptionWriter({
          actorUid: req.authUser!.uid,
          actorRole: req.authUser!.role,
          ...parsed.data,
          complianceConfig: authoritativeCompliance,
        });
        res.status(201).json({ ok: true, ...result });
      } catch (err) {
        if (err instanceof AdminIamUnavailableError) {
          res.status(503).json({
            error: err.code,
            requiredIamRoles: [...err.requiredRoles],
            message: err.message,
          });
          return;
        }
        const msg = err instanceof Error ? err.message : 'SUBSCRIPTION_WRITE_FAILED';
        if (msg === 'REGULATORY_GATE_LOCKED') {
          res.status(403).json({
            error: 'REGULATORY_GATE_LOCKED',
            message:
              'Paid subscription entitlements cannot be created while the Regulatory Activation Gate is disabled.',
          });
          return;
        }
        res.status(400).json({ error: msg, message: 'Unable to record subscription entitlement.' });
      }
    }
  );

  app.post(
    '/api/billing/payments',
    authenticate,
    requireRole('SUPER_ADMIN', 'ADMIN'),
    requirePaidSubscriptionGate,
    async (req: AuthenticatedRequest, res) => {
      const parsed = trustedPaymentSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'VALIDATION_ERROR', message: 'Invalid payment payload.' });
        return;
      }

      try {
        const authoritativeCompliance = await loadAuthoritativeComplianceState();
        const result = await paymentWriter({
          ...parsed.data,
          complianceConfig: authoritativeCompliance,
        });
        res.status(201).json({ ok: true, ...result });
      } catch (err) {
        if (err instanceof AdminIamUnavailableError) {
          res.status(503).json({
            error: err.code,
            requiredIamRoles: [...err.requiredRoles],
            message: err.message,
          });
          return;
        }
        const msg = err instanceof Error ? err.message : 'PAYMENT_WRITE_FAILED';
        res.status(msg === 'ORPHANED_PAYMENT_REJECTED' ? 409 : 400).json({
          error: msg,
          message:
            msg === 'ORPHANED_PAYMENT_REJECTED'
              ? 'Payment rejected because parent subscription record does not exist for this user.'
              : 'Unable to record payment ledger entry.',
        });
      }
    }
  );

  // Server-enforced guards blocking regulated research and subscription payments
  app.all('/api/regulated/subscriptions/*', requirePaidSubscriptionGate, (_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  app.all('/api/regulated/*', requireRegulatedResearchGate, (_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  // Server-authoritative general enquiry endpoint: validates, anti-spam filters, rate limits,
  // and persists strictly via Firebase Admin SDK (direct client Firestore writes are DENIED).
  app.post('/api/enquiries', async (req, res) => {
    const clientIp = req.ip || 'unknown';

    if (isRateLimited(clientIp)) {
      res.status(429).json({
        error: 'RATE_LIMITED',
        message: 'Too many enquiries submitted recently. Please wait 15 minutes before trying again.',
      });
      return;
    }

    const parsed = enquirySchema.safeParse(req.body);
    if (!parsed.success) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? 'form');
        if (!fieldErrors[key]) {
          fieldErrors[key] = issue.message;
        }
      }
      res.status(400).json({
        error: 'VALIDATION_ERROR',
        message: 'Please review the highlighted fields and try again.',
        fieldErrors,
      });
      return;
    }

    const data = parsed.data;

    // Silent anti-spam trap: honeypot populated or instant bot submission (<1.5s)
    if (data.companyWebsite.trim().length > 0 || data.elapsedMs < 1500) {
      res.status(200).json({
        ok: true,
        validated: true,
        persisted: false,
        trapped: true,
        deliveryMode: 'spam_filtered',
        referenceId: `ENQ-FLT-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
        receivedAt: new Date().toISOString(),
        message: 'Enquiry received.',
      });
      return;
    }

    const referenceId = `ENQ-${Date.now().toString(36).toUpperCase().slice(-5)}-${crypto
      .randomBytes(3)
      .toString('hex')
      .toUpperCase()}`;

    const receivedAt = new Date().toISOString();

    try {
      await enquiryWriter({
        referenceId,
        fullName: data.fullName,
        email: data.email,
        phone: data.phone,
        category: data.category,
        subject: data.subject,
        message: data.message,
        source: 'public_contact_form',
      });

      res.status(201).json({
        ok: true,
        validated: true,
        persisted: true,
        trapped: false,
        deliveryMode: 'server_admin_firestore',
        referenceId,
        receivedAt,
        message:
          'Your enquiry passed server validation and has been stored securely in Cloud Firestore with status NEW for authorized support review.',
      });
    } catch (err) {
      if (err instanceof AdminIamUnavailableError) {
        res.status(503).json({
          ok: false,
          validated: true,
          persisted: false,
          error: err.code,
          requiredIamRoles: [...REQUIRED_ADMIN_IAM_ROLES],
          referenceId,
          receivedAt,
          message:
            'Your enquiry passed validation, but server-side Cloud Firestore storage requires Firebase Admin IAM permissions (roles/datastore.user) on the target Firebase project. Direct unauthenticated browser writes are blocked by security policy. Please email emai-alfaresearchanalyst@gmail.com directly until backend IAM is enabled.',
        });
        return;
      }

      res.status(500).json({
        ok: false,
        persisted: false,
        error: 'ENQUIRY_PERSIST_FAILED',
        message:
          'Unable to persist your enquiry at this time. Please email emai-alfaresearchanalyst@gmail.com directly.',
      });
    }
  });

  return app;
}

async function startServer() {
  const envCheck = validateServerEnv();
  for (const warning of envCheck.warnings) {
    console.warn(`[ALFA RESEARCH ENV WARNING] ${warning}`);
  }

  const app = createApp();

  if (!IS_PRODUCTION) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    const fb = getServerFirebaseStatus();
    console.log(
      `ALFA RESEARCH server listening on http://0.0.0.0:${PORT} (env=${envCheck.environment}, firebase=${fb.projectId ?? 'unconfigured'})`
    );
  });
}

const isDirectExecution =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectExecution) {
  startServer().catch((err) => {
    console.error('Failed to start ALFA RESEARCH server:', err);
    process.exit(1);
  });
}
