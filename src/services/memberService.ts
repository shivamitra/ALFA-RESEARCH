import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  db,
  handleFirestoreError,
  isFirebaseClientConfigured,
  OperationType,
} from '../lib/firebase';
import type {
  EducationalStudy,
  NotificationRecord,
  ResearchStatus,
  ServerSessionInfo,
} from '../types/domain';

function timestampToIso(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string') {
    return value;
  }
  return new Date().toISOString();
}

export interface ServerSessionResponse {
  ok: boolean;
  status: number;
  session: ServerSessionInfo | null;
  error?: string;
  message?: string;
}

/**
 * Verifies the active Firebase ID token against `/api/auth/me` to confirm
 * server-authoritative role, active status, and permissions.
 */
export async function fetchServerSession(
  getIdToken: (forceRefresh?: boolean) => Promise<string | null>,
  forceRefresh = false
): Promise<ServerSessionResponse> {
  try {
    const token = await getIdToken(forceRefresh);
    if (!token) {
      return {
        ok: false,
        status: 401,
        session: null,
        error: 'UNAUTHENTICATED',
        message: 'No active authentication token available.',
      };
    }

    const res = await fetch('/api/auth/me', {
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
    });

    const data = (await res.json()) as Partial<ServerSessionInfo> & {
      error?: string;
      message?: string;
    };

    if (!res.ok || !data.uid || !data.role || !data.status) {
      return {
        ok: false,
        status: res.status,
        session: null,
        error: data.error ?? 'SESSION_VERIFICATION_FAILED',
        message: data.message ?? 'Unable to verify member session with backend API.',
      };
    }

    return {
      ok: true,
      status: res.status,
      session: {
        uid: data.uid,
        email: String(data.email ?? ''),
        emailVerified: Boolean(data.emailVerified),
        role: data.role,
        status: data.status,
        roleSource: String(data.roleSource ?? 'firestore_profile'),
        permissions: Array.isArray(data.permissions) ? data.permissions : [],
      },
    };
  } catch {
    return {
      ok: false,
      status: 0,
      session: null,
      error: 'NETWORK_ERROR',
      message: 'Backend session verification endpoint is currently unreachable.',
    };
  }
}

/**
 * Queries `/api/regulated/research-calls` to verify that regulated research remains
 * strictly gated on the server while in Development / Educational Mode.
 */
export async function checkRegulatedResearchLock(
  getIdToken?: (forceRefresh?: boolean) => Promise<string | null>
): Promise<{ locked: boolean; httpStatus: number; errorCode: string; message: string }> {
  try {
    const token = getIdToken ? await getIdToken(false) : null;
    const res = await fetch('/api/regulated/research-calls', {
      headers: {
        Accept: 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });
    const data = (await res.json()) as { error?: string; message?: string };
    return {
      locked: !res.ok,
      httpStatus: res.status,
      errorCode: data.error ?? (res.ok ? 'UNLOCKED' : 'REGULATORY_GATE_LOCKED'),
      message:
        data.message ??
        'Regulated research distribution remains disabled in Development / Educational Mode.',
    };
  } catch {
    return {
      locked: true,
      httpStatus: 0,
      errorCode: 'GATE_CHECK_UNAVAILABLE',
      message: 'Regulated research remains locked by default fail-closed compliance controls.',
    };
  }
}

/**
 * Lists owner-scoped member notifications matching `/notifications` rules
 * and `(uid ASC, createdAt DESC)` composite index.
 */
export async function listOwnNotifications(uid: string): Promise<NotificationRecord[]> {
  if (!uid) return [];
  if (!isFirebaseClientConfigured() || !db) {
    throw new Error(
      'Firebase Firestore is unavailable because client configuration is missing or invalid for this environment.'
    );
  }
  const path = 'notifications';
  try {
    const q = query(
      collection(db, path),
      where('uid', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(20)
    );
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => {
      const data = docSnap.data();
      const cat = data.category;
      const category: NotificationRecord['category'] =
        cat === 'compliance' || cat === 'editorial' || cat === 'research' || cat === 'account'
          ? cat
          : 'account';
      return {
        id: docSnap.id,
        uid: String(data.uid ?? uid),
        title: String(data.title ?? ''),
        body: String(data.body ?? ''),
        category,
        read: Boolean(data.read),
        createdAt: timestampToIso(data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Marks an owner-scoped notification as read (`affectedKeys().hasOnly(['read', 'updatedAt'])`).
 */
export async function markNotificationAsRead(notificationId: string): Promise<void> {
  if (!isFirebaseClientConfigured() || !db) {
    throw new Error(
      'Firebase Firestore is unavailable because client configuration is missing or invalid for this environment.'
    );
  }
  const path = `notifications/${notificationId}`;
  try {
    await updateDoc(doc(db, 'notifications', notificationId), {
      read: true,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Fetches published educational articles from `/articles` (`published == true`).
 * Uses a single equality filter so no extra composite index is required.
 */
export async function listPublishedFirestoreArticles(): Promise<EducationalStudy[]> {
  if (!isFirebaseClientConfigured() || !db) {
    return [];
  }
  const path = 'articles';
  try {
    const q = query(collection(db, path), where('published', '==', true), limit(25));
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => {
      const data = docSnap.data();
      const title = String(data.title ?? 'Educational Note');
      const excerpt = String(data.excerpt ?? '');
      return {
        id: docSnap.id,
        slug: String(data.slug ?? docSnap.id),
        kind: 'firestore_article',
        title,
        subtitle: excerpt,
        category: String(data.category ?? 'Market Structure'),
        riskClassification: 'Educational / Informational',
        publishedLabel: 'Published Educational Monograph',
        excerpt,
        keyTakeaways: [
          'Published to the ALFA RESEARCH Educational Insights archive.',
          'Provided strictly for conceptual market literacy and framework review.',
        ],
        sections: [
          {
            heading: 'Overview',
            paragraphs: [excerpt],
          },
        ],
        disclaimerNote:
          'Educational publication only. Contains no stock-specific recommendation, return projection, or regulated investment advice.',
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Fetches illustrative demonstration research records (`isIllustrativeDemo == true`, `status == 'Published'`)
 * strictly for verified ACTIVE members, respecting `researchCalls` security rules.
 * Never requests non-demo regulated research calls.
 */
export async function listIllustrativeDemoStudies(
  isVerifiedActive: boolean
): Promise<EducationalStudy[]> {
  if (!isVerifiedActive || !isFirebaseClientConfigured() || !db) {
    return [];
  }
  const path = 'researchCalls';
  try {
    const q = query(
      collection(db, path),
      where('isIllustrativeDemo', '==', true),
      where('status', '==', 'Published'),
      limit(15)
    );
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => {
      const data = docSnap.data();
      const symbol = String(data.symbol ?? '');
      const exchange = data.exchange === 'BSE' ? 'BSE' : 'NSE';
      const instrumentName = String(data.instrumentName ?? symbol);
      const status = String(data.status ?? 'Published') as ResearchStatus;
      return {
        id: docSnap.id,
        slug: `demo-${docSnap.id}`,
        kind: 'illustrative_demo',
        title: `${instrumentName} (${exchange}: ${symbol}) — Illustrative Study Format`,
        subtitle:
          'Illustrative demonstration template showing how structured research documentation is organized.',
        category: String(data.category ?? 'EQUITY_SWING'),
        horizon: String(data.investmentHorizon ?? 'Illustrative Horizon'),
        riskClassification: String(data.riskClassification ?? 'Moderate'),
        publishedLabel: 'Illustrative Demonstration Record',
        excerpt: String(data.rationale ?? ''),
        keyTakeaways: [
          'Strictly an illustrative demonstration structure — not an active trade recommendation.',
          `Documented risk classification: ${String(data.riskClassification ?? 'Moderate')}.`,
          `Illustrative horizon framing: ${String(data.investmentHorizon ?? 'Structured horizon')}.`,
        ],
        sections: [
          {
            heading: 'Illustrative Analytical Rationale',
            paragraphs: [String(data.rationale ?? '')],
            marginNote: {
              label: 'Demonstration Guardrail',
              text: 'Numeric parameters shown on illustrative records are structural formatting examples only.',
            },
          },
        ],
        disclaimerNote:
          'Illustrative demonstration record only. ALFA RESEARCH operates in Development / Educational Mode and does not issue live stock recommendations or return projections.',
        firestoreCallMeta: {
          symbol,
          exchange,
          entryMin: Number(data.entryMin ?? 0),
          entryMax: Number(data.entryMax ?? 0),
          stopLoss: Number(data.stopLoss ?? 0),
          status,
          revisionNumber: Number(data.revisionNumber ?? 1),
          isIllustrativeDemo: true,
        },
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}
