import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  isFirebaseClientConfigured,
  OperationType,
} from '../lib/firebase';
import type { SubscriptionRecord, UserProfile } from '../types/domain';

function timestampToIso(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string') {
    return value;
  }
  return new Date().toISOString();
}

export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  if (!isFirebaseClientConfigured() || !db) {
    throw new Error(
      'Firebase Firestore is unavailable because client configuration is missing or invalid for this environment.'
    );
  }
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      uid: String(data.uid ?? uid),
      email: String(data.email ?? ''),
      displayName: String(data.displayName ?? ''),
      phone: typeof data.phone === 'string' ? data.phone : '',
      role: data.role,
      status: data.status,
      emailVerified: Boolean(data.emailVerified),
      termsAccepted: Boolean(data.termsAccepted),
      createdAt: timestampToIso(data.createdAt),
      updatedAt: timestampToIso(data.updatedAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export interface UpdateOwnProfileInput {
  displayName: string;
  phone: string;
}

/**
 * Updates strictly permitted personal profile fields (`displayName`, `phone`, `emailVerified`, `updatedAt`).
 * Firestore rules enforce that `emailVerified` MUST equal `request.auth.token.email_verified == true`
 * (clients can never forge verification), and members can NEVER change `role`, `status`, or `email`.
 */
export async function updateOwnProfile(
  uid: string,
  input: UpdateOwnProfileInput
): Promise<void> {
  const cleanName = input.displayName.trim();
  const cleanPhone = input.phone.trim();

  if (cleanName.length < 2 || cleanName.length > 120) {
    throw new Error('Full name must be between 2 and 120 characters.');
  }
  if (cleanPhone !== '' && !/^[+]?[0-9\s\-()]{8,20}$/.test(cleanPhone)) {
    throw new Error('Please enter a valid mobile number (8–20 digits) or leave blank.');
  }

  if (!isFirebaseClientConfigured() || !db || !auth) {
    throw new Error(
      'Firebase Firestore is unavailable because client configuration is missing or invalid for this environment.'
    );
  }

  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: cleanName,
      phone: cleanPhone,
      emailVerified: auth.currentUser?.emailVerified === true,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function getOwnLatestSubscription(uid: string): Promise<SubscriptionRecord | null> {
  if (!isFirebaseClientConfigured() || !db) {
    throw new Error(
      'Firebase Firestore is unavailable because client configuration is missing or invalid for this environment.'
    );
  }
  const path = 'subscriptions';
  try {
    const q = query(collection(db, path), where('uid', '==', uid), limit(5));
    const snap = await getDocs(q);
    if (snap.empty) return null;
    const first = snap.docs[0];
    const data = first.data();
    return {
      id: first.id,
      uid: String(data.uid),
      planId: String(data.planId),
      billingPeriod: data.billingPeriod,
      status: data.status,
      createdAt: timestampToIso(data.createdAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}
