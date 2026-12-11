import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import {
  isFirebaseClientConfigured,
  normalizeFirestoreDatabaseId,
  resolveFirebaseClientConfig,
} from '../src/config/firebaseConfig';
import { getFirebaseAdminApp, resolveServerProjectConfig } from '../src/lib/firebaseAdmin';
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
