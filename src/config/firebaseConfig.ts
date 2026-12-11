import appletFirebaseConfig from '../../firebase-applet-config.json';

export type AppEnvironment = 'development' | 'staging' | 'production';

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

function clean(value: string | undefined): string {
  return typeof value === 'string' ? value.trim() : '';
}

export function normalizeFirestoreDatabaseId(databaseId: string | undefined): string {
  const trimmed = clean(databaseId);
  return trimmed.length > 0 ? trimmed : '(default)';
}

/**
 * Resolves public Firebase Web SDK configuration cleanly across environments.
 *
 * MIGRATION SAFETY:
 * - When `VITE_FIREBASE_PROJECT_ID` is explicitly set to a DIFFERENT project than
 *   `firebase-applet-config.json`, NO values fall back to the old applet config file.
 *   In particular, `firestoreDatabaseId` defaults strictly to `(default)` unless
 *   explicitly set via `VITE_FIREBASE_DATABASE_ID` — preventing accidental leakage
 *   of the old project's named Firestore database ID or Web App credentials.
 * - When `VITE_FIREBASE_PROJECT_ID` is unset (or matches `firebase-applet-config.json`),
 *   the active provisioned config file is used as the default source, while still
 *   allowing an explicit `VITE_FIREBASE_DATABASE_ID` override (including `(default)`).
 * - `storageBucket` is optional so projects without Firebase Storage provisioned remain safe.
 *
 * SECURITY: Only public Firebase Web App identifiers belong here.
 * Private keys or Admin SDK credentials must NEVER appear in frontend config.
 */
export function resolveFirebaseClientConfig(
  env: FirebaseClientEnvInput,
  fallbackConfig: FirebaseAppletConfigFile = appletFirebaseConfig
): FirebaseClientConfig {
  const explicitProjectId = clean(env.VITE_FIREBASE_PROJECT_ID);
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

export const firebaseConfig: FirebaseClientConfig = resolveFirebaseClientConfig({
  VITE_APP_ENV: import.meta.env.VITE_APP_ENV as string | undefined,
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
});

export function isFirebaseClientConfigured(config: FirebaseClientConfig = firebaseConfig): boolean {
  return Boolean(
    config.apiKey &&
      config.projectId &&
      config.projectId !== 'remixed-project-id' &&
      config.appId &&
      config.authDomain
  );
}
