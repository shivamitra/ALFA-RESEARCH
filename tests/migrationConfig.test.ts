import fs from 'fs';
import path from 'path';
import { describe, expect, it, vi } from 'vitest';
import {
  isFirebaseClientConfigured,
  normalizeFirestoreDatabaseId,
  resolveFirebaseClientConfig,
} from '../src/config/firebaseConfig';
import {
  AdminIamUnavailableError,
  getAdminFirestore,
  getFirebaseAdminApp,
  getServerFirebaseStatus,
  resolveAdminCredentialConfig,
  resolveServerProjectConfig,
} from '../src/lib/firebaseAdmin';
import { getOptionalStorage } from '../src/lib/firebase';
import { BOOTSTRAPPED_SUPER_ADMIN_EMAIL } from '../src/config/rbac';

const ROOT = process.cwd();

const OLD_FIXTURE_CONFIG = {
  apiKey: 'old-public-web-key',
  authDomain: 'omega-safeguard-r2sm5.firebaseapp.com',
  projectId: 'omega-safeguard-r2sm5',
  storageBucket: 'omega-safeguard-r2sm5.firebasestorage.app',
  messagingSenderId: '100000000001',
  appId: '1:100000000001:web:oldapp',
  firestoreDatabaseId: 'ai-studio-alfaresearch-3dc9e649-26e3-4085-afe6-cad64c8485e3',
};

describe('Phase 2B — Migration Preparation & Project Isolation', () => {
  it('preserves an exact byte-for-byte backup of firebase-applet-config.json without changing the live project', () => {
    const activeRaw = fs.readFileSync(path.join(ROOT, 'firebase-applet-config.json'), 'utf-8');
    const backupRaw = fs.readFileSync(
      path.join(ROOT, 'firebase-applet-config.backup.json'),
      'utf-8'
    );
    expect(backupRaw).toBe(activeRaw);

    const activeJson = JSON.parse(activeRaw) as {
      projectId: string;
      firestoreDatabaseId: string;
    };
    expect(activeJson.projectId).toBe('omega-safeguard-r2sm5');
    expect(activeJson.firestoreDatabaseId).toBe(
      'ai-studio-alfaresearch-3dc9e649-26e3-4085-afe6-cad64c8485e3'
    );
  });

  it('keeps active client and server resolution on the existing project when no env overrides are set', () => {
    const clientResolved = resolveFirebaseClientConfig({}, OLD_FIXTURE_CONFIG);
    expect(clientResolved.projectId).toBe('omega-safeguard-r2sm5');
    expect(clientResolved.firestoreDatabaseId).toBe(
      'ai-studio-alfaresearch-3dc9e649-26e3-4085-afe6-cad64c8485e3'
    );

    const serverResolved = resolveServerProjectConfig({}, OLD_FIXTURE_CONFIG);
    expect(serverResolved.projectId).toBe('omega-safeguard-r2sm5');
    expect(serverResolved.firestoreDatabaseId).toBe(
      'ai-studio-alfaresearch-3dc9e649-26e3-4085-afe6-cad64c8485e3'
    );
    expect(serverResolved.configSource).toBe('applet_config');
    expect(serverResolved.clientServerProjectMismatch).toBe(false);
  });

  it('prevents leaking old named Firestore database or credentials when selecting alfa-research via client env', () => {
    const clientResolved = resolveFirebaseClientConfig(
      {
        VITE_FIREBASE_PROJECT_ID: 'alfa-research',
        VITE_FIREBASE_API_KEY: 'new-public-web-key',
        VITE_FIREBASE_AUTH_DOMAIN: 'alfa-research.firebaseapp.com',
        VITE_FIREBASE_MESSAGING_SENDER_ID: '200000000002',
        VITE_FIREBASE_APP_ID: '1:200000000002:web:newapp',
        // VITE_FIREBASE_DATABASE_ID intentionally omitted to test safe (default) fallback
      },
      OLD_FIXTURE_CONFIG
    );

    expect(clientResolved.projectId).toBe('alfa-research');
    expect(clientResolved.firestoreDatabaseId).toBe('(default)');
    expect(clientResolved.storageBucket).toBeUndefined();
    expect(clientResolved.apiKey).toBe('new-public-web-key');
    expect(clientResolved.authDomain).toBe('alfa-research.firebaseapp.com');
    expect(isFirebaseClientConfigured(clientResolved)).toBe(true);
  });

  it('supports explicit (default) Firestore database ID on both client and server', () => {
    expect(normalizeFirestoreDatabaseId('(default)')).toBe('(default)');
    expect(normalizeFirestoreDatabaseId('')).toBe('(default)');

    const clientResolved = resolveFirebaseClientConfig(
      {
        VITE_FIREBASE_PROJECT_ID: 'alfa-research',
        VITE_FIREBASE_DATABASE_ID: '(default)',
      },
      OLD_FIXTURE_CONFIG
    );
    expect(clientResolved.firestoreDatabaseId).toBe('(default)');

    const serverResolved = resolveServerProjectConfig(
      {
        FIREBASE_PROJECT_ID: 'alfa-research',
        FIREBASE_DATABASE_ID: '(default)',
      },
      OLD_FIXTURE_CONFIG
    );
    expect(serverResolved.projectId).toBe('alfa-research');
    expect(serverResolved.firestoreDatabaseId).toBe('(default)');
    expect(serverResolved.configSource).toBe('environment');
  });

  it('switches server token verification atomically via env and flags both explicit and one-sided client/server project mismatch', () => {
    const atomicFromViteEnv = resolveServerProjectConfig(
      {
        VITE_FIREBASE_PROJECT_ID: 'alfa-research',
      },
      OLD_FIXTURE_CONFIG
    );
    expect(atomicFromViteEnv.projectId).toBe('alfa-research');
    expect(atomicFromViteEnv.effectiveClientProjectId).toBe('alfa-research');
    expect(atomicFromViteEnv.firestoreDatabaseId).toBe('(default)');
    expect(atomicFromViteEnv.clientServerProjectMismatch).toBe(false);

    const atomicAligned = resolveServerProjectConfig(
      {
        FIREBASE_PROJECT_ID: 'alfa-research',
        VITE_FIREBASE_PROJECT_ID: 'alfa-research',
      },
      OLD_FIXTURE_CONFIG
    );
    expect(atomicAligned.clientServerProjectMismatch).toBe(false);

    // One-sided server override while VITE_FIREBASE_PROJECT_ID is unset (client falls back to old file) MUST flag mismatch
    const oneSidedMismatch = resolveServerProjectConfig(
      {
        FIREBASE_PROJECT_ID: 'alfa-research',
      },
      OLD_FIXTURE_CONFIG
    );
    expect(oneSidedMismatch.effectiveClientProjectId).toBe('omega-safeguard-r2sm5');
    expect(oneSidedMismatch.clientServerProjectMismatch).toBe(true);

    const explicitMismatch = resolveServerProjectConfig(
      {
        FIREBASE_PROJECT_ID: 'omega-safeguard-r2sm5',
        VITE_FIREBASE_PROJECT_ID: 'alfa-research',
      },
      OLD_FIXTURE_CONFIG
    );
    expect(explicitMismatch.clientServerProjectMismatch).toBe(true);

    // Admin app lookup must never silently reuse an app initialized for a different project
    const appA = getFirebaseAdminApp('alfa-isolation-test-a');
    const appB = getFirebaseAdminApp('alfa-isolation-test-b');
    expect(appA?.options.projectId).toBe('alfa-isolation-test-a');
    expect(appB?.options.projectId).toBe('alfa-isolation-test-b');
    expect(appA?.name).not.toBe(appB?.name);
  });

  it('handles missing Storage bucket safely without throwing or requiring Storage at startup', () => {
    expect(getOptionalStorage('')).toBeNull();
    expect(getOptionalStorage(null)).toBeNull();
  });

  it('prepares Firebase CLI firebase.json and .firebaserc targeting alfa-research (default) database', () => {
    const firebaseJson = JSON.parse(
      fs.readFileSync(path.join(ROOT, 'firebase.json'), 'utf-8')
    ) as {
      firestore: { database: string; rules: string; indexes: string };
    };
    expect(firebaseJson.firestore.database).toBe('(default)');
    expect(firebaseJson.firestore.rules).toBe('firestore.rules');
    expect(firebaseJson.firestore.indexes).toBe('firestore.indexes.json');

    const firebaserc = JSON.parse(
      fs.readFileSync(path.join(ROOT, '.firebaserc'), 'utf-8')
    ) as {
      projects: Record<string, string>;
    };
    expect(firebaserc.projects['alfa-research']).toBe('alfa-research');
  });

  it('keeps saurav3498@gmail.com as designated bootstrap Super Admin email with zero implicit rules elevation', () => {
    expect(BOOTSTRAPPED_SUPER_ADMIN_EMAIL).toBe('saurav3498@gmail.com');
    const rulesText = fs.readFileSync(path.join(ROOT, 'firestore.rules'), 'utf-8');
    expect(rulesText).toContain("email.lower() == 'saurav3498@gmail.com'");
    expect(rulesText).not.toContain('function isBootstrappedSuperAdmin()');
    expect(rulesText).toContain('function isBootstrapRetired()');
  });
});

describe('Phase 2I.5 — External Firebase Isolation (H-2) & Cloud Run Runtime Hardening (M-5, L-1, L-5)', () => {
  const VALID_ALFA_CLIENT_ENV = {
    VITE_FIREBASE_PROJECT_ID: 'alfa-research',
    VITE_FIREBASE_API_KEY: 'alfa-public-web-key',
    VITE_FIREBASE_AUTH_DOMAIN: 'alfa-research.firebaseapp.com',
    VITE_FIREBASE_MESSAGING_SENDER_ID: '200000000002',
    VITE_FIREBASE_APP_ID: '1:200000000002:web:alfaapp',
    VITE_FIREBASE_DATABASE_ID: '(default)',
  };

  it('H-2: accepts explicit alfa-research config and fails closed on missing, empty, or wrong project IDs in strict external mode', () => {
    // 1. Correct alfa-research config succeeds
    const valid = resolveFirebaseClientConfig(
      { ...VALID_ALFA_CLIENT_ENV, VITE_REQUIRE_EXPLICIT_FIREBASE_CONFIG: 'true' },
      OLD_FIXTURE_CONFIG,
      { requireExplicitConfig: true }
    );
    expect(isFirebaseClientConfigured(valid)).toBe(true);
    expect(valid.projectId).toBe('alfa-research');
    expect(valid.firestoreDatabaseId).toBe('(default)');

    // 2. Missing VITE_FIREBASE_PROJECT_ID fails closed (NEVER falls back to omega-safeguard-r2sm5)
    const missingProject = resolveFirebaseClientConfig(
      {
        VITE_REQUIRE_EXPLICIT_FIREBASE_CONFIG: 'true',
        VITE_FIREBASE_API_KEY: 'alfa-public-web-key',
        VITE_FIREBASE_AUTH_DOMAIN: 'alfa-research.firebaseapp.com',
        VITE_FIREBASE_APP_ID: '1:200000000002:web:alfaapp',
      },
      OLD_FIXTURE_CONFIG,
      { requireExplicitConfig: true }
    );
    expect(isFirebaseClientConfigured(missingProject)).toBe(false);
    expect(missingProject.projectId).toBe('');
    expect(missingProject.projectId).not.toBe('omega-safeguard-r2sm5');

    // 3. Empty/whitespace VITE_FIREBASE_PROJECT_ID fails closed
    const emptyProject = resolveFirebaseClientConfig(
      {
        ...VALID_ALFA_CLIENT_ENV,
        VITE_FIREBASE_PROJECT_ID: '   ',
        VITE_REQUIRE_EXPLICIT_FIREBASE_CONFIG: 'true',
      },
      OLD_FIXTURE_CONFIG,
      { requireExplicitConfig: true }
    );
    expect(isFirebaseClientConfigured(emptyProject)).toBe(false);
    expect(emptyProject.projectId).toBe('');

    // 4. Wrong project ID (including legacy omega-safeguard-r2sm5) fails closed in strict mode
    for (const wrongProjectId of ['omega-safeguard-r2sm5', 'some-other-firebase-project']) {
      const wrong = resolveFirebaseClientConfig(
        {
          ...VALID_ALFA_CLIENT_ENV,
          VITE_FIREBASE_PROJECT_ID: wrongProjectId,
          VITE_REQUIRE_EXPLICIT_FIREBASE_CONFIG: 'true',
        },
        OLD_FIXTURE_CONFIG,
        { requireExplicitConfig: true }
      );
      expect(isFirebaseClientConfigured(wrong)).toBe(false);
      expect(wrong.projectId).toBe('');
    }

    // 5. Strict mode activates automatically via VITE_REQUIRE_EXPLICIT_FIREBASE_CONFIG=true or non-dev VITE_APP_ENV
    for (const strictEnv of [
      { VITE_REQUIRE_EXPLICIT_FIREBASE_CONFIG: 'true' },
      { VITE_APP_ENV: 'production' },
      { VITE_APP_ENV: 'staging' },
      { VITE_APP_ENV: 'preview' },
    ]) {
      const resolved = resolveFirebaseClientConfig(strictEnv, OLD_FIXTURE_CONFIG);
      expect(isFirebaseClientConfigured(resolved)).toBe(false);
      expect(resolved.projectId).toBe('');
    }

    // 6. Source code contains ZERO static import of firebase-applet-config.json in frontend client config
    const firebaseConfigSrc = fs.readFileSync(
      path.join(ROOT, 'src/config/firebaseConfig.ts'),
      'utf-8'
    );
    expect(firebaseConfigSrc).not.toMatch(/import\s+.*firebase-applet-config\.json/);
    expect(firebaseConfigSrc).toContain('virtual:alfa-firebase-applet-fallback');

    const viteConfigSrc = fs.readFileSync(path.join(ROOT, 'vite.config.ts'), 'utf-8');
    expect(viteConfigSrc).toContain('virtual:alfa-firebase-applet-fallback');
    expect(viteConfigSrc).toContain('VITE_REQUIRE_EXPLICIT_FIREBASE_CONFIG');
  });

  it('M-5, L-1 & L-5: verifies minimal Cloud Run runtime manifest, Dockerfile hardening, and .dockerignore secret exclusions', () => {
    const runtimePkg = JSON.parse(
      fs.readFileSync(path.join(ROOT, 'docker/runtime/package.json'), 'utf-8')
    ) as { dependencies: Record<string, string>; type: string };
    expect(runtimePkg.type).toBe('module');
    expect(Object.keys(runtimePkg.dependencies).sort()).toEqual([
      'dotenv',
      'express',
      'firebase-admin',
      'zod',
    ]);
    expect(fs.existsSync(path.join(ROOT, 'docker/runtime/package-lock.json'))).toBe(true);

    const runtimeLock = JSON.parse(
      fs.readFileSync(path.join(ROOT, 'docker/runtime/package-lock.json'), 'utf-8')
    ) as { packages: Record<string, unknown> };
    const installedNames = Object.keys(runtimeLock.packages);
    for (const forbiddenFrontendPkg of [
      'node_modules/react',
      'node_modules/react-dom',
      'node_modules/react-router-dom',
      'node_modules/vite',
      'node_modules/recharts',
      'node_modules/lucide-react',
      'node_modules/firebase',
      'node_modules/tailwindcss',
    ]) {
      expect(installedNames).not.toContain(forbiddenFrontendPkg);
    }

    const dockerfile = fs.readFileSync(path.join(ROOT, 'Dockerfile'), 'utf-8');
    expect(dockerfile).toContain('docker/runtime/package.json');
    expect(dockerfile).toContain('docker/runtime/package-lock.json');
    expect(dockerfile).toContain('npm ci --omit=dev');
    expect(dockerfile).toContain('--chown=root:root');
    expect(dockerfile).toContain('chmod 555 /app/dist-server');
    expect(dockerfile).toContain('USER node');
    expect(dockerfile).not.toContain('sha256:000000');

    const dockerignore = fs.readFileSync(path.join(ROOT, '.dockerignore'), 'utf-8');
    for (const requiredPattern of [
      'firebase-applet-config.json',
      '*firebase-adminsdk*.json',
      'credentials*.json',
      '*.p12',
      '*.pfx',
      '*.jks',
      '.env',
      '.env.*',
    ]) {
      expect(dockerignore).toContain(requiredPattern);
    }
  });

  it('2I.6-M2 & 2I.6-L3: all authService, userService, and enquiryService functions fail closed safely when Firebase client is unconfigured (null auth/db), and Node 22.x is pinned', async () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf-8')) as {
      engines?: { node?: string };
    };
    expect(pkg.engines?.node).toBe('22.x');

    vi.resetModules();
    vi.doMock('../src/lib/firebase', () => ({
      app: null,
      auth: null,
      db: null,
      googleProvider: {},
      OperationType: {
        CREATE: 'create',
        UPDATE: 'update',
        DELETE: 'delete',
        LIST: 'list',
        GET: 'get',
        WRITE: 'write',
      },
      isFirebaseClientConfigured: () => false,
      handleFirestoreError: (err: unknown) => {
        throw err;
      },
      getOptionalStorage: () => null,
    }));

    try {
      const authMod = await import('../src/services/authService');
      const userMod = await import('../src/services/userService');
      const enquiryMod = await import('../src/services/enquiryService');

      const configMsgPattern = /unavailable because client configuration is missing or invalid/i;

      // All authService write/auth methods reject cleanly with configuration Error (never TypeError)
      await expect(authMod.sendResetPasswordEmail('member@example.com')).rejects.toThrow(
        configMsgPattern
      );
      await expect(authMod.resendVerificationEmail()).rejects.toThrow(configMsgPattern);
      await expect(authMod.changeMemberPassword('OldPass1', 'NewPass2')).rejects.toThrow(
        configMsgPattern
      );
      await expect(authMod.loginWithEmail('member@example.com', 'StrongPass1')).rejects.toThrow(
        configMsgPattern
      );
      await expect(authMod.loginWithGoogle()).rejects.toThrow(configMsgPattern);
      await expect(
        authMod.registerWithEmail({
          fullName: 'Test Member',
          email: 'member@example.com',
          phone: '+91 9876543210',
          password: 'StrongPassword1',
          confirmPassword: 'StrongPassword1',
          termsAccepted: true,
        })
      ).rejects.toThrow(configMsgPattern);

      // logoutMember resolves cleanly as a safe no-op when unconfigured (no unhandled rejection)
      await expect(authMod.logoutMember()).resolves.toBeUndefined();

      // All userService methods reject cleanly with configuration Error (never TypeError on null db/auth)
      await expect(userMod.getUserProfile('uid-test-1')).rejects.toThrow(configMsgPattern);
      await expect(
        userMod.updateOwnProfile('uid-test-1', { displayName: 'Test User', phone: '+91 9876543210' })
      ).rejects.toThrow(configMsgPattern);
      await expect(userMod.getOwnLatestSubscription('uid-test-1')).rejects.toThrow(
        configMsgPattern
      );

      // All enquiryService methods reject cleanly with configuration Error (never TypeError on null db)
      await expect(enquiryMod.listEnquiriesForStaff(10)).rejects.toThrow(configMsgPattern);
      await expect(
        enquiryMod.updateEnquiryStatus({ enquiryId: 'enq-1', nextStatus: 'IN_PROGRESS' })
      ).rejects.toThrow(configMsgPattern);
    } finally {
      vi.doUnmock('../src/lib/firebase');
      vi.resetModules();
    }
  });
});

describe('Phase 2J.3 — Server Firebase Isolation & Fail-Closed Admin Credentials', () => {
  const SAMPLE_VALID_PEM = [
    '-----BEGIN PRIVATE KEY-----',
    'MIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSjAgEAAoIBAQTestOnlyMockKey',
    '-----END PRIVATE KEY-----',
  ].join('\\n');

  it('never reads firebase-applet-config.json or falls back to omega-safeguard-r2sm5 in Vercel/production/API-only strict modes', () => {
    const strictEnvs = [
      { VERCEL: '1' },
      { NODE_ENV: 'production' },
      { API_ONLY_MODE: 'true' },
      { FIREBASE_REQUIRE_EXPLICIT_CONFIG: 'true' },
      { VITE_REQUIRE_EXPLICIT_FIREBASE_CONFIG: 'true' },
    ];

    for (const strictEnv of strictEnvs) {
      // Unset FIREBASE_PROJECT_ID even when legacy fileConfig is provided -> must stay unconfigured
      const unsetResolved = resolveServerProjectConfig(strictEnv, OLD_FIXTURE_CONFIG);
      expect(unsetResolved.projectId).toBeNull();
      expect(unsetResolved.firestoreDatabaseId).toBeNull();
      expect(unsetResolved.configSource).toBe('unconfigured');

      // Explicit legacy omega-safeguard-r2sm5 override in strict mode -> must STILL fail closed
      const legacyOverride = resolveServerProjectConfig(
        {
          ...strictEnv,
          FIREBASE_PROJECT_ID: 'omega-safeguard-r2sm5',
          VITE_FIREBASE_PROJECT_ID: 'omega-safeguard-r2sm5',
        },
        OLD_FIXTURE_CONFIG
      );
      expect(legacyOverride.projectId).toBeNull();
      expect(legacyOverride.firestoreDatabaseId).toBeNull();
      expect(legacyOverride.configSource).toBe('unconfigured');

      // Explicit alfa-research config succeeds cleanly with (default) database
      const alfaResolved = resolveServerProjectConfig(
        {
          ...strictEnv,
          FIREBASE_PROJECT_ID: 'alfa-research',
          VITE_FIREBASE_PROJECT_ID: 'alfa-research',
        },
        OLD_FIXTURE_CONFIG
      );
      expect(alfaResolved.projectId).toBe('alfa-research');
      expect(alfaResolved.firestoreDatabaseId).toBe('(default)');
      expect(alfaResolved.configSource).toBe('environment');
      expect(alfaResolved.clientServerProjectMismatch).toBe(false);
    }
  });

  it('validates server-only Firebase Admin credentials, fails closed on missing/partial/invalid Vercel credentials, and preserves local ADC', () => {
    // 1. Local non-Vercel without env service-account preserves ADC compatibility
    expect(resolveAdminCredentialConfig({}, 'alfa-research')).toEqual({ mode: 'adc' });

    // 2. Vercel without service-account or GOOGLE_APPLICATION_CREDENTIALS refuses implicit metadata fallback
    expect(resolveAdminCredentialConfig({ VERCEL: '1' }, 'alfa-research')).toMatchObject({
      mode: 'missing_vercel_credentials',
    });

    // 3. Partial credentials (only email OR only private key) ALWAYS fail closed
    expect(
      resolveAdminCredentialConfig(
        { FIREBASE_CLIENT_EMAIL: 'sa@alfa-research.iam.gserviceaccount.com' },
        'alfa-research'
      )
    ).toMatchObject({ mode: 'invalid' });
    expect(
      resolveAdminCredentialConfig({ FIREBASE_PRIVATE_KEY: SAMPLE_VALID_PEM }, 'alfa-research')
    ).toMatchObject({ mode: 'invalid' });

    // 4. Malformed email, non-PEM private key, or missing project ID ALWAYS fail closed
    expect(
      resolveAdminCredentialConfig(
        {
          FIREBASE_CLIENT_EMAIL: 'not-an-email',
          FIREBASE_PRIVATE_KEY: SAMPLE_VALID_PEM,
        },
        'alfa-research'
      )
    ).toMatchObject({ mode: 'invalid' });
    expect(
      resolveAdminCredentialConfig(
        {
          FIREBASE_CLIENT_EMAIL: 'sa@alfa-research.iam.gserviceaccount.com',
          FIREBASE_PRIVATE_KEY: 'invalid-non-pem-secret',
        },
        'alfa-research'
      )
    ).toMatchObject({ mode: 'invalid' });
    expect(
      resolveAdminCredentialConfig(
        {
          FIREBASE_CLIENT_EMAIL: 'sa@alfa-research.iam.gserviceaccount.com',
          FIREBASE_PRIVATE_KEY: SAMPLE_VALID_PEM,
        },
        null
      )
    ).toMatchObject({ mode: 'invalid' });

    // 5. Complete server-only service-account env normalizes \\n and selects service_account mode
    const validSa = resolveAdminCredentialConfig(
      {
        VERCEL: '1',
        FIREBASE_CLIENT_EMAIL: 'sa@alfa-research.iam.gserviceaccount.com',
        FIREBASE_PRIVATE_KEY: SAMPLE_VALID_PEM,
      },
      'alfa-research'
    );
    expect(validSa).toMatchObject({
      mode: 'service_account',
      projectId: 'alfa-research',
      clientEmail: 'sa@alfa-research.iam.gserviceaccount.com',
    });
    if (validSa.mode === 'service_account') {
      expect(validSa.privateKey).toContain('\n');
      expect(validSa.privateKey).not.toContain('\\n');
    }

    // 6. Runtime status & getAdminFirestore fail closed on Vercel Preview (credential-free) and missing credentials
    const previewStatus = getServerFirebaseStatus({
      VERCEL: '1',
      FIREBASE_PROJECT_ID: 'alfa-research',
      VITE_FIREBASE_PROJECT_ID: 'alfa-research',
      FIREBASE_DATABASE_ID: '(default)',
      FIREBASE_ADMIN_IAM_ENABLED: 'false',
    });
    expect(previewStatus).toMatchObject({
      configured: true,
      projectId: 'alfa-research',
      firestoreDatabaseId: '(default)',
      strictServerMode: true,
      adminCredentialMode: 'unconfigured',
      tokenVerificationAvailable: true,
      adminIamMode: 'CLIENT_SDK_WITH_HARDENED_RULES',
    });

    const missingCredsProdStatus = getServerFirebaseStatus({
      VERCEL: '1',
      FIREBASE_PROJECT_ID: 'alfa-research',
      VITE_FIREBASE_PROJECT_ID: 'alfa-research',
      FIREBASE_ADMIN_IAM_ENABLED: 'true',
    });
    expect(missingCredsProdStatus).toMatchObject({
      configured: true,
      strictServerMode: true,
      adminCredentialMode: 'unconfigured',
      tokenVerificationAvailable: false,
      adminIamMode: 'CLIENT_SDK_WITH_HARDENED_RULES',
    });

    expect(() =>
      getFirebaseAdminApp('alfa-vercel-failclosed-test', {
        VERCEL: '1',
        FIREBASE_PROJECT_ID: 'alfa-vercel-failclosed-test',
        FIREBASE_ADMIN_IAM_ENABLED: 'true',
      })
    ).toThrow(AdminIamUnavailableError);

    expect(() =>
      getAdminFirestore('testOperation', {
        VERCEL: '1',
        FIREBASE_PROJECT_ID: 'alfa-research',
        FIREBASE_ADMIN_IAM_ENABLED: 'true',
      })
    ).toThrow(AdminIamUnavailableError);

    expect(() =>
      getAdminFirestore('testPreviewFailClosed', {
        VERCEL: '1',
        FIREBASE_PROJECT_ID: 'alfa-research',
        FIREBASE_ADMIN_IAM_ENABLED: 'false',
      })
    ).toThrow(AdminIamUnavailableError);
  });
});

describe('Phase 3B — Controlled Local Cutover to alfa-research', () => {
  const LOCAL_DEV_ALFA_ENV = {
    VITE_APP_ENV: 'development',
    VITE_FIREBASE_PROJECT_ID: 'alfa-research',
    VITE_FIREBASE_API_KEY: 'AIzaSyBSEzqKnhmaqMstS1HM8teuGFa2jFs-9_8',
    VITE_FIREBASE_AUTH_DOMAIN: 'alfa-research.firebaseapp.com',
    VITE_FIREBASE_MESSAGING_SENDER_ID: '612490772769',
    VITE_FIREBASE_APP_ID: '1:612490772769:web:321d8f0934f46662b27e60',
    VITE_FIREBASE_DATABASE_ID: '(default)',
    FIREBASE_PROJECT_ID: 'alfa-research',
    FIREBASE_DATABASE_ID: '(default)',
    FIREBASE_ADMIN_IAM_ENABLED: 'false',
  };

  it('resolves explicit local development alfa-research configuration for both client and server with (default) DB and no Storage', () => {
    const client = resolveFirebaseClientConfig(LOCAL_DEV_ALFA_ENV, OLD_FIXTURE_CONFIG);
    expect(isFirebaseClientConfigured(client)).toBe(true);
    expect(client.projectId).toBe('alfa-research');
    expect(client.firestoreDatabaseId).toBe('(default)');
    expect(client.authDomain).toBe('alfa-research.firebaseapp.com');
    expect(client.storageBucket).toBeUndefined();

    const server = resolveServerProjectConfig(LOCAL_DEV_ALFA_ENV, OLD_FIXTURE_CONFIG);
    expect(server.projectId).toBe('alfa-research');
    expect(server.effectiveClientProjectId).toBe('alfa-research');
    expect(server.firestoreDatabaseId).toBe('(default)');
    expect(server.configSource).toBe('environment');
    expect(server.clientServerProjectMismatch).toBe(false);

    const status = getServerFirebaseStatus(LOCAL_DEV_ALFA_ENV);
    expect(status).toMatchObject({
      configured: true,
      projectId: 'alfa-research',
      firestoreDatabaseId: '(default)',
      configSource: 'environment',
      clientServerProjectMismatch: false,
      tokenVerificationAvailable: true,
      adminIamMode: 'CLIENT_SDK_WITH_HARDENED_RULES',
    });
  });

  it('rejects legacy omega-safeguard-r2sm5 as an active target and fails closed on missing project config in strict modes', () => {
    for (const strictFlags of [
      { VITE_REQUIRE_EXPLICIT_FIREBASE_CONFIG: 'true', FIREBASE_REQUIRE_EXPLICIT_FIREBASE_CONFIG: 'true' },
      { VITE_APP_ENV: 'production', NODE_ENV: 'production' },
      { VITE_APP_ENV: 'staging', API_ONLY_MODE: 'true' },
      { VITE_APP_ENV: 'preview', VERCEL: '1' },
    ]) {
      const clientOmega = resolveFirebaseClientConfig(
        {
          ...LOCAL_DEV_ALFA_ENV,
          ...strictFlags,
          VITE_FIREBASE_PROJECT_ID: 'omega-safeguard-r2sm5',
        },
        OLD_FIXTURE_CONFIG
      );
      expect(isFirebaseClientConfigured(clientOmega)).toBe(false);
      expect(clientOmega.projectId).toBe('');

      const serverOmega = resolveServerProjectConfig(
        {
          ...strictFlags,
          FIREBASE_PROJECT_ID: 'omega-safeguard-r2sm5',
          VITE_FIREBASE_PROJECT_ID: 'omega-safeguard-r2sm5',
        },
        OLD_FIXTURE_CONFIG
      );
      expect(serverOmega.projectId).toBeNull();
      expect(serverOmega.configSource).toBe('unconfigured');

      const clientMissing = resolveFirebaseClientConfig({ ...strictFlags }, OLD_FIXTURE_CONFIG);
      expect(isFirebaseClientConfigured(clientMissing)).toBe(false);
      expect(clientMissing.projectId).toBe('');

      const serverMissing = resolveServerProjectConfig({ ...strictFlags }, OLD_FIXTURE_CONFIG);
      expect(serverMissing.projectId).toBeNull();
      expect(serverMissing.configSource).toBe('unconfigured');
    }
  });

  it('keeps local .env (when present) aligned on alfa-research / (default) while preserving legacy rollback files unchanged', async () => {
    const activeRollbackRaw = fs.readFileSync(
      path.join(ROOT, 'firebase-applet-config.json'),
      'utf-8'
    );
    const backupRollbackRaw = fs.readFileSync(
      path.join(ROOT, 'firebase-applet-config.backup.json'),
      'utf-8'
    );
    expect(backupRollbackRaw).toBe(activeRollbackRaw);
    expect((JSON.parse(activeRollbackRaw) as { projectId: string }).projectId).toBe(
      'omega-safeguard-r2sm5'
    );

    const localEnvPath = path.join(ROOT, '.env');
    if (fs.existsSync(localEnvPath)) {
      const dotenv = await import('dotenv');
      const parsedEnv = dotenv.parse(fs.readFileSync(localEnvPath, 'utf-8'));
      const clientFromEnv = resolveFirebaseClientConfig(parsedEnv, OLD_FIXTURE_CONFIG);
      const serverFromEnv = resolveServerProjectConfig(parsedEnv, OLD_FIXTURE_CONFIG);
      const statusFromEnv = getServerFirebaseStatus(parsedEnv);

      expect(isFirebaseClientConfigured(clientFromEnv)).toBe(true);
      expect(clientFromEnv.projectId).toBe('alfa-research');
      expect(clientFromEnv.firestoreDatabaseId).toBe('(default)');
      expect(clientFromEnv.storageBucket).toBeUndefined();
      expect(serverFromEnv.projectId).toBe('alfa-research');
      expect(serverFromEnv.firestoreDatabaseId).toBe('(default)');
      expect(serverFromEnv.clientServerProjectMismatch).toBe(false);
      expect(statusFromEnv.adminIamMode).toBe('CLIENT_SDK_WITH_HARDENED_RULES');
    }
  });
});



