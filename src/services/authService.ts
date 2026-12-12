import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  reauthenticateWithCredential,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  updateProfile,
  type User,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  isFirebaseClientConfigured,
  OperationType,
} from '../lib/firebase';
import { isBootstrappedSuperAdminEmail } from '../config/rbac';
import type { UserProfile } from '../types/domain';

export interface RegisterMemberInput {
  fullName: string;
  email: string;
  phone: string;
  password: string;
  confirmPassword: string;
  termsAccepted: boolean;
}

export function validateRegistrationInput(
  input: RegisterMemberInput
): Record<string, string> {
  const errors: Record<string, string> = {};
  if (input.fullName.trim().length < 2 || input.fullName.trim().length > 120) {
    errors.fullName = 'Full name must be between 2 and 120 characters.';
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())) {
    errors.email = 'Please enter a valid email address.';
  }
  if (!/^[+]?[0-9\s\-()]{8,20}$/.test(input.phone.trim())) {
    errors.phone = 'Please enter a valid mobile number (8–20 digits).';
  }
  if (input.password.length < 8) {
    errors.password = 'Password must be at least 8 characters long.';
  } else if (!/[A-Z]/.test(input.password) || !/[0-9]/.test(input.password)) {
    errors.password = 'Password must include at least one uppercase letter and one number.';
  }
  if (input.password !== input.confirmPassword) {
    errors.confirmPassword = 'Passwords do not match.';
  }
  if (!input.termsAccepted) {
    errors.termsAccepted =
      'You must accept the draft Terms and Conditions and Privacy Policy to register.';
  }
  return errors;
}

export function mapFirebaseAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: string }).code)
      : '';

  switch (code) {
    case 'auth/email-already-in-use':
      return 'An account with this email address is already registered.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email address or password. Please verify your credentials.';
    case 'auth/weak-password':
      return 'Password does not meet security requirements. Use at least 8 characters.';
    case 'auth/too-many-requests':
      return 'Too many authentication attempts. Please wait a few minutes and try again.';
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not yet enabled in Firebase Console. Enable it under Authentication → Sign-in method, or sign in with Google below.';
    case 'auth/popup-closed-by-user':
      return 'Sign-in popup was closed before completing authentication.';
    case 'auth/requires-recent-login':
      return 'Please re-enter your current password to confirm this security change.';
    default:
      return error instanceof Error ? error.message : 'Authentication request failed.';
  }
}

/**
 * Ensures a Firestore `/users/{uid}` profile exists for an authenticated Firebase user.
 * SECURITY (Phase 2H.2): Always assigns role === 'MEMBER' on document creation. Client cannot
 * assign elevated roles, and email-only Super Admin elevation has been permanently removed from
 * Firestore rules, backend token checks, and client resolution. Initial SUPER_ADMIN status is
 * established exclusively via the one-time server-side bootstrap endpoint after Google Sign-In.
 */
async function ensureMemberProfileDocument(
  firebaseUser: User,
  overrides?: { fullName?: string; phone?: string; termsAccepted?: boolean }
): Promise<void> {
  if (!isFirebaseClientConfigured() || !db) {
    throw new Error(
      'Firebase Firestore is unavailable because client configuration is missing or invalid for this environment.'
    );
  }
  const userRef = doc(db, 'users', firebaseUser.uid);
  const path = `users/${firebaseUser.uid}`;

  try {
    const existing = await getDoc(userRef);
    if (existing.exists()) {
      return;
    }

    // Never auto-create a client MEMBER profile for the designated bootstrap Super Admin email
    // (whether emailVerified is true or false). The initial Super Admin profile must be created
    // exclusively by the server-side one-time bootstrap endpoint after Google Sign-In.
    if (isBootstrappedSuperAdminEmail(firebaseUser.email)) {
      return;
    }

    const displayName = (
      overrides?.fullName ||
      firebaseUser.displayName ||
      firebaseUser.email?.split('@')[0] ||
      'Member'
    )
      .trim()
      .slice(0, 120);

    const payload: Record<string, unknown> = {
      uid: firebaseUser.uid,
      email: (firebaseUser.email || '').toLowerCase(),
      displayName: displayName.length >= 2 ? displayName : 'ALFA Member',
      role: 'MEMBER', // Strictly enforced by firestore.rules on create
      status: 'ACTIVE',
      emailVerified: firebaseUser.emailVerified === true,
      termsAccepted: overrides?.termsAccepted ?? true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    if (overrides?.phone && overrides.phone.trim()) {
      payload.phone = overrides.phone.trim().slice(0, 20);
    }

    await setDoc(userRef, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function registerWithEmail(input: RegisterMemberInput): Promise<User> {
  const errors = validateRegistrationInput(input);
  if (Object.keys(errors).length > 0) {
    throw new Error(Object.values(errors)[0]);
  }

  // Block ordinary email/password self-registration for the designated bootstrap Super Admin
  // account so it cannot create a MEMBER profile prior to the Google-authenticated bootstrap.
  if (isBootstrappedSuperAdminEmail(input.email)) {
    throw new Error(
      'This administrative account cannot register via ordinary member signup. Sign in with Google and complete the one-time server bootstrap.'
    );
  }

  if (!isFirebaseClientConfigured() || !auth) {
    throw new Error(
      'Firebase authentication is unavailable because client configuration is missing or invalid for this environment.'
    );
  }

  const credential = await createUserWithEmailAndPassword(
    auth,
    input.email.trim().toLowerCase(),
    input.password
  );

  await updateProfile(credential.user, {
    displayName: input.fullName.trim().slice(0, 120),
  });

  await ensureMemberProfileDocument(credential.user, {
    fullName: input.fullName,
    phone: input.phone,
    termsAccepted: input.termsAccepted,
  });

  try {
    await sendEmailVerification(credential.user);
  } catch {
    // Do not block registration if verification email dispatch throttles in dev
  }

  return credential.user;
}

export async function loginWithEmail(email: string, password: string): Promise<User> {
  if (!isFirebaseClientConfigured() || !auth) {
    throw new Error(
      'Firebase authentication is unavailable because client configuration is missing or invalid for this environment.'
    );
  }
  const credential = await signInWithEmailAndPassword(
    auth,
    email.trim().toLowerCase(),
    password
  );
  await ensureMemberProfileDocument(credential.user);
  return credential.user;
}

export async function loginWithGoogle(): Promise<User> {
  if (!isFirebaseClientConfigured() || !auth) {
    throw new Error(
      'Firebase authentication is unavailable because client configuration is missing or invalid for this environment.'
    );
  }
  const credential = await signInWithPopup(auth, googleProvider);
  await ensureMemberProfileDocument(credential.user, {
    fullName: credential.user.displayName || undefined,
    termsAccepted: true,
  });
  return credential.user;
}

export async function sendResetPasswordEmail(email: string): Promise<void> {
  if (!isFirebaseClientConfigured() || !auth) {
    throw new Error(
      'Firebase authentication is unavailable because client configuration is missing or invalid for this environment.'
    );
  }
  await sendPasswordResetEmail(auth, email.trim().toLowerCase());
}

export async function resendVerificationEmail(): Promise<void> {
  if (!isFirebaseClientConfigured() || !auth) {
    throw new Error(
      'Firebase authentication is unavailable because client configuration is missing or invalid for this environment.'
    );
  }
  if (!auth.currentUser) {
    throw new Error('No authenticated user session found.');
  }
  await sendEmailVerification(auth.currentUser);
}

export async function changeMemberPassword(
  currentPassword: string,
  newPassword: string
): Promise<void> {
  if (!isFirebaseClientConfigured() || !auth) {
    throw new Error(
      'Firebase authentication is unavailable because client configuration is missing or invalid for this environment.'
    );
  }
  const user = auth.currentUser;
  if (!user || !user.email) {
    throw new Error('You must be signed in to change your password.');
  }
  if (newPassword.length < 8 || !/[A-Z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
    throw new Error(
      'New password must be at least 8 characters and include an uppercase letter and a number.'
    );
  }

  const credential = EmailAuthProvider.credential(user.email, currentPassword);
  await reauthenticateWithCredential(user, credential);
  await updatePassword(user, newPassword);
}

export async function logoutMember(): Promise<void> {
  if (!isFirebaseClientConfigured() || !auth) {
    return;
  }
  await signOut(auth);
}

/**
 * Resolves effective client UI role strictly from an authoritative loaded ACTIVE profile:
 * - Unverified users, missing/null profiles, transient profile-fetch errors, or non-ACTIVE
 *   statuses ALWAYS fail closed to 'MEMBER'.
 * - The frontend NEVER independently elevates the bootstrap email to 'SUPER_ADMIN'.
 *   Initial Super Admin status must be established exclusively via the server bootstrap endpoint.
 */
export function resolveEffectiveClientRole(
  profile: UserProfile | null,
  user: User | null,
  profileError: string | null = null
) {
  if (!user?.emailVerified || profileError || !profile) {
    return 'MEMBER' as const;
  }
  if (profile.status !== 'ACTIVE') {
    return 'MEMBER' as const;
  }
  return profile.role;
}
