/**
 * ALFA RESEARCH — Phase 2H.2 Real Firestore Emulator Transaction & Concurrency Tests
 *
 * Executes the REAL production `db.runTransaction` implementation inside
 * `createSuperAdminBootstrapService()` and `syncUserRoleAndStatusAsAdmin()` directly
 * against the local Firebase Firestore Emulator (`127.0.0.1:8181`, isolated project
 * `alfa-research-rules-test`).
 *
 * CRITICAL ISOLATION GUARANTEES:
 * - Refuses to execute unless `FIRESTORE_EMULATOR_HOST` points strictly to localhost/127.0.0.1.
 * - Uses ONLY isolated test project ID `alfa-research-rules-test`.
 * - NEVER connects to live `omega-safeguard-r2sm5` or `alfa-research`.
 * - NEVER mocks `runBootstrapTransaction`.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { deleteApp, initializeApp, type App } from 'firebase-admin/app';
import { FieldValue, getFirestore, type Firestore } from 'firebase-admin/firestore';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { BOOTSTRAPPED_SUPER_ADMIN_EMAIL } from '../src/config/rbac';
import {
  AdminIamUnavailableError,
  BOOTSTRAP_RECOVERY_ENDPOINT,
  BOOTSTRAP_TARGET_DATABASE_ID,
  BOOTSTRAP_TARGET_PROJECT_ID,
  BootstrapError,
  createSuperAdminBootstrapService,
  syncUserRoleAndStatusAsAdmin,
  type FirstSuperAdminBootstrapDeps,
} from '../src/lib/firebaseAdmin';

const EMULATOR_TEST_PROJECT_ID = 'alfa-research-rules-test';
const ALLOWED_EMULATOR_HOSTS = new Set(['127.0.0.1:8181', 'localhost:8181']);

function assertLocalEmulatorIsolation(): string {
  const host = (process.env.FIRESTORE_EMULATOR_HOST ?? '').trim();
  if (!ALLOWED_EMULATOR_HOSTS.has(host)) {
    throw new Error(
      `SAFETY ABORT: FIRESTORE_EMULATOR_HOST must be 127.0.0.1:8181 or localhost:8181 (got "${host}"). Refusing to risk contacting live Firestore.`
    );
  }
  const gcloudProject = (process.env.GCLOUD_PROJECT ?? '').trim();
  if (gcloudProject && gcloudProject !== EMULATOR_TEST_PROJECT_ID) {
    throw new Error(
      `SAFETY ABORT: GCLOUD_PROJECT must be "${EMULATOR_TEST_PROJECT_ID}" (got "${gcloudProject}").`
    );
  }
  return host;
}

async function clearEmulatorDatabase(host: string): Promise<void> {
  const res = await fetch(
    `http://${host}/emulator/v1/projects/${EMULATOR_TEST_PROJECT_ID}/databases/(default)/documents`,
    { method: 'DELETE' }
  );
  if (!res.ok) {
    throw new Error(`Failed to clear Firestore Emulator database: HTTP ${res.status}`);
  }
}

function makeAlfaToken(
  overrides: Partial<DecodedIdToken> & {
    uid?: string;
    email?: string;
    signInProvider?: string;
    projectId?: string;
    name?: string;
  } = {}
): DecodedIdToken {
  const projectId = overrides.projectId ?? BOOTSTRAP_TARGET_PROJECT_ID;
  const signInProvider = overrides.signInProvider ?? 'google.com';
  const now = Math.floor(Date.now() / 1000);
  const uid = overrides.uid ?? 'uid-saurav-emulator';
  return {
    aud: projectId,
    auth_time: now,
    exp: now + 3600,
    firebase: { identities: {}, sign_in_provider: signInProvider },
    iat: now,
    iss: `https://securetoken.google.com/${projectId}`,
    sub: uid,
    uid,
    email: overrides.email ?? BOOTSTRAPPED_SUPER_ADMIN_EMAIL,
    email_verified: overrides.email_verified ?? true,
    name: overrides.name ?? 'Saurav Founder',
    ...overrides,
  } as DecodedIdToken;
}

describe('Phase 2H.2 — Real Production Firestore Emulator Bootstrap Transactions & Concurrency', () => {
  let emulatorHost: string;
  let emulatorApp: App;
  let db: Firestore;

  beforeAll(() => {
    emulatorHost = assertLocalEmulatorIsolation();
    emulatorApp = initializeApp(
      { projectId: EMULATOR_TEST_PROJECT_ID },
      'alfa-phase-2h2-bootstrap-emulator'
    );
    db = getFirestore(emulatorApp);
  });

  beforeEach(async () => {
    await clearEmulatorDatabase(emulatorHost);
  });

  afterAll(async () => {
    if (emulatorHost) {
      await clearEmulatorDatabase(emulatorHost).catch(() => undefined);
    }
    if (emulatorApp) {
      await deleteApp(emulatorApp).catch(() => undefined);
    }
  });

  function buildRealTransactionDeps(
    overrides: Partial<FirstSuperAdminBootstrapDeps> = {}
  ): FirstSuperAdminBootstrapDeps {
    // IMPORTANT: `runBootstrapTransaction` is intentionally NEVER provided here so
    // the real production `db.runTransaction(...)` path executes against Firestore Emulator.
    return {
      isIamEnabled: () => true,
      resolveServerConfig: () => ({
        projectId: BOOTSTRAP_TARGET_PROJECT_ID,
        effectiveClientProjectId: BOOTSTRAP_TARGET_PROJECT_ID,
        firestoreDatabaseId: BOOTSTRAP_TARGET_DATABASE_ID,
        configSource: 'environment',
        clientServerProjectMismatch: false,
      }),
      firestoreDb: db,
      verifyAuthUser: async () => ({
        disabled: false,
        emailVerified: true,
        email: BOOTSTRAPPED_SUPER_ADMIN_EMAIL,
        displayName: 'Saurav Founder',
        hasGoogleProvider: true,
        googleProviderEmail: BOOTSTRAPPED_SUPER_ADMIN_EMAIL,
      }),
      setCustomClaims: async () => undefined,
      ...overrides,
    };
  }

  it('1. executes real production Firestore transaction to atomically create user profile, permanent retirement marker, audit log, and custom claims', async () => {
    const claimsSet = new Map<string, { role: string; accountStatus: string }>();
    const svc = createSuperAdminBootstrapService();

    const result = await svc.bootstrapFirstSuperAdmin(
      makeAlfaToken(),
      buildRealTransactionDeps({
        setCustomClaims: async (uid, claims) => {
          claimsSet.set(uid, claims);
        },
      })
    );

    expect(result.state).toBe('BOOTSTRAP_COMMITTED_CLAIMS_SYNCED');
    expect(result.committed).toBe(true);
    expect(result.claimsSynced).toBe(true);
    expect(result.recoveryRequired).toBe(false);
    expect(result.bootstrapRetired).toBe(true);
    expect(result.role).toBe('SUPER_ADMIN');
    expect(result.status).toBe('ACTIVE');

    // Verify real persisted Firestore documents in the Emulator
    const userSnap = await db.collection('users').doc('uid-saurav-emulator').get();
    expect(userSnap.exists).toBe(true);
    expect(userSnap.data()).toMatchObject({
      uid: 'uid-saurav-emulator',
      email: BOOTSTRAPPED_SUPER_ADMIN_EMAIL,
      role: 'SUPER_ADMIN',
      status: 'ACTIVE',
      emailVerified: true,
      termsAccepted: true,
    });

    const bootstrapSnap = await db.collection('complianceSettings').doc('bootstrap').get();
    expect(bootstrapSnap.exists).toBe(true);
    expect(bootstrapSnap.data()).toMatchObject({
      retired: true,
      establishedSuperAdminUid: 'uid-saurav-emulator',
      establishedSuperAdminEmail: BOOTSTRAPPED_SUPER_ADMIN_EMAIL,
      provider: 'google.com',
      retiredByUid: 'uid-saurav-emulator',
    });

    const auditSnap = await db.collection('auditLogs').doc(result.auditLogId).get();
    expect(auditSnap.exists).toBe(true);
    expect(auditSnap.data()).toMatchObject({
      eventType: 'USER_ROLE_CHANGED',
      actorUid: 'uid-saurav-emulator',
      actorRole: 'SUPER_ADMIN',
      targetCollection: 'users',
      targetId: 'uid-saurav-emulator',
      actionResult: 'SUCCESS',
    });

    expect(claimsSet.get('uid-saurav-emulator')).toEqual({
      role: 'SUPER_ADMIN',
      accountStatus: 'ACTIVE',
    });
  });

  it('2. fails closed with 409 BOOTSTRAP_ALREADY_RETIRED when retirement marker exists (both valid and malformed docs)', async () => {
    const svc = createSuperAdminBootstrapService();

    // 2a. Valid retirement marker
    await db.collection('complianceSettings').doc('bootstrap').set({
      retired: true,
      establishedSuperAdminUid: 'uid-prior-founder',
      retiredAt: FieldValue.serverTimestamp(),
    });

    await expect(
      svc.bootstrapFirstSuperAdmin(makeAlfaToken(), buildRealTransactionDeps())
    ).rejects.toMatchObject({
      code: 'BOOTSTRAP_ALREADY_RETIRED',
      httpStatus: 409,
    });
    expect((await db.collection('users').get()).size).toBe(0);

    // 2b. Malformed retirement marker (missing `retired: true`) MUST STILL fail closed (M-5)
    await db.collection('complianceSettings').doc('bootstrap').set({
      note: 'malformed-marker-without-retired-boolean',
    });

    await expect(
      svc.bootstrapFirstSuperAdmin(makeAlfaToken(), buildRealTransactionDeps())
    ).rejects.toMatchObject({
      code: 'BOOTSTRAP_ALREADY_RETIRED',
      httpStatus: 409,
    });
    expect((await db.collection('users').get()).size).toBe(0);
  });

  it('3. fails closed with 409 BOOTSTRAP_PROFILE_ALREADY_EXISTS when target UID already has a profile', async () => {
    await db.collection('users').doc('uid-saurav-emulator').set({
      uid: 'uid-saurav-emulator',
      email: BOOTSTRAPPED_SUPER_ADMIN_EMAIL,
      displayName: 'Preexisting Member',
      role: 'MEMBER',
      status: 'ACTIVE',
      emailVerified: true,
      termsAccepted: true,
    });

    const svc = createSuperAdminBootstrapService();
    await expect(
      svc.bootstrapFirstSuperAdmin(makeAlfaToken(), buildRealTransactionDeps())
    ).rejects.toMatchObject({
      code: 'BOOTSTRAP_PROFILE_ALREADY_EXISTS',
      httpStatus: 409,
    });

    // Existing MEMBER profile MUST remain untouched and no retirement marker written
    const userSnap = await db.collection('users').doc('uid-saurav-emulator').get();
    expect(userSnap.data()?.role).toBe('MEMBER');
    expect((await db.collection('complianceSettings').doc('bootstrap').get()).exists).toBe(false);
  });

  it('4. fails closed with 409 BOOTSTRAP_SUPER_ADMIN_EXISTS when another Super Admin already exists', async () => {
    await db.collection('users').doc('uid-other-super-admin').set({
      uid: 'uid-other-super-admin',
      email: 'established@alfaresearch.in',
      displayName: 'Existing Super Admin',
      role: 'SUPER_ADMIN',
      status: 'ACTIVE',
      emailVerified: true,
      termsAccepted: true,
    });

    const svc = createSuperAdminBootstrapService();
    await expect(
      svc.bootstrapFirstSuperAdmin(makeAlfaToken(), buildRealTransactionDeps())
    ).rejects.toMatchObject({
      code: 'BOOTSTRAP_SUPER_ADMIN_EXISTS',
      httpStatus: 409,
    });

    expect((await db.collection('users').doc('uid-saurav-emulator').get()).exists).toBe(false);
    expect((await db.collection('complianceSettings').doc('bootstrap').get()).exists).toBe(false);
  });

  it('5. multi-instance concurrency: two simultaneous requests across two independent service instances result in strictly 1 commit and 1 409 denial', async () => {
    // Two completely independent service instances (simulating two separate Node.js server processes
    // with independent in-process mutexes) racing directly against the real Firestore Emulator ACID transaction.
    const instanceA = createSuperAdminBootstrapService();
    const instanceB = createSuperAdminBootstrapService();

    const claimsCalls: string[] = [];
    const deps = buildRealTransactionDeps({
      setCustomClaims: async (uid) => {
        claimsCalls.push(uid);
      },
    });

    const [outcomeA, outcomeB] = await Promise.allSettled([
      instanceA.bootstrapFirstSuperAdmin(makeAlfaToken({ uid: 'uid-race-a' }), deps),
      instanceB.bootstrapFirstSuperAdmin(makeAlfaToken({ uid: 'uid-race-b' }), deps),
    ]);

    const fulfilled = [outcomeA, outcomeB].filter((o) => o.status === 'fulfilled');
    const rejected = [outcomeA, outcomeB].filter((o) => o.status === 'rejected');

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    const winner = (fulfilled[0] as PromiseFulfilledResult<Awaited<ReturnType<typeof instanceA.bootstrapFirstSuperAdmin>>>).value;
    const loserErr = (rejected[0] as PromiseRejectedResult).reason;

    expect(winner.state).toBe('BOOTSTRAP_COMMITTED_CLAIMS_SYNCED');
    expect(loserErr).toBeInstanceOf(BootstrapError);
    expect((loserErr as BootstrapError).httpStatus).toBe(409);
    expect(['BOOTSTRAP_ALREADY_RETIRED', 'BOOTSTRAP_SUPER_ADMIN_EXISTS']).toContain(
      (loserErr as BootstrapError).code
    );

    // Real Firestore state verification: strictly 1 user, 1 retirement marker, 1 audit log, 1 claims write
    const usersSnap = await db.collection('users').get();
    expect(usersSnap.size).toBe(1);
    expect(usersSnap.docs[0].id).toBe(winner.uid);

    const bootstrapSnap = await db.collection('complianceSettings').doc('bootstrap').get();
    expect(bootstrapSnap.exists).toBe(true);
    expect(bootstrapSnap.data()?.establishedSuperAdminUid).toBe(winner.uid);

    const auditsSnap = await db.collection('auditLogs').get();
    expect(auditsSnap.size).toBe(1);
    expect(claimsCalls).toEqual([winner.uid]);
  });

  it('6. maps direct Firestore ALREADY_EXISTS (code 6) write conflict to 409 BOOTSTRAP_ALREADY_RETIRED', async () => {
    const svc = createSuperAdminBootstrapService();
    const conflictError = Object.assign(new Error('6 ALREADY_EXISTS: Document already exists'), {
      code: 6,
    });

    // Proxy the real db so `runTransaction` throws a raw Firestore code-6 ALREADY_EXISTS error
    const conflictDb = new Proxy(db, {
      get(target, prop, receiver) {
        if (prop === 'runTransaction') {
          return async () => {
            throw conflictError;
          };
        }
        const val = Reflect.get(target, prop, receiver);
        return typeof val === 'function' ? val.bind(target) : val;
      },
    }) as Firestore;

    await expect(
      svc.bootstrapFirstSuperAdmin(
        makeAlfaToken(),
        buildRealTransactionDeps({ firestoreDb: conflictDb })
      )
    ).rejects.toMatchObject({
      code: 'BOOTSTRAP_ALREADY_RETIRED',
      httpStatus: 409,
    });
  });

  it('7. post-commit setCustomUserClaims() failure returns BOOTSTRAP_COMMITTED_CLAIMS_PENDING without rolling back Firestore and records failure audit note', async () => {
    const svc = createSuperAdminBootstrapService();

    const result = await svc.bootstrapFirstSuperAdmin(
      makeAlfaToken(),
      buildRealTransactionDeps({
        setCustomClaims: async () => {
          const err = new Error('IAM_PERMISSION_DENIED') as Error & { code: string };
          err.code = 'auth/insufficient-permission';
          throw err;
        },
      })
    );

    expect(result.state).toBe('BOOTSTRAP_COMMITTED_CLAIMS_PENDING');
    expect(result.committed).toBe(true);
    expect(result.claimsSynced).toBe(false);
    expect(result.recoveryRequired).toBe(true);
    expect(result.bootstrapRetired).toBe(true);
    expect(result.recoveryEndpoint).toBe(`POST ${BOOTSTRAP_RECOVERY_ENDPOINT}`);
    expect(result.claimsSyncErrorCode).toBe('ADMIN_IAM_UNAVAILABLE');
    expect(result.recoveryInstructions?.length).toBeGreaterThanOrEqual(3);

    // Firestore profile and permanent retirement marker MUST remain intact (never rolled back)
    const userSnap = await db.collection('users').doc('uid-saurav-emulator').get();
    expect(userSnap.exists).toBe(true);
    expect(userSnap.data()?.role).toBe('SUPER_ADMIN');
    expect(userSnap.data()?.status).toBe('ACTIVE');

    const bootstrapSnap = await db.collection('complianceSettings').doc('bootstrap').get();
    expect(bootstrapSnap.exists).toBe(true);
    expect(bootstrapSnap.data()?.retired).toBe(true);

    // Two immutable audit logs: original commit SUCCESS + claims sync FAILURE note
    const auditsSnap = await db.collection('auditLogs').get();
    expect(auditsSnap.size).toBe(2);
    const results = auditsSnap.docs.map((d) => d.data().actionResult).sort();
    expect(results).toEqual(['FAILURE', 'SUCCESS']);
  });

  it('8. idempotent claims recovery rejects pre-commit, malformed marker, mismatched/suspended accounts, and succeeds repeatedly after commit', async () => {
    const svc = createSuperAdminBootstrapService();
    const token = makeAlfaToken();

    // 8a. Pre-commit recovery MUST fail closed with 409 BOOTSTRAP_NOT_COMMITTED
    await expect(
      svc.recoverBootstrapClaims(token, buildRealTransactionDeps())
    ).rejects.toMatchObject({
      code: 'BOOTSTRAP_NOT_COMMITTED',
      httpStatus: 409,
    });

    // 8b. Commit bootstrap with failing claims sync
    const pendingResult = await svc.bootstrapFirstSuperAdmin(
      token,
      buildRealTransactionDeps({
        setCustomClaims: async () => {
          throw new Error('AUTH_NETWORK_TIMEOUT');
        },
      })
    );
    expect(pendingResult.state).toBe('BOOTSTRAP_COMMITTED_CLAIMS_PENDING');

    // 8c. Different UID attempting recovery MUST fail closed with 403 BOOTSTRAP_RECOVERY_FORBIDDEN
    await expect(
      svc.recoverBootstrapClaims(
        makeAlfaToken({ uid: 'uid-impostor-other' }),
        buildRealTransactionDeps()
      )
    ).rejects.toMatchObject({
      code: 'BOOTSTRAP_RECOVERY_FORBIDDEN',
      httpStatus: 403,
    });

    // 8d. Auth IAM error during recovery throws AdminIamUnavailableError (503) without corrupting Firestore
    await expect(
      svc.recoverBootstrapClaims(
        token,
        buildRealTransactionDeps({
          setCustomClaims: async () => {
            const err = new Error('IAM_DENIED') as Error & { code: string };
            err.code = 'auth/insufficient-permission';
            throw err;
          },
        })
      )
    ).rejects.toBeInstanceOf(AdminIamUnavailableError);

    // 8e. Successful recovery syncs claims and writes immutable audit log
    const syncedClaims: Array<{ uid: string; role: string; accountStatus: string }> = [];
    const recovery1 = await svc.recoverBootstrapClaims(
      token,
      buildRealTransactionDeps({
        setCustomClaims: async (uid, claims) => {
          syncedClaims.push({ uid, ...claims });
        },
      })
    );
    expect(recovery1.state).toBe('BOOTSTRAP_COMMITTED_CLAIMS_SYNCED');
    expect(recovery1.recovered).toBe(true);
    expect(recovery1.claimsSynced).toBe(true);
    expect(recovery1.recoveryRequired).toBe(false);

    // 8f. Idempotent second retry succeeds cleanly without duplicating user or altering bootstrap marker
    const bootstrapBefore = (await db.collection('complianceSettings').doc('bootstrap').get()).data();
    const recovery2 = await svc.recoverBootstrapClaims(
      token,
      buildRealTransactionDeps({
        setCustomClaims: async (uid, claims) => {
          syncedClaims.push({ uid, ...claims });
        },
      })
    );
    expect(recovery2.state).toBe('BOOTSTRAP_COMMITTED_CLAIMS_SYNCED');
    expect(recovery2.auditLogId).not.toBe(recovery1.auditLogId);
    expect(syncedClaims).toHaveLength(2);
    expect((await db.collection('users').get()).size).toBe(1);
    const bootstrapAfter = (await db.collection('complianceSettings').doc('bootstrap').get()).data();
    expect(bootstrapAfter).toEqual(bootstrapBefore);

    // 8g. Suspended Super Admin CANNOT run recovery (403 BOOTSTRAP_RECOVERY_FORBIDDEN)
    await db.collection('users').doc('uid-saurav-emulator').update({ status: 'SUSPENDED' });
    await expect(
      svc.recoverBootstrapClaims(token, buildRealTransactionDeps())
    ).rejects.toMatchObject({
      code: 'BOOTSTRAP_RECOVERY_FORBIDDEN',
      httpStatus: 403,
    });
  });

  it('9. M-2: syncUserRoleAndStatusAsAdmin promoting a second SUPER_ADMIN preserves original bootstrap retirement marker metadata immutably', async () => {
    const svc = createSuperAdminBootstrapService();

    // First, perform real initial Super Admin bootstrap
    await svc.bootstrapFirstSuperAdmin(
      makeAlfaToken({ uid: 'uid-founder-1' }),
      buildRealTransactionDeps()
    );

    const originalMarkerSnap = await db.collection('complianceSettings').doc('bootstrap').get();
    expect(originalMarkerSnap.exists).toBe(true);
    const originalMarker = originalMarkerSnap.data()!;

    // Seed a second ACTIVE ADMIN user
    await db.collection('users').doc('uid-second-admin').set({
      uid: 'uid-second-admin',
      email: 'co-founder@alfaresearch.in',
      displayName: 'Co-Founder Admin',
      role: 'ADMIN',
      status: 'ACTIVE',
      emailVerified: true,
      termsAccepted: true,
    });

    // Promote second user to SUPER_ADMIN via real production syncUserRoleAndStatusAsAdmin transaction
    const syncResult = await syncUserRoleAndStatusAsAdmin(
      {
        actorUid: 'uid-founder-1',
        actorRole: 'SUPER_ADMIN',
        targetUid: 'uid-second-admin',
        nextRole: 'SUPER_ADMIN',
        nextStatus: 'ACTIVE',
      },
      {
        firestoreDb: db,
        setCustomClaims: async () => undefined,
        revokeRefreshTokens: async () => undefined,
      }
    );

    expect(syncResult.role).toBe('SUPER_ADMIN');
    expect(syncResult.status).toBe('ACTIVE');

    // Original `/complianceSettings/bootstrap` metadata MUST be completely preserved (NOT overwritten!)
    const markerAfterPromotion = (
      await db.collection('complianceSettings').doc('bootstrap').get()
    ).data()!;
    expect(markerAfterPromotion.retired).toBe(true);
    expect(markerAfterPromotion.establishedSuperAdminUid).toBe('uid-founder-1');
    expect(markerAfterPromotion.establishedSuperAdminEmail).toBe(BOOTSTRAPPED_SUPER_ADMIN_EMAIL);
    expect(markerAfterPromotion.provider).toBe('google.com');
    expect(markerAfterPromotion.retiredByUid).toBe('uid-founder-1');
    expect(markerAfterPromotion.retiredAt).toEqual(originalMarker.retiredAt);
  });
});
