import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { cert, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import {
  FieldValue,
  getFirestore,
  initializeFirestore,
  type Firestore,
} from 'firebase-admin/firestore';
import {
  canChangeUserRole,
  canUpdateAccountStatus,
  isAuditEventAllowedForRole,
  isBootstrappedSuperAdminEmail,
  isValidRole,
  normalizeEmail,
} from '../config/rbac.js';
import {
  createDefaultComplianceConfig,
  isPaidSubscriptionPermitted,
  isValidVerificationChecklistShape,
  validateComplianceUpdate,
  type ServerComplianceConfig,
} from '../services/complianceService.js';
import type {
  AccountStatus,
  AuditEventType,
  BillingPeriod,
  EnquiryCategory,
  UserRole,
} from '../types/domain.js';

export const LEGACY_DEV_FIREBASE_PROJECT_ID = 'omega-safeguard-r2sm5' as const;

export const REQUIRED_ADMIN_IAM_ROLES = [
  'roles/datastore.user',
  'roles/firebaseauth.admin',
] as const;

export class AdminIamUnavailableError extends Error {
  readonly code = 'ADMIN_IAM_UNAVAILABLE' as const;
  readonly requiredRoles = REQUIRED_ADMIN_IAM_ROLES;

  constructor(operation: string) {
    super(
      `Trusted server operation "${operation}" requires Firebase Admin IAM permissions (${REQUIRED_ADMIN_IAM_ROLES.join(
        ', '
      )}), valid server-side credentials (or Cloud Run/local ADC), and FIREBASE_ADMIN_IAM_ENABLED=true on a user-owned Firebase project.`
    );
    this.name = 'AdminIamUnavailableError';
  }
}

export interface AppletFirebaseConfig {
  projectId?: string;
  firestoreDatabaseId?: string;
}

export interface ServerFirebaseEnvInput {
  FIREBASE_PROJECT_ID?: string;
  FIREBASE_DATABASE_ID?: string;
  FIREBASE_ADMIN_IAM_ENABLED?: string;
  FIREBASE_CLIENT_EMAIL?: string;
  FIREBASE_PRIVATE_KEY?: string;
  FIREBASE_REQUIRE_EXPLICIT_CONFIG?: string;
  GOOGLE_APPLICATION_CREDENTIALS?: string;
  NODE_ENV?: string;
  VERCEL?: string;
  API_ONLY_MODE?: string;
  VITE_REQUIRE_EXPLICIT_FIREBASE_CONFIG?: string;
  VITE_FIREBASE_PROJECT_ID?: string;
  VITE_FIREBASE_DATABASE_ID?: string;
}

export interface ResolvedServerFirebaseConfig {
  projectId: string | null;
  effectiveClientProjectId: string | null;
  firestoreDatabaseId: string | null;
  configSource: 'environment' | 'applet_config' | 'unconfigured';
  clientServerProjectMismatch: boolean;
}

export type ResolvedAdminCredential =
  | { mode: 'service_account'; projectId: string; clientEmail: string; privateKey: string }
  | { mode: 'adc' }
  | { mode: 'missing_vercel_credentials'; reason: string }
  | { mode: 'invalid'; reason: string };

function clean(value: string | undefined): string {
  return typeof value === 'string' ? value.trim() : '';
}

export function isVercelRuntime(env: ServerFirebaseEnvInput = process.env): boolean {
  const raw = clean(env.VERCEL).toLowerCase();
  return raw === '1' || raw === 'true';
}

export function isStrictServerFirebaseMode(env: ServerFirebaseEnvInput = process.env): boolean {
  return (
    isVercelRuntime(env) ||
    clean(env.NODE_ENV).toLowerCase() === 'production' ||
    clean(env.API_ONLY_MODE).toLowerCase() === 'true' ||
    clean(env.FIREBASE_REQUIRE_EXPLICIT_CONFIG).toLowerCase() === 'true' ||
    clean(env.VITE_REQUIRE_EXPLICIT_FIREBASE_CONFIG).toLowerCase() === 'true'
  );
}

function readAppletFirebaseConfigFile(): AppletFirebaseConfig {
  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (!fs.existsSync(configPath)) {
    return {};
  }
  try {
    return JSON.parse(fs.readFileSync(configPath, 'utf-8')) as AppletFirebaseConfig;
  } catch {
    return {};
  }
}

export function isAdminIamEnabled(env: ServerFirebaseEnvInput = process.env): boolean {
  return clean(env.FIREBASE_ADMIN_IAM_ENABLED).toLowerCase() === 'true';
}

export function isFirebaseAuthIamError(err: unknown): boolean {
  if (!err || typeof err !== 'object') {
    return false;
  }
  const record = err as {
    code?: unknown;
    message?: unknown;
    errorInfo?: { code?: unknown; message?: unknown };
  };
  const code = String(record.code ?? record.errorInfo?.code ?? '').toLowerCase();
  const message = String(record.message ?? record.errorInfo?.message ?? '').toLowerCase();

  return (
    code === 'auth/insufficient-permission' ||
    code === 'permission-denied' ||
    code === 'permission_denied' ||
    record.code === 7 ||
    message.includes('insufficient permission') ||
    message.includes('insufficient authentication scopes') ||
    message.includes('permission_denied') ||
    message.includes('roles/firebaseauth') ||
    message.includes('could not load the default credentials') ||
    message.includes('metadata server')
  );
}

/**
 * Resolves Firebase Admin credentials strictly on the server:
 * - Supports explicit server-only `FIREBASE_CLIENT_EMAIL` + `FIREBASE_PRIVATE_KEY` (never `VITE_*`).
 * - Fails closed on partial or malformed credentials (never silently falling back to ADC).
 * - On Vercel runtime (`VERCEL=1`), refuses implicit metadata-server fallback when Admin IAM is
 *   needed and explicit credentials are absent.
 * - Preserves native Google Cloud ADC for local `gcloud` ADC and Cloud Run deployments.
 */
export function resolveAdminCredentialConfig(
  env: ServerFirebaseEnvInput = process.env,
  projectId?: string | null
): ResolvedAdminCredential {
  const clientEmail = clean(env.FIREBASE_CLIENT_EMAIL);
  const rawPrivateKey = clean(env.FIREBASE_PRIVATE_KEY);

  if (clientEmail.length > 0 || rawPrivateKey.length > 0) {
    if (!clientEmail || !rawPrivateKey) {
      return {
        mode: 'invalid',
        reason:
          'Incomplete Firebase Admin credentials: both FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY are required together.',
      };
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clientEmail)) {
      return {
        mode: 'invalid',
        reason: 'Invalid FIREBASE_CLIENT_EMAIL format.',
      };
    }
    const privateKey = rawPrivateKey.replace(/\\n/g, '\n');
    const hasPkcs8 =
      privateKey.includes('-----BEGIN PRIVATE KEY-----') &&
      privateKey.includes('-----END PRIVATE KEY-----');
    const hasRsa =
      privateKey.includes('-----BEGIN RSA PRIVATE KEY-----') &&
      privateKey.includes('-----END RSA PRIVATE KEY-----');
    if (!hasPkcs8 && !hasRsa) {
      return {
        mode: 'invalid',
        reason: 'Invalid FIREBASE_PRIVATE_KEY format.',
      };
    }
    const cleanProject = clean(projectId ?? undefined);
    if (!cleanProject) {
      return {
        mode: 'invalid',
        reason: 'FIREBASE_PROJECT_ID is required when using explicit Firebase Admin credentials.',
      };
    }
    return {
      mode: 'service_account',
      projectId: cleanProject,
      clientEmail,
      privateKey,
    };
  }

  if (isVercelRuntime(env) && clean(env.GOOGLE_APPLICATION_CREDENTIALS).length === 0) {
    return {
      mode: 'missing_vercel_credentials',
      reason:
        'Firebase Admin credentials are not configured on Vercel. Privileged Admin SDK operations fail closed.',
    };
  }

  return { mode: 'adc' };
}

export function resolveServerProjectConfig(
  env: ServerFirebaseEnvInput = process.env,
  fileConfig?: AppletFirebaseConfig
): ResolvedServerFirebaseConfig {
  const strictMode = isStrictServerFirebaseMode(env);
  const effectiveFileConfig = strictMode ? {} : (fileConfig ?? readAppletFirebaseConfigFile());

  const serverEnvProject = clean(env.FIREBASE_PROJECT_ID);
  const clientEnvProject = clean(env.VITE_FIREBASE_PROJECT_ID);
  const fileProject = strictMode ? '' : clean(effectiveFileConfig.projectId);

  // In Vercel/production strict mode, NEVER read or fall back to firebase-applet-config.json
  // and NEVER silently target the legacy omega-safeguard-r2sm5 project.
  const effectiveClientProject = strictMode
    ? clientEnvProject
    : clientEnvProject || fileProject;
  const envProject = serverEnvProject || clientEnvProject;
  const resolvedProject = strictMode ? envProject : envProject || fileProject;

  const clientServerProjectMismatch =
    resolvedProject.length > 0 &&
    effectiveClientProject.length > 0 &&
    resolvedProject !== effectiveClientProject;

  if (
    !resolvedProject ||
    resolvedProject === 'remixed-project-id' ||
    (strictMode && resolvedProject === LEGACY_DEV_FIREBASE_PROJECT_ID)
  ) {
    return {
      projectId: null,
      effectiveClientProjectId: effectiveClientProject || null,
      firestoreDatabaseId: null,
      configSource: 'unconfigured',
      clientServerProjectMismatch,
    };
  }

  const isExternalOverride = strictMode || (envProject.length > 0 && envProject !== fileProject);
  const envDbId = clean(env.FIREBASE_DATABASE_ID) || clean(env.VITE_FIREBASE_DATABASE_ID);
  const resolvedDbId = isExternalOverride
    ? envDbId || '(default)'
    : envDbId || clean(effectiveFileConfig.firestoreDatabaseId) || '(default)';

  return {
    projectId: resolvedProject,
    effectiveClientProjectId: effectiveClientProject || null,
    firestoreDatabaseId: resolvedDbId,
    configSource: envProject.length > 0 ? 'environment' : 'applet_config',
    clientServerProjectMismatch,
  };
}

let cachedAdminApp: App | null = null;
let cachedAdminAppKey: string | null = null;
let cachedAdminDb: Firestore | null = null;
let cachedAdminDbKey: string | null = null;

export function getFirebaseAdminApp(
  expectedProjectId?: string,
  env: ServerFirebaseEnvInput = process.env
): App | null {
  const { projectId: resolvedProjectId } = resolveServerProjectConfig(env);
  const projectId = expectedProjectId ?? resolvedProjectId;
  if (!projectId) {
    return null;
  }

  const cred = resolveAdminCredentialConfig(env, projectId);
  if (cred.mode === 'invalid') {
    throw new AdminIamUnavailableError('getFirebaseAdminApp');
  }
  if (cred.mode === 'missing_vercel_credentials' && isAdminIamEnabled(env)) {
    throw new AdminIamUnavailableError('getFirebaseAdminApp');
  }

  const credFingerprint =
    cred.mode === 'service_account'
      ? `sa-${crypto.createHash('sha256').update(cred.clientEmail).digest('hex').slice(0, 8)}`
      : 'adc';
  const cacheKey = `${projectId}:${credFingerprint}`;

  if (cachedAdminApp && cachedAdminAppKey === cacheKey) {
    if (cachedAdminApp.options.projectId === projectId) {
      return cachedAdminApp;
    }
    cachedAdminApp = null;
    cachedAdminAppKey = null;
  }

  // Never silently reuse an existing Admin App initialized for a different project or credential mode.
  const dedicatedAppName = `alfa-admin-${projectId}-${credFingerprint}`;
  const existingNamed = getApps().find((a) => a.name === dedicatedAppName);
  if (existingNamed) {
    if (existingNamed.options.projectId !== projectId) {
      throw new Error(
        `FIREBASE_ADMIN_PROJECT_MISMATCH: Admin app "${dedicatedAppName}" targets "${existingNamed.options.projectId ?? 'unknown'}" instead of "${projectId}".`
      );
    }
    cachedAdminApp = existingNamed;
    cachedAdminAppKey = cacheKey;
    return cachedAdminApp;
  }

  const existingDefault = getApps().find((a) => a.name === '[DEFAULT]');
  if (
    cred.mode !== 'service_account' &&
    existingDefault &&
    existingDefault.options.projectId === projectId
  ) {
    cachedAdminApp = existingDefault;
    cachedAdminAppKey = cacheKey;
    return cachedAdminApp;
  }

  const appOptions =
    cred.mode === 'service_account'
      ? {
          projectId: cred.projectId,
          credential: cert({
            projectId: cred.projectId,
            clientEmail: cred.clientEmail,
            privateKey: cred.privateKey,
          }),
        }
      : { projectId };

  // Initialize a fresh Admin App bound explicitly to `projectId` (named if a different default app exists
  // or when binding an explicit service-account credential).
  const appName = existingDefault || cred.mode === 'service_account' ? dedicatedAppName : undefined;
  cachedAdminApp = appName ? initializeApp(appOptions, appName) : initializeApp(appOptions);
  cachedAdminAppKey = cacheKey;

  return cachedAdminApp;
}

/**
 * Returns a Firebase Admin Firestore client ONLY when FIREBASE_ADMIN_IAM_ENABLED=true
 * and valid credentials (service-account env or Cloud Run/local ADC) are available.
 * Fails closed with AdminIamUnavailableError when unconfigured or on Spark without credentials.
 */
export function getAdminFirestore(
  operationName: string,
  env: ServerFirebaseEnvInput = process.env
): Firestore {
  if (!isAdminIamEnabled(env)) {
    throw new AdminIamUnavailableError(operationName);
  }

  const { projectId, firestoreDatabaseId } = resolveServerProjectConfig(env);
  if (!projectId) {
    throw new Error('FIREBASE_NOT_CONFIGURED');
  }

  const cred = resolveAdminCredentialConfig(env, projectId);
  if (cred.mode === 'invalid' || cred.mode === 'missing_vercel_credentials') {
    throw new AdminIamUnavailableError(operationName);
  }

  const adminApp = getFirebaseAdminApp(projectId, env);
  if (!adminApp) {
    throw new Error('FIREBASE_NOT_CONFIGURED');
  }
  if (adminApp.options.projectId !== projectId) {
    throw new Error(
      `FIREBASE_ADMIN_PROJECT_MISMATCH: Expected project "${projectId}" but Admin app targets "${adminApp.options.projectId ?? 'unknown'}".`
    );
  }

  const dbId = firestoreDatabaseId || '(default)';
  const key = `${adminApp.name}:${projectId}:${dbId}`;

  if (cachedAdminDb && cachedAdminDbKey === key) {
    return cachedAdminDb;
  }

  if (isVercelRuntime(env)) {
    try {
      cachedAdminDb =
        dbId !== '(default)'
          ? initializeFirestore(adminApp, { preferRest: true }, dbId)
          : initializeFirestore(adminApp, { preferRest: true });
    } catch {
      cachedAdminDb = dbId !== '(default)' ? getFirestore(adminApp, dbId) : getFirestore(adminApp);
    }
  } else {
    cachedAdminDb = dbId !== '(default)' ? getFirestore(adminApp, dbId) : getFirestore(adminApp);
  }

  cachedAdminDbKey = key;
  return cachedAdminDb;
}

export function getServerFirebaseStatus(env: ServerFirebaseEnvInput = process.env) {
  const resolved = resolveServerProjectConfig(env);
  const configured = Boolean(resolved.projectId);
  const iamEnabled = isAdminIamEnabled(env);
  const cred = resolveAdminCredentialConfig(env, resolved.projectId);

  const adminCredentialMode =
    cred.mode === 'service_account'
      ? 'service_account'
      : cred.mode === 'adc'
        ? 'adc'
        : cred.mode === 'invalid'
          ? 'invalid'
          : 'unconfigured';

  const adminCredentialsReady =
    cred.mode === 'service_account' || cred.mode === 'adc';

  return {
    configured,
    projectId: resolved.projectId,
    firestoreDatabaseId: resolved.firestoreDatabaseId,
    configSource: resolved.configSource,
    clientServerProjectMismatch: resolved.clientServerProjectMismatch,
    strictServerMode: isStrictServerFirebaseMode(env),
    adminCredentialMode,
    tokenVerificationAvailable:
      configured &&
      !resolved.clientServerProjectMismatch &&
      cred.mode !== 'invalid' &&
      (!iamEnabled || adminCredentialsReady),
    adminIamMode:
      iamEnabled && adminCredentialsReady
        ? 'USER_OWNED_IAM'
        : 'CLIENT_SDK_WITH_HARDENED_RULES',
    ...(iamEnabled && adminCredentialsReady
      ? {}
      : { requiredIamRoles: [...REQUIRED_ADMIN_IAM_ROLES] }),
  };
}

export async function verifyFirebaseIdToken(idToken: string): Promise<DecodedIdToken> {
  const cred = resolveAdminCredentialConfig(process.env, resolveServerProjectConfig().projectId);
  if (cred.mode === 'invalid') {
    throw new AdminIamUnavailableError('verifyFirebaseIdToken');
  }
  if (cred.mode === 'missing_vercel_credentials' && isAdminIamEnabled()) {
    throw new AdminIamUnavailableError('verifyFirebaseIdToken');
  }

  const adminApp = getFirebaseAdminApp();
  if (!adminApp) {
    throw new Error('FIREBASE_NOT_CONFIGURED');
  }

  const trimmed = idToken.trim();
  if (!trimmed || trimmed.length > 8192) {
    throw new Error('INVALID_TOKEN_FORMAT');
  }

  // When Admin IAM is enabled (with valid credentials), pass checkRevoked=true so
  // suspended/revoked sessions are rejected immediately on the very next API request.
  const checkRevoked = isAdminIamEnabled();
  return getAuth(adminApp).verifyIdToken(trimmed, checkRevoked);
}

export type AuthoritativeAccountStatus = AccountStatus | 'UNKNOWN' | 'UNVERIFIED' | 'INVALID';

export interface AuthoritativeUserAccess {
  role: UserRole;
  status: AuthoritativeAccountStatus;
  exists: boolean;
  source: 'firestore_and_claims' | 'token_claims' | 'token_claims_status_unverified';
}

export function parseAuthoritativeStatus(raw: unknown): AuthoritativeAccountStatus {
  if (
    raw === 'ACTIVE' ||
    raw === 'PENDING_VERIFICATION' ||
    raw === 'SUSPENDED' ||
    raw === 'CLOSED'
  ) {
    return raw;
  }
  return 'INVALID';
}

/**
 * Resolves authoritative user role & status from Firestore `/users/{uid}` when Admin IAM
 * is active, reconciling Firestore RBAC and backend API RBAC into one source of truth.
 *
 * SECURITY LIFECYCLE (FAIL-CLOSED):
 * - Verified email addresses NEVER grant implicit SUPER_ADMIN or staff privileges.
 * - Missing Firestore profiles, malformed/non-ACTIVE statuses, or absent token role claims
 *   ALWAYS fail closed to `role: 'MEMBER'`.
 * - Absent `accountStatus` claims when Firestore cannot be checked NEVER default to `'ACTIVE'`;
 *   instead they resolve explicitly to `'UNVERIFIED'` with `source: 'token_claims_status_unverified'`.
 * - Initial SUPER_ADMIN status is established EXCLUSIVELY via `POST /api/admin/bootstrap-super-admin`.
 */
export async function fetchAuthoritativeUserAccess(
  decoded: DecodedIdToken
): Promise<AuthoritativeUserAccess> {
  const emailVerified = decoded.email_verified === true;
  const hasExplicitClaimStatus =
    'accountStatus' in decoded && decoded.accountStatus !== undefined && decoded.accountStatus !== null;
  const explicitClaimStatus: AuthoritativeAccountStatus | null = hasExplicitClaimStatus
    ? parseAuthoritativeStatus(decoded.accountStatus)
    : null;

  if (isAdminIamEnabled()) {
    const db = getAdminFirestore('fetchAuthoritativeUserAccess');
    const userSnap = await db.collection('users').doc(decoded.uid).get();

    if (userSnap.exists) {
      const data = userSnap.data() as { role?: unknown; status?: unknown; email?: string };
      const status = parseAuthoritativeStatus(data.status);

      if (status !== 'ACTIVE') {
        return { role: 'MEMBER', status, exists: true, source: 'firestore_and_claims' };
      }

      const firestoreRole = emailVerified && isValidRole(data.role) ? data.role : 'MEMBER';
      return {
        role: firestoreRole,
        status: 'ACTIVE',
        exists: true,
        source: 'firestore_and_claims',
      };
    }

    // No profile exists yet -> fail closed to MEMBER and never default status to ACTIVE.
    return {
      role: 'MEMBER',
      status: explicitClaimStatus && explicitClaimStatus !== 'ACTIVE' ? explicitClaimStatus : 'UNVERIFIED',
      exists: false,
      source: 'firestore_and_claims',
    };
  }

  // Fallback when Admin IAM is disabled (authoritative Firestore status cannot be verified):
  // - Explicit non-ACTIVE/malformed claims are immediately rejected.
  // - Absent `accountStatus` claims NEVER default to ACTIVE; return explicit 'UNVERIFIED'
  //   with `source: 'token_claims_status_unverified'` so /api/auth/me reports honest status
  //   while privileged backend endpoints continue to fail closed.
  if (explicitClaimStatus === null) {
    return {
      role: 'MEMBER',
      status: 'UNVERIFIED',
      exists: false,
      source: 'token_claims_status_unverified',
    };
  }

  if (explicitClaimStatus !== 'ACTIVE') {
    return { role: 'MEMBER', status: explicitClaimStatus, exists: false, source: 'token_claims' };
  }

  if (emailVerified && isValidRole(decoded.role)) {
    return { role: decoded.role, status: 'ACTIVE', exists: false, source: 'token_claims' };
  }

  return { role: 'MEMBER', status: 'ACTIVE', exists: false, source: 'token_claims' };
}

/**
 * Loads authoritative compliance settings from `/complianceSettings/global` when Admin IAM
 * is enabled, eliminating stale per-instance in-memory divergence.
 *
 * FAIL-CLOSED GUARANTEE:
 * - If Admin IAM is disabled, returns the fail-closed default `DEVELOPMENT_EDUCATIONAL` config.
 * - If `/complianceSettings/global` does not exist, returns the fail-closed default config.
 * - If the Firestore read throws or returns corrupt data, returns `null` so all compliance
 *   gates evaluate strictly to `false` (never falling back to permissive settings).
 */
export async function fetchAuthoritativeComplianceConfig(): Promise<ServerComplianceConfig | null> {
  if (!isAdminIamEnabled()) {
    return createDefaultComplianceConfig();
  }

  try {
    const db = getAdminFirestore('fetchAuthoritativeComplianceConfig');
    const snap = await db.collection('complianceSettings').doc('global').get();
    if (!snap.exists) {
      return createDefaultComplianceConfig();
    }

    const data = snap.data() as Record<string, unknown> | undefined;
    if (!data || typeof data !== 'object') {
      return null;
    }

    const defaults = createDefaultComplianceConfig();
    const regulatoryStatus =
      data.regulatoryStatus === 'AUTHORIZED_RESEARCH'
        ? 'AUTHORIZED_RESEARCH'
        : 'DEVELOPMENT_EDUCATIONAL';

    const checklist = isValidVerificationChecklistShape(data.verificationChecklist)
      ? data.verificationChecklist
      : defaults.verificationChecklist;

    const updatedAtRaw = data.updatedAt as { toDate?: () => Date } | string | undefined;
    const lastUpdatedAt =
      typeof updatedAtRaw === 'string'
        ? updatedAtRaw
        : updatedAtRaw && typeof updatedAtRaw.toDate === 'function'
          ? updatedAtRaw.toDate().toISOString()
          : defaults.lastUpdatedAt;

    return {
      regulatoryStatus,
      registrationVerified: data.registrationVerified === true,
      requiredDisclosuresApproved: data.requiredDisclosuresApproved === true,
      legalReviewCompleted: data.legalReviewCompleted === true,
      paidResearchDistributionEnabled: data.paidResearchDistributionEnabled === true,
      paidSubscriptionCollectionEnabled: data.paidSubscriptionCollectionEnabled === true,
      verificationChecklist: checklist,
      lastUpdatedAt,
    };
  } catch {
    // Fail closed: caller treats null as locked (all regulated & paid features disabled)
    return null;
  }
}

export interface AdminAuditLogInput {
  eventType: AuditEventType;
  actorUid: string;
  actorRole: UserRole;
  targetCollection: string;
  targetId: string;
  actionResult: 'SUCCESS' | 'DENIED' | 'FAILURE';
  summary: string;
}

export async function writeAuditLogAsAdmin(input: AdminAuditLogInput): Promise<string> {
  if (!isAuditEventAllowedForRole(input.actorRole, input.eventType)) {
    throw new Error(`FORBIDDEN_AUDIT_EVENT_FOR_ROLE:${input.actorRole}:${input.eventType}`);
  }

  const db = getAdminFirestore('writeAuditLogAsAdmin');
  const logId = `AUD-${Date.now().toString(36).toUpperCase()}-${crypto
    .randomBytes(3)
    .toString('hex')
    .toUpperCase()}`;

  await db.collection('auditLogs').doc(logId).set({
    eventType: input.eventType,
    actorUid: input.actorUid,
    actorRole: input.actorRole,
    targetCollection: input.targetCollection.slice(0, 64),
    targetId: input.targetId.slice(0, 128),
    actionResult: input.actionResult,
    summary: input.summary.trim().slice(0, 500),
    createdAt: FieldValue.serverTimestamp(),
  });

  return logId;
}

export interface AdminEnquiryInput {
  referenceId: string;
  fullName: string;
  email: string;
  phone: string;
  category: EnquiryCategory;
  subject: string;
  message: string;
  source: 'public_contact_form' | 'member_portal';
}

export async function writeEnquiryAsAdmin(
  input: AdminEnquiryInput
): Promise<{ persisted: true; documentId: string }> {
  const db = getAdminFirestore('writeEnquiryAsAdmin');
  const safeId = input.referenceId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);

  await db.collection('enquiries').doc(safeId).set({
    fullName: input.fullName.trim().slice(0, 120),
    email: normalizeEmail(input.email).slice(0, 160),
    phone: input.phone.trim().slice(0, 20),
    category: input.category,
    subject: input.subject.trim().slice(0, 150),
    message: input.message.trim().slice(0, 2500),
    status: 'NEW',
    source: input.source,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });

  return { persisted: true, documentId: safeId };
}

export interface SyncUserAccessParams {
  actorUid: string;
  actorRole: UserRole;
  targetUid: string;
  nextRole?: UserRole;
  nextStatus?: AccountStatus;
}

export interface SyncUserAccessResult {
  targetUid: string;
  role: UserRole;
  status: AccountStatus;
  claimsSynced: boolean;
  tokensRevoked: boolean;
  auditLogId: string;
}

export interface SyncUserAccessDeps {
  firestoreDb?: Firestore;
  setCustomClaims?: (
    uid: string,
    claims: { role: UserRole; accountStatus: AccountStatus }
  ) => Promise<void>;
  revokeRefreshTokens?: (uid: string) => Promise<void>;
}

/**
 * Single authoritative server-side workflow reconciling Firestore `/users/{uid}` and
 * Firebase Auth custom claims, revoking refresh tokens on suspension/closure, and writing
 * an immutable audit log entry.
 *
 * IMMUTABILITY GUARANTEE (M-2):
 * Executes user update + conditional create-only `/complianceSettings/bootstrap` inside a
 * Firestore transaction. If `/complianceSettings/bootstrap` already exists, its original
 * `establishedSuperAdminUid`, `retiredByUid`, and `retiredAt` metadata are NEVER overwritten.
 */
export async function syncUserRoleAndStatusAsAdmin(
  params: SyncUserAccessParams,
  deps: SyncUserAccessDeps = {}
): Promise<SyncUserAccessResult> {
  const db = deps.firestoreDb ?? getAdminFirestore('syncUserRoleAndStatusAsAdmin');
  const userRef = db.collection('users').doc(params.targetUid);
  const bootstrapRef = db.collection('complianceSettings').doc('bootstrap');
  const superAdminsQuery = db
    .collection('users')
    .where('role', '==', 'SUPER_ADMIN')
    .where('status', '==', 'ACTIVE')
    .limit(5);

  const auditLogId = `AUD-${Date.now().toString(36).toUpperCase()}-${crypto
    .randomBytes(4)
    .toString('hex')
    .toUpperCase()}`;
  const auditRef = db.collection('auditLogs').doc(auditLogId);

  let currentRole: UserRole = 'MEMBER';
  let currentStatus: AccountStatus = 'ACTIVE';
  let nextRole: UserRole = params.nextRole ?? 'MEMBER';
  let nextStatus: AccountStatus = params.nextStatus ?? 'ACTIVE';

  await db.runTransaction(async (tx) => {
    const [snap, superAdminsSnap, bootstrapSnap] = await Promise.all([
      tx.get(userRef),
      tx.get(superAdminsQuery),
      tx.get(bootstrapRef),
    ]);

    if (!snap.exists) {
      throw new Error('TARGET_USER_NOT_FOUND');
    }

    const existing = snap.data() as {
      email?: string;
      role?: UserRole;
      status?: AccountStatus;
    };
    currentRole = isValidRole(existing.role) ? existing.role : 'MEMBER';
    currentStatus = existing.status ?? 'ACTIVE';
    const targetEmail = normalizeEmail(existing.email);

    nextRole = params.nextRole ?? currentRole;
    nextStatus = params.nextStatus ?? currentStatus;

    const hasOtherSuperAdmin = superAdminsSnap.docs.some((d) => d.id !== params.targetUid);

    if (nextRole !== currentRole) {
      const roleCheck = canChangeUserRole(params.actorRole, currentRole, nextRole, {
        targetEmail,
        hasOtherSuperAdmin,
      });
      if (!roleCheck.allowed) {
        throw new Error(`FORBIDDEN_ROLE_CHANGE:${roleCheck.reason ?? 'Not permitted'}`);
      }
    }

    if (nextStatus !== currentStatus) {
      const statusCheck = canUpdateAccountStatus(params.actorRole, currentRole, {
        targetEmail,
        hasOtherSuperAdmin,
      });
      if (!statusCheck.allowed) {
        throw new Error(`FORBIDDEN_STATUS_CHANGE:${statusCheck.reason ?? 'Not permitted'}`);
      }
    }

    const eventType: AuditEventType =
      nextRole !== currentRole ? 'USER_ROLE_CHANGED' : 'ACCOUNT_STATUS_CHANGED';
    if (!isAuditEventAllowedForRole(params.actorRole, eventType)) {
      throw new Error(`FORBIDDEN_AUDIT_EVENT_FOR_ROLE:${params.actorRole}:${eventType}`);
    }

    tx.update(userRef, {
      role: nextRole,
      status: nextStatus,
      updatedAt: FieldValue.serverTimestamp(),
    });

    // Create-only protection: permanently retire bootstrap ONLY if marker does not already exist.
    // Never overwrite original bootstrap UID, retiring actor, or retirement timestamp.
    if (nextRole === 'SUPER_ADMIN' && nextStatus === 'ACTIVE' && !bootstrapSnap.exists) {
      tx.create(bootstrapRef, {
        retired: true,
        establishedSuperAdminUid: params.targetUid,
        retiredByUid: params.actorUid,
        retiredAt: FieldValue.serverTimestamp(),
      });
    }

    const willRevoke = nextStatus === 'SUSPENDED' || nextStatus === 'CLOSED';
    tx.create(auditRef, {
      eventType,
      actorUid: params.actorUid,
      actorRole: params.actorRole,
      targetCollection: 'users',
      targetId: params.targetUid,
      actionResult: 'SUCCESS',
      summary: `Updated user ${params.targetUid}: role ${currentRole}->${nextRole}, status ${currentStatus}->${nextStatus} (claims synced, revoked=${String(willRevoke)}).`,
      createdAt: FieldValue.serverTimestamp(),
    });
  });

  const setCustomClaims =
    deps.setCustomClaims ??
    (async (uid: string, claims: { role: UserRole; accountStatus: AccountStatus }) => {
      const adminApp = getFirebaseAdminApp();
      if (!adminApp) {
        throw new Error('FIREBASE_NOT_CONFIGURED');
      }
      await getAuth(adminApp).setCustomUserClaims(uid, claims);
    });

  await setCustomClaims(params.targetUid, {
    role: nextRole,
    accountStatus: nextStatus,
  });

  let tokensRevoked = false;
  if (nextStatus === 'SUSPENDED' || nextStatus === 'CLOSED') {
    const revokeRefreshTokens =
      deps.revokeRefreshTokens ??
      (async (uid: string) => {
        const adminApp = getFirebaseAdminApp();
        if (!adminApp) {
          throw new Error('FIREBASE_NOT_CONFIGURED');
        }
        await getAuth(adminApp).revokeRefreshTokens(uid);
      });
    await revokeRefreshTokens(params.targetUid);
    tokensRevoked = true;
  }

  return {
    targetUid: params.targetUid,
    role: nextRole,
    status: nextStatus,
    claimsSynced: true,
    tokensRevoked,
    auditLogId,
  };
}

export async function persistComplianceSettingsAsAdmin(params: {
  actorUid: string;
  actorRole: UserRole;
  nextConfig: ServerComplianceConfig;
}): Promise<{ auditLogId: string }> {
  const validation = validateComplianceUpdate(params.nextConfig);
  if (!validation.valid) {
    throw new Error(`COMPLIANCE_INVARIANT_VIOLATION:${validation.reason ?? 'Invalid state'}`);
  }

  const db = getAdminFirestore('persistComplianceSettingsAsAdmin');
  await db.collection('complianceSettings').doc('global').set({
    regulatoryStatus: params.nextConfig.regulatoryStatus,
    registrationVerified: params.nextConfig.registrationVerified,
    requiredDisclosuresApproved: params.nextConfig.requiredDisclosuresApproved,
    legalReviewCompleted: params.nextConfig.legalReviewCompleted,
    paidResearchDistributionEnabled: params.nextConfig.paidResearchDistributionEnabled,
    paidSubscriptionCollectionEnabled: params.nextConfig.paidSubscriptionCollectionEnabled,
    verificationChecklist: params.nextConfig.verificationChecklist,
    updatedByUid: params.actorUid,
    updatedAt: FieldValue.serverTimestamp(),
  });

  const auditLogId = await writeAuditLogAsAdmin({
    eventType: 'COMPLIANCE_SETTING_CHANGED',
    actorUid: params.actorUid,
    actorRole: params.actorRole,
    targetCollection: 'complianceSettings',
    targetId: 'global',
    actionResult: 'SUCCESS',
    summary: `Updated complianceSettings/global to ${params.nextConfig.regulatoryStatus} (paidResearch=${String(
      params.nextConfig.paidResearchDistributionEnabled
    )}, paidSub=${String(params.nextConfig.paidSubscriptionCollectionEnabled)}).`,
  });

  return { auditLogId };
}

export interface TrustedSubscriptionInput {
  actorUid: string;
  actorRole: UserRole;
  uid: string;
  planId: 'educational-access' | 'equity-cash' | 'futures-options' | 'combined-research';
  billingPeriod: BillingPeriod;
  status: 'INACTIVE' | 'PENDING_REGULATORY_ACTIVATION' | 'ACTIVE' | 'CANCELLED' | 'EXPIRED';
  complianceConfig: ServerComplianceConfig | null;
}

/**
 * Prepared server-only subscription entitlement writer (never callable directly from client Firestore SDK).
 * Strictly separates educational access from paid plans and blocks paid entitlements while gate is closed.
 */
export async function recordTrustedSubscriptionAsAdmin(
  input: TrustedSubscriptionInput
): Promise<{ subscriptionId: string; auditLogId: string }> {
  const isPaidPlan = input.planId !== 'educational-access';
  if (isPaidPlan && !isPaidSubscriptionPermitted(input.complianceConfig)) {
    throw new Error('REGULATORY_GATE_LOCKED');
  }

  const db = getAdminFirestore('recordTrustedSubscriptionAsAdmin');
  const userSnap = await db.collection('users').doc(input.uid).get();
  if (!userSnap.exists) {
    throw new Error('TARGET_USER_NOT_FOUND');
  }

  // Deterministic per-user doc ID `/subscriptions/{uid}` enables O(1) entitlement verification in firestore.rules
  await db.collection('subscriptions').doc(input.uid).set({
    uid: input.uid,
    planId: input.planId,
    billingPeriod: input.billingPeriod,
    status: input.status,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });

  const auditLogId = await writeAuditLogAsAdmin({
    eventType: 'SUBSCRIPTION_ENTITLEMENT_CHANGED',
    actorUid: input.actorUid,
    actorRole: input.actorRole,
    targetCollection: 'subscriptions',
    targetId: input.uid,
    actionResult: 'SUCCESS',
    summary: `Set subscription entitlement for ${input.uid}: plan=${input.planId}, status=${input.status}.`,
  });

  return { subscriptionId: input.uid, auditLogId };
}

export interface TrustedPaymentInput {
  uid: string;
  subscriptionId: string;
  amountInr: number;
  provider: 'razorpay_test' | 'razorpay_live';
  providerOrderId: string;
  status: 'CREATED' | 'AUTHORIZED' | 'CAPTURED' | 'FAILED' | 'REFUNDED';
  complianceConfig: ServerComplianceConfig | null;
}

/**
 * Prepared server-only payment ledger writer for verified Razorpay webhooks.
 * Refuses execution while payment gate is locked AND verifies parent subscription existence
 * so orphaned payment records can never be created.
 */
export async function recordTrustedPaymentAsAdmin(
  input: TrustedPaymentInput
): Promise<{ paymentId: string }> {
  if (!isPaidSubscriptionPermitted(input.complianceConfig)) {
    throw new Error('REGULATORY_GATE_LOCKED');
  }

  const db = getAdminFirestore('recordTrustedPaymentAsAdmin');
  const [userSnap, subSnap] = await Promise.all([
    db.collection('users').doc(input.uid).get(),
    db.collection('subscriptions').doc(input.subscriptionId).get(),
  ]);

  if (!userSnap.exists) {
    throw new Error('TARGET_USER_NOT_FOUND');
  }
  if (!subSnap.exists || subSnap.data()?.uid !== input.uid) {
    throw new Error('ORPHANED_PAYMENT_REJECTED');
  }

  const paymentId = `PAY-${Date.now().toString(36).toUpperCase()}-${crypto
    .randomBytes(3)
    .toString('hex')
    .toUpperCase()}`;

  await db.collection('payments').doc(paymentId).set({
    uid: input.uid,
    subscriptionId: input.subscriptionId,
    amountInr: input.amountInr,
    currency: 'INR',
    provider: input.provider,
    providerOrderId: input.providerOrderId,
    status: input.status,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });

  return { paymentId };
}

export const BOOTSTRAP_TARGET_PROJECT_ID = 'alfa-research' as const;
export const BOOTSTRAP_TARGET_DATABASE_ID = '(default)' as const;
export const BOOTSTRAP_REQUIRED_PROVIDER = 'google.com' as const;
export const BOOTSTRAP_MAX_AUTH_AGE_SECONDS = 15 * 60; // 15 minutes
export const BOOTSTRAP_MAX_CLOCK_SKEW_SECONDS = 5 * 60; // 5 minutes
export const BOOTSTRAP_RECOVERY_ENDPOINT = '/api/admin/bootstrap-super-admin/recover-claims' as const;

export type BootstrapErrorCode =
  | 'BOOTSTRAP_PROJECT_MISMATCH'
  | 'BOOTSTRAP_EMAIL_UNVERIFIED'
  | 'BOOTSTRAP_FORBIDDEN_EMAIL'
  | 'BOOTSTRAP_PROVIDER_NOT_ALLOWED'
  | 'BOOTSTRAP_STALE_AUTH_SESSION'
  | 'BOOTSTRAP_INVALID_UID'
  | 'BOOTSTRAP_ACCOUNT_DISABLED'
  | 'BOOTSTRAP_CONCURRENT_REQUEST'
  | 'BOOTSTRAP_ALREADY_RETIRED'
  | 'BOOTSTRAP_PROFILE_ALREADY_EXISTS'
  | 'BOOTSTRAP_SUPER_ADMIN_EXISTS'
  | 'BOOTSTRAP_NOT_COMMITTED'
  | 'BOOTSTRAP_RECOVERY_FORBIDDEN'
  | 'BOOTSTRAP_CLAIMS_RECOVERY_FAILED';

export type BootstrapOutcomeState =
  | 'BOOTSTRAP_COMMITTED_CLAIMS_SYNCED'
  | 'BOOTSTRAP_COMMITTED_CLAIMS_PENDING';

export class BootstrapError extends Error {
  readonly code: BootstrapErrorCode;
  readonly httpStatus: number;

  constructor(code: BootstrapErrorCode, httpStatus: number, message: string) {
    super(message);
    this.name = 'BootstrapError';
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

export interface ValidatedBootstrapIdentity {
  uid: string;
  email: string;
  displayName: string;
  authTime: number;
}

export function logBootstrapSecurityEvent(
  level: 'info' | 'warn',
  event: string,
  details: Record<string, string | number | boolean | null | undefined>
): void {
  const payload = JSON.stringify({
    component: 'alfa_bootstrap',
    timestamp: new Date().toISOString(),
    event,
    ...details,
  });
  if (level === 'warn') {
    console.warn(payload);
  } else {
    console.info(payload);
  }
}

/**
 * Strictly validates that a verified Firebase ID token satisfies every requirement
 * for one-time first Super Admin bootstrap (or idempotent claims recovery) on `alfa-research`:
 * - Issued by project `alfa-research` (both `aud` and `iss` verified)
 * - Valid Firestore UID format
 * - Verified email (`email_verified === true`)
 * - Exact normalized match to `BOOTSTRAPPED_SUPER_ADMIN_EMAIL`
 * - Signed in using Google authentication (`firebase.sign_in_provider === 'google.com'`)
 * - Fresh authentication session (`auth_time` within 15 minutes)
 */
export function validateBootstrapTokenClaims(
  decoded: DecodedIdToken,
  expectedProjectId: string = BOOTSTRAP_TARGET_PROJECT_ID,
  nowSeconds: number = Math.floor(Date.now() / 1000)
): ValidatedBootstrapIdentity {
  const uid = typeof decoded.uid === 'string' ? decoded.uid.trim() : '';
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(uid)) {
    throw new BootstrapError(
      'BOOTSTRAP_INVALID_UID',
      400,
      'Verified token does not contain a valid user identifier.'
    );
  }

  const expectedIssuer = `https://securetoken.google.com/${expectedProjectId}`;
  if (decoded.aud !== expectedProjectId || decoded.iss !== expectedIssuer) {
    throw new BootstrapError(
      'BOOTSTRAP_PROJECT_MISMATCH',
      403,
      `Bootstrap requires a Firebase ID token issued strictly by project "${expectedProjectId}".`
    );
  }

  if (decoded.email_verified !== true) {
    throw new BootstrapError(
      'BOOTSTRAP_EMAIL_UNVERIFIED',
      403,
      'Bootstrap requires a verified email address.'
    );
  }

  const email = normalizeEmail(decoded.email);
  if (!isBootstrappedSuperAdminEmail(email)) {
    throw new BootstrapError(
      'BOOTSTRAP_FORBIDDEN_EMAIL',
      403,
      'Authenticated account is not authorized for initial Super Admin bootstrap.'
    );
  }

  const signInProvider =
    decoded.firebase && typeof decoded.firebase.sign_in_provider === 'string'
      ? decoded.firebase.sign_in_provider
      : '';
  if (signInProvider !== BOOTSTRAP_REQUIRED_PROVIDER) {
    throw new BootstrapError(
      'BOOTSTRAP_PROVIDER_NOT_ALLOWED',
      403,
      'Initial Super Admin bootstrap strictly requires Google Sign-In (google.com).'
    );
  }

  const authTime = typeof decoded.auth_time === 'number' ? decoded.auth_time : NaN;
  if (
    !Number.isFinite(authTime) ||
    nowSeconds - authTime > BOOTSTRAP_MAX_AUTH_AGE_SECONDS ||
    authTime > nowSeconds + BOOTSTRAP_MAX_CLOCK_SKEW_SECONDS
  ) {
    throw new BootstrapError(
      'BOOTSTRAP_STALE_AUTH_SESSION',
      403,
      'Bootstrap requires a recent Google Sign-In session (authenticated within the last 15 minutes). Re-authenticate with Google and retry.'
    );
  }

  const rawName = typeof decoded.name === 'string' ? decoded.name.trim() : '';
  const displayName = (rawName.length >= 2 ? rawName : 'ALFA Super Admin').slice(0, 120);

  return { uid, email, displayName, authTime };
}

export interface FirstSuperAdminBootstrapResult {
  state: BootstrapOutcomeState;
  committed: true;
  uid: string;
  email: string;
  role: 'SUPER_ADMIN';
  status: 'ACTIVE';
  provider: 'google.com';
  projectId: string;
  databaseId: string;
  bootstrapRetired: true;
  claimsSynced: boolean;
  recoveryRequired: boolean;
  auditLogId: string;
  recoveryEndpoint?: string;
  recoveryInstructions?: readonly string[];
  claimsSyncErrorCode?: string;
}

export interface RecoverBootstrapClaimsResult {
  state: 'BOOTSTRAP_COMMITTED_CLAIMS_SYNCED';
  committed: true;
  recovered: true;
  uid: string;
  email: string;
  role: 'SUPER_ADMIN';
  status: 'ACTIVE';
  provider: 'google.com';
  projectId: string;
  databaseId: string;
  bootstrapRetired: true;
  claimsSynced: true;
  recoveryRequired: false;
  auditLogId: string;
}

export interface BootstrapAuthUserSnapshot {
  disabled: boolean;
  emailVerified: boolean;
  email?: string;
  displayName?: string;
  hasGoogleProvider: boolean;
  googleProviderEmail?: string;
}

export interface FirstSuperAdminBootstrapDeps {
  resolveServerConfig?: () => ResolvedServerFirebaseConfig;
  isIamEnabled?: () => boolean;
  firestoreDb?: Firestore;
  nowSeconds?: () => number;
  verifyAuthUser?: (uid: string) => Promise<BootstrapAuthUserSnapshot>;
  setCustomClaims?: (
    uid: string,
    claims: { role: 'SUPER_ADMIN'; accountStatus: 'ACTIVE' }
  ) => Promise<void>;
  runBootstrapTransaction?: (input: {
    uid: string;
    email: string;
    displayName: string;
    auditLogId: string;
  }) => Promise<void>;
}

function isFirestoreAlreadyExistsError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const record = err as { code?: unknown; message?: unknown };
  return (
    record.code === 6 ||
    record.code === 'already-exists' ||
    record.code === 'ALREADY_EXISTS' ||
    (typeof record.message === 'string' && record.message.includes('ALREADY_EXISTS'))
  );
}

function assertBootstrapEnvironment(deps: FirstSuperAdminBootstrapDeps, operation: string): void {
  const iamEnabled = deps.isIamEnabled ? deps.isIamEnabled() : isAdminIamEnabled();
  if (!iamEnabled) {
    throw new AdminIamUnavailableError(operation);
  }

  const serverConfig = deps.resolveServerConfig
    ? deps.resolveServerConfig()
    : resolveServerProjectConfig();

  if (
    serverConfig.clientServerProjectMismatch ||
    serverConfig.projectId !== BOOTSTRAP_TARGET_PROJECT_ID ||
    serverConfig.firestoreDatabaseId !== BOOTSTRAP_TARGET_DATABASE_ID
  ) {
    throw new BootstrapError(
      'BOOTSTRAP_PROJECT_MISMATCH',
      403,
      `First Super Admin bootstrap is restricted exclusively to project "${BOOTSTRAP_TARGET_PROJECT_ID}" and database "${BOOTSTRAP_TARGET_DATABASE_ID}" with matching client/server project configuration.`
    );
  }
}

async function verifyAuthoritativeBootstrapAuthRecord(
  identity: ValidatedBootstrapIdentity,
  deps: FirstSuperAdminBootstrapDeps
): Promise<BootstrapAuthUserSnapshot> {
  const verifyAuthUser: (uid: string) => Promise<BootstrapAuthUserSnapshot> =
    deps.verifyAuthUser ??
    (async (uid: string) => {
      const adminApp = getFirebaseAdminApp(BOOTSTRAP_TARGET_PROJECT_ID);
      if (!adminApp) {
        throw new Error('FIREBASE_NOT_CONFIGURED');
      }
      const record = await getAuth(adminApp).getUser(uid);
      const googleProviderEntry = record.providerData.find(
        (p) => p.providerId === BOOTSTRAP_REQUIRED_PROVIDER
      );
      return {
        disabled: record.disabled === true,
        emailVerified: record.emailVerified === true,
        email: record.email,
        displayName: record.displayName,
        hasGoogleProvider: Boolean(googleProviderEntry),
        googleProviderEmail: googleProviderEntry?.email,
      };
    });

  let authUser: BootstrapAuthUserSnapshot;
  try {
    authUser = await verifyAuthUser(identity.uid);
  } catch (err) {
    if (isFirebaseAuthIamError(err)) {
      throw new AdminIamUnavailableError('verifyAuthoritativeBootstrapAuthRecord');
    }
    throw err;
  }

  if (authUser.disabled) {
    throw new BootstrapError(
      'BOOTSTRAP_ACCOUNT_DISABLED',
      403,
      'Disabled accounts cannot complete Super Admin bootstrap.'
    );
  }
  if (!authUser.emailVerified || normalizeEmail(authUser.email) !== identity.email) {
    throw new BootstrapError(
      'BOOTSTRAP_EMAIL_UNVERIFIED',
      403,
      'Authoritative Firebase Auth record does not confirm a verified bootstrap email.'
    );
  }
  if (
    !authUser.hasGoogleProvider ||
    (authUser.googleProviderEmail !== undefined &&
      normalizeEmail(authUser.googleProviderEmail) !== identity.email)
  ) {
    throw new BootstrapError(
      'BOOTSTRAP_PROVIDER_NOT_ALLOWED',
      403,
      'Authoritative Firebase Auth record does not confirm a Google provider matching the verified bootstrap email.'
    );
  }

  return authUser;
}

const CLAIMS_PENDING_RECOVERY_INSTRUCTIONS = [
  'The Firestore Super Admin profile (/users/{uid}), permanent retirement marker (/complianceSettings/bootstrap), and audit log were committed atomically and MUST NOT be deleted or rolled back.',
  'Confirm the backend runtime service account holds roles/firebaseauth.admin on project alfa-research.',
  `Re-authenticate or use a fresh Google Sign-In ID token (auth_time <= 15 minutes) for the verified Super Admin account and call POST ${BOOTSTRAP_RECOVERY_ENDPOINT} with an empty {} body.`,
  'After receiving BOOTSTRAP_COMMITTED_CLAIMS_SYNCED, refresh the client session token via getIdToken(true).',
] as const;

export interface SuperAdminBootstrapService {
  bootstrapFirstSuperAdmin: (
    decoded: DecodedIdToken,
    deps?: FirstSuperAdminBootstrapDeps
  ) => Promise<FirstSuperAdminBootstrapResult>;
  recoverBootstrapClaims: (
    decoded: DecodedIdToken,
    deps?: FirstSuperAdminBootstrapDeps
  ) => Promise<RecoverBootstrapClaimsResult>;
}

/**
 * Factory creating an isolated bootstrap service instance with its own per-process lock.
 * Multi-instance concurrency safety is enforced authoritatively by Cloud Firestore ACID
 * transactions (`tx.create` on `/complianceSettings/bootstrap` + `/users/{uid}`).
 */
export function createSuperAdminBootstrapService(): SuperAdminBootstrapService {
  let bootstrapExecutionInFlight = false;

  async function bootstrapFirstSuperAdmin(
    decoded: DecodedIdToken,
    deps: FirstSuperAdminBootstrapDeps = {}
  ): Promise<FirstSuperAdminBootstrapResult> {
    assertBootstrapEnvironment(deps, 'bootstrapFirstSuperAdminAsAdmin');

    const nowSec = deps.nowSeconds ? deps.nowSeconds() : Math.floor(Date.now() / 1000);
    const identity = validateBootstrapTokenClaims(decoded, BOOTSTRAP_TARGET_PROJECT_ID, nowSec);

    if (bootstrapExecutionInFlight) {
      logBootstrapSecurityEvent('warn', 'bootstrap_concurrent_rejected', {
        uid: identity.uid,
        errorCode: 'BOOTSTRAP_CONCURRENT_REQUEST',
      });
      throw new BootstrapError(
        'BOOTSTRAP_CONCURRENT_REQUEST',
        409,
        'A bootstrap operation is already in progress on this instance. Concurrent bootstrap attempts are denied.'
      );
    }

    bootstrapExecutionInFlight = true;
    try {
      const authUser = await verifyAuthoritativeBootstrapAuthRecord(identity, deps);
      const cleanAuthName = (authUser.displayName ?? '').trim();
      const finalDisplayName = (
        cleanAuthName.length >= 2 ? cleanAuthName : identity.displayName
      ).slice(0, 120);

      const auditLogId = `AUD-${Date.now().toString(36).toUpperCase()}-${crypto
        .randomBytes(4)
        .toString('hex')
        .toUpperCase()}`;

      const getDb = (): Firestore =>
        deps.firestoreDb ?? getAdminFirestore('bootstrapFirstSuperAdminAsAdmin');

      const runBootstrapTransaction =
        deps.runBootstrapTransaction ??
        (async (input: {
          uid: string;
          email: string;
          displayName: string;
          auditLogId: string;
        }) => {
          const db = getDb();
          const userRef = db.collection('users').doc(input.uid);
          const bootstrapRef = db.collection('complianceSettings').doc('bootstrap');
          const auditRef = db.collection('auditLogs').doc(input.auditLogId);
          const existingSuperAdminsQuery = db
            .collection('users')
            .where('role', '==', 'SUPER_ADMIN')
            .limit(1);

          try {
            await db.runTransaction(async (tx) => {
              const [bootstrapSnap, userSnap, superAdminsSnap] = await Promise.all([
                tx.get(bootstrapRef),
                tx.get(userRef),
                tx.get(existingSuperAdminsQuery),
              ]);

              if (bootstrapSnap.exists) {
                throw new BootstrapError(
                  'BOOTSTRAP_ALREADY_RETIRED',
                  409,
                  'Super Admin bootstrap has already been permanently retired.'
                );
              }

              if (userSnap.exists) {
                throw new BootstrapError(
                  'BOOTSTRAP_PROFILE_ALREADY_EXISTS',
                  409,
                  'A user profile already exists for this UID; one-time bootstrap is denied.'
                );
              }

              if (!superAdminsSnap.empty) {
                throw new BootstrapError(
                  'BOOTSTRAP_SUPER_ADMIN_EXISTS',
                  409,
                  'A Super Admin account already exists; initial bootstrap is permanently blocked.'
                );
              }

              tx.create(userRef, {
                uid: input.uid,
                email: input.email,
                displayName: input.displayName,
                role: 'SUPER_ADMIN',
                status: 'ACTIVE',
                emailVerified: true,
                termsAccepted: true,
                createdAt: FieldValue.serverTimestamp(),
                updatedAt: FieldValue.serverTimestamp(),
              });

              tx.create(bootstrapRef, {
                retired: true,
                establishedSuperAdminUid: input.uid,
                establishedSuperAdminEmail: input.email,
                provider: BOOTSTRAP_REQUIRED_PROVIDER,
                retiredByUid: input.uid,
                retiredAt: FieldValue.serverTimestamp(),
              });

              tx.create(auditRef, {
                eventType: 'USER_ROLE_CHANGED',
                actorUid: input.uid,
                actorRole: 'SUPER_ADMIN',
                targetCollection: 'users',
                targetId: input.uid,
                actionResult: 'SUCCESS',
                summary:
                  'One-time first Super Admin bootstrap committed via Google Sign-In; bootstrap permanently retired.',
                createdAt: FieldValue.serverTimestamp(),
              });
            });
          } catch (err) {
            if (err instanceof BootstrapError) {
              throw err;
            }
            if (isFirestoreAlreadyExistsError(err)) {
              throw new BootstrapError(
                'BOOTSTRAP_ALREADY_RETIRED',
                409,
                'Concurrent bootstrap conflict detected; bootstrap is already completed or retired.'
              );
            }
            throw err;
          }
        });

      // Phase 1: Atomic Firestore commit (pre-commit errors throw and leave zero changes)
      await runBootstrapTransaction({
        uid: identity.uid,
        email: identity.email,
        displayName: finalDisplayName,
        auditLogId,
      });

      // Phase 2: Post-commit Auth custom claims sync (separated from pre-commit failures).
      // NEVER delete or roll back the committed Firestore Super Admin profile if Auth fails.
      const setCustomClaims =
        deps.setCustomClaims ??
        (async (uid: string, claims: { role: 'SUPER_ADMIN'; accountStatus: 'ACTIVE' }) => {
          const adminApp = getFirebaseAdminApp(BOOTSTRAP_TARGET_PROJECT_ID);
          if (!adminApp) {
            throw new Error('FIREBASE_NOT_CONFIGURED');
          }
          await getAuth(adminApp).setCustomUserClaims(uid, claims);
        });

      try {
        await setCustomClaims(identity.uid, {
          role: 'SUPER_ADMIN',
          accountStatus: 'ACTIVE',
        });
      } catch (claimsErr) {
        const isIamError = isFirebaseAuthIamError(claimsErr);
        const claimsSyncErrorCode = isIamError
          ? 'ADMIN_IAM_UNAVAILABLE'
          : 'AUTH_CUSTOM_CLAIMS_SYNC_FAILED';

        logBootstrapSecurityEvent('warn', 'bootstrap_committed_claims_pending', {
          uid: identity.uid,
          auditLogId,
          claimsSyncErrorCode,
          isIamError,
        });

        // Best-effort immutable audit note recording pending claims sync without altering committed state
        if (!deps.runBootstrapTransaction) {
          try {
            const db = getDb();
            const pendingAuditId = `AUD-${Date.now().toString(36).toUpperCase()}-${crypto
              .randomBytes(4)
              .toString('hex')
              .toUpperCase()}`;
            await db.collection('auditLogs').doc(pendingAuditId).create({
              eventType: 'USER_ROLE_CHANGED',
              actorUid: identity.uid,
              actorRole: 'SUPER_ADMIN',
              targetCollection: 'users',
              targetId: identity.uid,
              actionResult: 'FAILURE',
              summary: `Bootstrap committed Firestore profile and retirement marker (audit=${auditLogId}), but Auth custom-claims sync failed (${claimsSyncErrorCode}); idempotent recovery required.`,
              createdAt: FieldValue.serverTimestamp(),
            });
          } catch {
            // Never mask the committed state if the secondary audit note cannot be written
          }
        }

        return {
          state: 'BOOTSTRAP_COMMITTED_CLAIMS_PENDING',
          committed: true,
          uid: identity.uid,
          email: identity.email,
          role: 'SUPER_ADMIN',
          status: 'ACTIVE',
          provider: BOOTSTRAP_REQUIRED_PROVIDER,
          projectId: BOOTSTRAP_TARGET_PROJECT_ID,
          databaseId: BOOTSTRAP_TARGET_DATABASE_ID,
          bootstrapRetired: true,
          claimsSynced: false,
          recoveryRequired: true,
          auditLogId,
          recoveryEndpoint: `POST ${BOOTSTRAP_RECOVERY_ENDPOINT}`,
          recoveryInstructions: CLAIMS_PENDING_RECOVERY_INSTRUCTIONS,
          claimsSyncErrorCode,
        };
      }

      logBootstrapSecurityEvent('info', 'bootstrap_committed_claims_synced', {
        uid: identity.uid,
        auditLogId,
        projectId: BOOTSTRAP_TARGET_PROJECT_ID,
        databaseId: BOOTSTRAP_TARGET_DATABASE_ID,
      });

      return {
        state: 'BOOTSTRAP_COMMITTED_CLAIMS_SYNCED',
        committed: true,
        uid: identity.uid,
        email: identity.email,
        role: 'SUPER_ADMIN',
        status: 'ACTIVE',
        provider: BOOTSTRAP_REQUIRED_PROVIDER,
        projectId: BOOTSTRAP_TARGET_PROJECT_ID,
        databaseId: BOOTSTRAP_TARGET_DATABASE_ID,
        bootstrapRetired: true,
        claimsSynced: true,
        recoveryRequired: false,
        auditLogId,
      };
    } finally {
      bootstrapExecutionInFlight = false;
    }
  }

  /**
   * Secure, idempotent post-commit custom-claims recovery for the bootstrapped Super Admin.
   *
   * Security guarantees:
   * - Never creates a user profile, never creates another Super Admin, never self-promotes.
   * - Requires exact project/database (`alfa-research` / `(default)`), Google Sign-In,
   *   verified email match, fresh `auth_time` (<= 15m), authoritative ACTIVE SUPER_ADMIN
   *   `/users/{uid}` document, AND permanent `/complianceSettings/bootstrap` retirement marker
   *   matching this UID.
   * - Safe to retry after transient Auth failures; writes an immutable recovery audit event.
   */
  async function recoverBootstrapClaims(
    decoded: DecodedIdToken,
    deps: FirstSuperAdminBootstrapDeps = {}
  ): Promise<RecoverBootstrapClaimsResult> {
    assertBootstrapEnvironment(deps, 'recoverBootstrapSuperAdminClaimsAsAdmin');

    const nowSec = deps.nowSeconds ? deps.nowSeconds() : Math.floor(Date.now() / 1000);
    const identity = validateBootstrapTokenClaims(decoded, BOOTSTRAP_TARGET_PROJECT_ID, nowSec);
    await verifyAuthoritativeBootstrapAuthRecord(identity, deps);

    const db = deps.firestoreDb ?? getAdminFirestore('recoverBootstrapSuperAdminClaimsAsAdmin');
    const [bootstrapSnap, userSnap] = await Promise.all([
      db.collection('complianceSettings').doc('bootstrap').get(),
      db.collection('users').doc(identity.uid).get(),
    ]);

    if (!bootstrapSnap.exists) {
      throw new BootstrapError(
        'BOOTSTRAP_NOT_COMMITTED',
        409,
        'Initial Super Admin bootstrap has not been committed yet. Claims recovery cannot run before bootstrap commits.'
      );
    }

    const bootstrapData = bootstrapSnap.data() as {
      retired?: unknown;
      establishedSuperAdminUid?: unknown;
    };
    if (bootstrapData?.retired !== true) {
      throw new BootstrapError(
        'BOOTSTRAP_RECOVERY_FORBIDDEN',
        403,
        'Bootstrap retirement marker is malformed; claims recovery refused (fail-closed).'
      );
    }

    if (
      typeof bootstrapData.establishedSuperAdminUid === 'string' &&
      bootstrapData.establishedSuperAdminUid !== identity.uid
    ) {
      throw new BootstrapError(
        'BOOTSTRAP_RECOVERY_FORBIDDEN',
        403,
        'Authenticated UID does not match the permanently recorded bootstrapped Super Admin UID.'
      );
    }

    if (!userSnap.exists) {
      throw new BootstrapError(
        'BOOTSTRAP_RECOVERY_FORBIDDEN',
        403,
        'Authoritative Firestore user profile does not exist; claims recovery never creates profiles.'
      );
    }

    const userData = userSnap.data() as {
      role?: unknown;
      status?: unknown;
      email?: unknown;
    };
    if (
      userData.role !== 'SUPER_ADMIN' ||
      userData.status !== 'ACTIVE' ||
      normalizeEmail(typeof userData.email === 'string' ? userData.email : '') !== identity.email
    ) {
      throw new BootstrapError(
        'BOOTSTRAP_RECOVERY_FORBIDDEN',
        403,
        'Authoritative Firestore profile must be ACTIVE SUPER_ADMIN matching the verified bootstrap email.'
      );
    }

    const setCustomClaims =
      deps.setCustomClaims ??
      (async (uid: string, claims: { role: 'SUPER_ADMIN'; accountStatus: 'ACTIVE' }) => {
        const adminApp = getFirebaseAdminApp(BOOTSTRAP_TARGET_PROJECT_ID);
        if (!adminApp) {
          throw new Error('FIREBASE_NOT_CONFIGURED');
        }
        await getAuth(adminApp).setCustomUserClaims(uid, claims);
      });

    try {
      await setCustomClaims(identity.uid, {
        role: 'SUPER_ADMIN',
        accountStatus: 'ACTIVE',
      });
    } catch (claimsErr) {
      if (isFirebaseAuthIamError(claimsErr)) {
        logBootstrapSecurityEvent('warn', 'bootstrap_claims_recovery_iam_unavailable', {
          uid: identity.uid,
        });
        throw new AdminIamUnavailableError('recoverBootstrapSuperAdminClaimsAsAdmin');
      }
      logBootstrapSecurityEvent('warn', 'bootstrap_claims_recovery_failed', {
        uid: identity.uid,
      });
      throw new BootstrapError(
        'BOOTSTRAP_CLAIMS_RECOVERY_FAILED',
        500,
        'Unable to synchronize Firebase Auth custom claims during recovery. Firestore state remains intact; safe to retry.'
      );
    }

    const recoveryAuditLogId = `AUD-${Date.now().toString(36).toUpperCase()}-${crypto
      .randomBytes(4)
      .toString('hex')
      .toUpperCase()}`;

    await db.collection('auditLogs').doc(recoveryAuditLogId).create({
      eventType: 'USER_ROLE_CHANGED',
      actorUid: identity.uid,
      actorRole: 'SUPER_ADMIN',
      targetCollection: 'users',
      targetId: identity.uid,
      actionResult: 'SUCCESS',
      summary:
        'Idempotent Super Admin bootstrap custom-claims recovery synchronized Auth claims (role=SUPER_ADMIN, accountStatus=ACTIVE).',
      createdAt: FieldValue.serverTimestamp(),
    });

    logBootstrapSecurityEvent('info', 'bootstrap_claims_recovery_synced', {
      uid: identity.uid,
      auditLogId: recoveryAuditLogId,
    });

    return {
      state: 'BOOTSTRAP_COMMITTED_CLAIMS_SYNCED',
      committed: true,
      recovered: true,
      uid: identity.uid,
      email: identity.email,
      role: 'SUPER_ADMIN',
      status: 'ACTIVE',
      provider: BOOTSTRAP_REQUIRED_PROVIDER,
      projectId: BOOTSTRAP_TARGET_PROJECT_ID,
      databaseId: BOOTSTRAP_TARGET_DATABASE_ID,
      bootstrapRetired: true,
      claimsSynced: true,
      recoveryRequired: false,
      auditLogId: recoveryAuditLogId,
    };
  }

  return {
    bootstrapFirstSuperAdmin,
    recoverBootstrapClaims,
  };
}

const defaultBootstrapService = createSuperAdminBootstrapService();

/**
 * Dedicated one-time, atomic server-side Super Admin bootstrap for `alfa-research` `(default)`.
 */
export async function bootstrapFirstSuperAdminAsAdmin(
  decoded: DecodedIdToken,
  deps: FirstSuperAdminBootstrapDeps = {}
): Promise<FirstSuperAdminBootstrapResult> {
  return defaultBootstrapService.bootstrapFirstSuperAdmin(decoded, deps);
}

/**
 * Idempotent post-commit Auth custom-claims recovery for the bootstrapped Super Admin.
 */
export async function recoverBootstrapSuperAdminClaimsAsAdmin(
  decoded: DecodedIdToken,
  deps: FirstSuperAdminBootstrapDeps = {}
): Promise<RecoverBootstrapClaimsResult> {
  return defaultBootstrapService.recoverBootstrapClaims(decoded, deps);
}
