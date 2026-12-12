import {
  ALLOW_LEGACY_APPLET_FALLBACK,
  LEGACY_APPLET_FIREBASE_CONFIG,
} from 'virtual:alfa-firebase-applet-fallback';

export type AppEnvironment = 'development' | 'staging' | 'production';

export const EXPECTED_EXTERNAL_FIREBASE_PROJECT_ID = 'alfa-research' as const;

export interface FirebaseClientConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId: string;
  appId: string;
  firestoreDatabaseId: string;
  measurementId?: string;
}

export interface FirebaseClientEnvInput {
  VITE_APP_ENV?: string;
  VITE_REQUIRE_EXPLICIT_FIREBASE_CONFIG?: string;
  VITE_FIREBASE_API_KEY?: string;
  VITE_FIREBASE_AUTH_DOMAIN?: string;
  VITE_FIREBASE_PROJECT_ID?: string;
  VITE_FIREBASE_STORAGE_BUCKET?: string;
  VITE_FIREBASE_MESSAGING_SENDER_ID?: string;
  VITE_FIREBASE_APP_ID?: string;
  VITE_FIREBASE_DATABASE_ID?: string;
  VITE_FIREBASE_MEASUREMENT_ID?: string;
}

export interface FirebaseAppletConfigFile {
  apiKey?: string;
  authDomain?: string;
  projectId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId?: string;
  firestoreDatabaseId?: string;
  measurementId?: string;
}

export interface ResolveFirebaseClientOptions {
  /**
   * Forces fail-closed explicit Firebase configuration mode requiring
   * `VITE_FIREBASE_PROJECT_ID === 'alfa-research'` with zero fallback to
   * `firebase-applet-config.json`.
   */
  requireExplicitConfig?: boolean;
}

function clean(value: string | undefined): string {
  return typeof value === 'string' ? value.trim() : '';
}

function createUnconfiguredClientConfig(): FirebaseClientConfig {
  return {
    apiKey: '',
    authDomain: '',
    projectId: '',
    messagingSenderId: '',
    appId: '',
    firestoreDatabaseId: '(default)',
  };
}

export function normalizeFirestoreDatabaseId(databaseId: string | undefined): string {
  const trimmed = clean(databaseId);
  return trimmed.length > 0 ? trimmed : '(default)';
}

function isStrictExplicitModeRequired(
  env: FirebaseClientEnvInput,
  options?: ResolveFirebaseClientOptions
): boolean {
  if (options?.requireExplicitConfig !== undefined) {
    return options.requireExplicitConfig;
  }
  if (!ALLOW_LEGACY_APPLET_FALLBACK) {
    return true;
  }
  if (clean(env.VITE_REQUIRE_EXPLICIT_FIREBASE_CONFIG).toLowerCase() === 'true') {
    return true;
  }
  const appEnv = clean(env.VITE_APP_ENV).toLowerCase();
  return appEnv === 'production' || appEnv === 'staging' || appEnv === 'preview';
}

/**
 * Resolves public Firebase Web SDK configuration cleanly across environments.
 *
 * MIGRATION & ISOLATION SAFETY (H-2):
 * - External / Vercel Production & Preview builds (where `ALLOW_LEGACY_APPLET_FALLBACK === false`,
 *   `VITE_REQUIRE_EXPLICIT_FIREBASE_CONFIG === 'true'`, or `VITE_APP_ENV` is
 *   production/staging/preview) FAIL CLOSED unless `VITE_FIREBASE_PROJECT_ID` is explicitly
 *   set to `alfa-research`. They NEVER fall back to `firebase-applet-config.json` or
 *   `omega-safeguard-r2sm5`.
 * - In local AI Studio development, `firebase-applet-config.json` remains available via the
 *   build-time virtual module ONLY when no external project override or strict guard is active.
 * - When `VITE_FIREBASE_PROJECT_ID` is set to a different project than the local fallback file,
 *   NO values fall back to the old applet config file and Firestore defaults to `(default)`.
 *
 * SECURITY: Only public Firebase Web App identifiers belong here.
 * Private keys or Admin SDK credentials must NEVER appear in frontend config.
 */
export function resolveFirebaseClientConfig(
  env: FirebaseClientEnvInput,
  fallbackConfig: FirebaseAppletConfigFile = LEGACY_APPLET_FIREBASE_CONFIG,
  options?: ResolveFirebaseClientOptions
): FirebaseClientConfig {
  const explicitProjectId = clean(env.VITE_FIREBASE_PROJECT_ID);
  const strictExplicitMode = isStrictExplicitModeRequired(env, options);

  if (strictExplicitMode) {
    // Fail closed if VITE_FIREBASE_PROJECT_ID is missing, blank, or not exactly `alfa-research`
    if (explicitProjectId !== EXPECTED_EXTERNAL_FIREBASE_PROJECT_ID) {
      return createUnconfiguredClientConfig();
    }

    const storageBucket = clean(env.VITE_FIREBASE_STORAGE_BUCKET);
    const measurementId = clean(env.VITE_FIREBASE_MEASUREMENT_ID);

    return {
      apiKey: clean(env.VITE_FIREBASE_API_KEY),
      authDomain: clean(env.VITE_FIREBASE_AUTH_DOMAIN),
      projectId: explicitProjectId,
      ...(storageBucket ? { storageBucket } : {}),
      messagingSenderId: clean(env.VITE_FIREBASE_MESSAGING_SENDER_ID),
      appId: clean(env.VITE_FIREBASE_APP_ID),
      firestoreDatabaseId: normalizeFirestoreDatabaseId(env.VITE_FIREBASE_DATABASE_ID),
      ...(measurementId ? { measurementId } : {}),
    };
  }

  const fallbackProjectId = clean(fallbackConfig.projectId);
  const isExternalProjectOverride =
    explicitProjectId.length > 0 && explicitProjectId !== fallbackProjectId;

  if (isExternalProjectOverride) {
    const storageBucket = clean(env.VITE_FIREBASE_STORAGE_BUCKET);
    const measurementId = clean(env.VITE_FIREBASE_MEASUREMENT_ID);

    return {
      apiKey: clean(env.VITE_FIREBASE_API_KEY),
      authDomain: clean(env.VITE_FIREBASE_AUTH_DOMAIN),
      projectId: explicitProjectId,
      ...(storageBucket ? { storageBucket } : {}),
      messagingSenderId: clean(env.VITE_FIREBASE_MESSAGING_SENDER_ID),
      appId: clean(env.VITE_FIREBASE_APP_ID),
      firestoreDatabaseId: normalizeFirestoreDatabaseId(env.VITE_FIREBASE_DATABASE_ID),
      ...(measurementId ? { measurementId } : {}),
    };
  }

  const storageBucket =
    clean(env.VITE_FIREBASE_STORAGE_BUCKET) || clean(fallbackConfig.storageBucket);
  const measurementId =
    clean(env.VITE_FIREBASE_MEASUREMENT_ID) || clean(fallbackConfig.measurementId);

  return {
    apiKey: clean(env.VITE_FIREBASE_API_KEY) || clean(fallbackConfig.apiKey),
    authDomain: clean(env.VITE_FIREBASE_AUTH_DOMAIN) || clean(fallbackConfig.authDomain),
    projectId: explicitProjectId || fallbackProjectId,
    ...(storageBucket ? { storageBucket } : {}),
    messagingSenderId:
      clean(env.VITE_FIREBASE_MESSAGING_SENDER_ID) || clean(fallbackConfig.messagingSenderId),
    appId: clean(env.VITE_FIREBASE_APP_ID) || clean(fallbackConfig.appId),
    firestoreDatabaseId: normalizeFirestoreDatabaseId(
      clean(env.VITE_FIREBASE_DATABASE_ID) || clean(fallbackConfig.firestoreDatabaseId)
    ),
    ...(measurementId ? { measurementId } : {}),
  };
}

const rawEnv = (import.meta.env.VITE_APP_ENV as string | undefined) ?? 'development';

export const APP_ENVIRONMENT: AppEnvironment =
  rawEnv === 'production' || rawEnv === 'staging' ? rawEnv : 'development';

const clientEnvInput: FirebaseClientEnvInput = {
  VITE_APP_ENV: import.meta.env.VITE_APP_ENV as string | undefined,
  VITE_REQUIRE_EXPLICIT_FIREBASE_CONFIG: import.meta.env
    .VITE_REQUIRE_EXPLICIT_FIREBASE_CONFIG as string | undefined,
  VITE_FIREBASE_API_KEY: import.meta.env.VITE_FIREBASE_API_KEY as string | undefined,
  VITE_FIREBASE_AUTH_DOMAIN: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
  VITE_FIREBASE_PROJECT_ID: import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined,
  VITE_FIREBASE_STORAGE_BUCKET: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET as string | undefined,
  VITE_FIREBASE_MESSAGING_SENDER_ID: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID as
    | string
    | undefined,
  VITE_FIREBASE_APP_ID: import.meta.env.VITE_FIREBASE_APP_ID as string | undefined,
  VITE_FIREBASE_DATABASE_ID: import.meta.env.VITE_FIREBASE_DATABASE_ID as string | undefined,
  VITE_FIREBASE_MEASUREMENT_ID: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID as string | undefined,
};

export const IS_EXPLICIT_FIREBASE_CONFIG_REQUIRED: boolean =
  isStrictExplicitModeRequired(clientEnvInput);

export const firebaseConfig: FirebaseClientConfig = resolveFirebaseClientConfig(clientEnvInput);

export function isFirebaseClientConfigured(config: FirebaseClientConfig = firebaseConfig): boolean {
  return Boolean(
    config.apiKey &&
      config.projectId &&
      config.projectId !== 'remixed-project-id' &&
      config.appId &&
      config.authDomain
  );
}
