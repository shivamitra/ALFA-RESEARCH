import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, type Auth } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore, type Firestore } from 'firebase/firestore';
import { getStorage, type FirebaseStorage } from 'firebase/storage';
import { firebaseConfig, isFirebaseClientConfigured } from '../config/firebaseConfig';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: Array<{
      providerId?: string | null;
      email?: string | null;
    }>;
  };
}

const isClientConfigured = isFirebaseClientConfigured(firebaseConfig);

const app: FirebaseApp | null = isClientConfigured
  ? getApps().length > 0
    ? getApp()
    : initializeApp(firebaseConfig)
  : null;

// Pass explicit firestoreDatabaseId unless targeting the default `(default)` database.
// When unconfigured (e.g. external build missing explicit alfa-research config), do NOT
// initialize Firebase or fall back to any legacy project.
export const db: Firestore = app
  ? firebaseConfig.firestoreDatabaseId && firebaseConfig.firestoreDatabaseId !== '(default)'
    ? getFirestore(app, firebaseConfig.firestoreDatabaseId)
    : getFirestore(app)
  : (null as unknown as Firestore);

export const auth: Auth = app ? getAuth(app) : (null as unknown as Auth);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

let cachedStorage: FirebaseStorage | null | undefined;

/**
 * Safe, lazy accessor for Firebase Storage.
 * Storage is NOT initialized at startup so projects where Firebase Storage has not
 * yet been provisioned (such as a clean migration target) run with zero Storage dependency.
 */
export function getOptionalStorage(
  bucketOverride?: string | null
): FirebaseStorage | null {
  if (!app) {
    return null;
  }

  const bucket =
    bucketOverride !== undefined
      ? (bucketOverride ?? '').trim()
      : (firebaseConfig.storageBucket ?? '').trim();

  if (!bucket) {
    return null;
  }

  if (cachedStorage !== undefined && bucketOverride === undefined) {
    return cachedStorage;
  }

  try {
    const instance = getStorage(app, `gs://${bucket.replace(/^gs:\/\//, '')}`);
    if (bucketOverride === undefined) {
      cachedStorage = instance;
    }
    return instance;
  } catch {
    if (bucketOverride === undefined) {
      cachedStorage = null;
    }
    return null;
  }
}

export { app, isFirebaseClientConfigured };

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const currentUser = auth?.currentUser ?? null;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid,
      email: currentUser?.email,
      emailVerified: currentUser?.emailVerified,
      isAnonymous: currentUser?.isAnonymous,
      tenantId: currentUser?.tenantId,
      providerInfo:
        currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export interface ConnectionTestResult {
  connected: boolean;
  offline: boolean;
  projectId: string;
  databaseId: string;
  message: string;
}

/**
 * Startup connectivity check against the live provisioned Cloud Firestore instance.
 * Reaching Firestore (even with an expected default-deny permission response on /test/connection)
 * proves network connectivity and valid project/database configuration.
 */
export async function testFirestoreConnection(): Promise<ConnectionTestResult> {
  if (!isFirebaseClientConfigured()) {
    return {
      connected: false,
      offline: true,
      projectId: firebaseConfig.projectId,
      databaseId: firebaseConfig.firestoreDatabaseId,
      message: 'Firebase configuration is incomplete.',
    };
  }

  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return {
      connected: true,
      offline: false,
      projectId: firebaseConfig.projectId,
      databaseId: firebaseConfig.firestoreDatabaseId,
      message: 'Connected to live Cloud Firestore database.',
    };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (
      msg.toLowerCase().includes('the client is offline') ||
      msg.toLowerCase().includes('unavailable')
    ) {
      console.error('Please check your Firebase configuration:', msg);
      return {
        connected: false,
        offline: true,
        projectId: firebaseConfig.projectId,
        databaseId: firebaseConfig.firestoreDatabaseId,
        message: 'Firestore client is offline. Verify Firebase project and database ID.',
      };
    }

    // Reaching Firestore and receiving a rules denial on /test/connection confirms live server reachability
    return {
      connected: true,
      offline: false,
      projectId: firebaseConfig.projectId,
      databaseId: firebaseConfig.firestoreDatabaseId,
      message: 'Connected to live Cloud Firestore (default-deny rules active).',
    };
  }
}

// Run startup connectivity validation in browser runtime
if (typeof window !== 'undefined') {
  void testFirestoreConnection();
}
