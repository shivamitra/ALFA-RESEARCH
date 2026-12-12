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
} from 'firebase/firestore';
import {
  db,
  handleFirestoreError,
  isFirebaseClientConfigured,
  OperationType,
} from '../lib/firebase';
import type { EnquiryCategory, EnquiryStatus } from '../types/domain';

export interface StoredFirestoreEnquiry {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  category: EnquiryCategory;
  subject: string;
  message: string;
  status: EnquiryStatus;
  source: 'public_contact_form' | 'member_portal';
  assignedToUid?: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * Lists recent enquiries for authorized active Support Staff / Admin / Super Admin accounts only.
 * Enforces bounded pagination (<= 50) matching Firestore security rules.
 */
export async function listEnquiriesForStaff(maxRows = 25): Promise<StoredFirestoreEnquiry[]> {
  if (!isFirebaseClientConfigured() || !db) {
    throw new Error(
      'Firebase Firestore is unavailable because client configuration is missing or invalid for this environment.'
    );
  }
  const safeLimit = Math.min(Math.max(1, Math.floor(maxRows)), 50);
  const path = 'enquiries';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(safeLimit));
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => {
      const data = docSnap.data();
      return {
        id: docSnap.id,
        fullName: String(data.fullName ?? ''),
        email: String(data.email ?? ''),
        phone: String(data.phone ?? ''),
        category: data.category,
        subject: String(data.subject ?? ''),
        message: String(data.message ?? ''),
        status: data.status,
        source: data.source,
        assignedToUid: typeof data.assignedToUid === 'string' ? data.assignedToUid : undefined,
        createdAt:
          data.createdAt instanceof Timestamp
            ? data.createdAt.toDate().toISOString()
            : new Date().toISOString(),
        updatedAt:
          data.updatedAt instanceof Timestamp
            ? data.updatedAt.toDate().toISOString()
            : new Date().toISOString(),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Updates enquiry status by authorized active Support Staff.
 * NOTE: Direct client writes to `/enquiries` on create and `/auditLogs` are blocked by
 * Firestore security rules; enquiry creation and trusted audit logging are handled server-side.
 */
export async function updateEnquiryStatus(params: {
  enquiryId: string;
  nextStatus: EnquiryStatus;
  assignedToUid?: string;
}): Promise<void> {
  if (!isFirebaseClientConfigured() || !db) {
    throw new Error(
      'Firebase Firestore is unavailable because client configuration is missing or invalid for this environment.'
    );
  }
  const path = `enquiries/${params.enquiryId}`;
  try {
    const updatePayload: Record<string, unknown> = {
      status: params.nextStatus,
      updatedAt: serverTimestamp(),
    };
    if (params.assignedToUid) {
      updatePayload.assignedToUid = params.assignedToUid;
    }

    await updateDoc(doc(db, 'enquiries', params.enquiryId), updatePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
