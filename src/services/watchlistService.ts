import {
  addDoc,
  collection,
  deleteDoc,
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
import type { WatchlistItem } from '../types/domain';

export const WATCHLIST_EXCHANGES = ['NSE', 'BSE'] as const;
export type WatchlistExchange = (typeof WATCHLIST_EXCHANGES)[number];

export const WATCHLIST_CATEGORIES = [
  'Core Equity',
  'Sectoral Thematic',
  'Mid-Cap Value',
  'Special Situations',
  'Macro & Fixed Income',
  'Technical Structure',
  'Derivatives Education',
  'Volatility & Regimes',
  'Market Structure',
  'Risk Management',
  'Framework Modules',
] as const;

const WATCHLIST_CATEGORY_ALIASES: Record<string, (typeof WATCHLIST_CATEGORIES)[number]> = {
  'core equity': 'Core Equity',
  equity_cash: 'Core Equity',
  equity_swing: 'Core Equity',
  equity_positional: 'Core Equity',
  'sectoral thematic': 'Sectoral Thematic',
  'mid-cap value': 'Mid-Cap Value',
  'special situations': 'Special Situations',
  'macro & fixed income': 'Macro & Fixed Income',
  'macro & cycles': 'Macro & Fixed Income',
  'technical structure': 'Technical Structure',
  'technical analysis': 'Technical Structure',
  'derivatives education': 'Derivatives Education',
  futures: 'Derivatives Education',
  options: 'Derivatives Education',
  futures_options: 'Derivatives Education',
  'volatility & regimes': 'Volatility & Regimes',
  'market structure': 'Market Structure',
  'risk management': 'Risk Management',
  'framework modules': 'Framework Modules',
};

export const WATCHLIST_LIMITS = {
  symbolMin: 1,
  symbolMax: 32,
  symbolPattern: /^[A-Z0-9_.\-&]{1,32}$/,
  instrumentNameMin: 2,
  instrumentNameMax: 120,
  categoryMin: 2,
  categoryMax: 60,
  notesMax: 500,
  maxItemsPerMember: 50,
} as const;

export interface CreateWatchlistInput {
  symbol: string;
  exchange: WatchlistExchange;
  instrumentName: string;
  category: string;
  notes?: string;
}

export interface UpdateWatchlistInput {
  category: string;
  notes?: string;
}

function sanitizePlainText(value: string): string {
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
}

export function normalizeWatchlistSymbol(raw: string): string {
  return sanitizePlainText(raw).toUpperCase().replace(/\s+/g, '');
}

/**
 * Normalizes study and watchlist category labels consistently while preserving
 * any legitimate custom/legacy categories within Firestore length bounds.
 */
export function normalizeWatchlistCategory(rawCategory: string): string {
  const cleaned = sanitizePlainText(rawCategory).slice(0, WATCHLIST_LIMITS.categoryMax);
  if (!cleaned) {
    return WATCHLIST_CATEGORIES[0];
  }
  const lower = cleaned.toLowerCase();
  if (WATCHLIST_CATEGORY_ALIASES[lower]) {
    return WATCHLIST_CATEGORY_ALIASES[lower];
  }
  const canonical = WATCHLIST_CATEGORIES.find((cat) => cat.toLowerCase() === lower);
  return canonical ?? cleaned;
}

/**
 * Combines canonical watchlist categories with any existing item categories so
 * saved research bookmarks remain filterable and editable without silently
 * snapping to another category.
 */
export function buildAvailableWatchlistCategories(
  items: ReadonlyArray<Pick<WatchlistItem, 'category'>>,
  currentCategory?: string
): string[] {
  const seen = new Set<string>(WATCHLIST_CATEGORIES);
  const result: string[] = [...WATCHLIST_CATEGORIES];

  const appendIfMissing = (raw: string | undefined) => {
    if (!raw) return;
    const cleaned = sanitizePlainText(raw).slice(0, WATCHLIST_LIMITS.categoryMax);
    if (!cleaned || seen.has(cleaned)) return;
    seen.add(cleaned);
    result.push(cleaned);
  };

  for (const item of items) {
    appendIfMissing(item.category);
  }
  appendIfMissing(currentCategory);

  return result;
}

export function hasDuplicateWatchlistEntry(
  items: ReadonlyArray<Pick<WatchlistItem, 'symbol' | 'exchange'>>,
  symbol: string,
  exchange: string
): boolean {
  const normalized = normalizeWatchlistSymbol(symbol);
  if (!normalized) return false;
  return items.some(
    (item) => normalizeWatchlistSymbol(item.symbol) === normalized && item.exchange === exchange
  );
}

export function validateCreateWatchlistInput(
  input: CreateWatchlistInput,
  existingItems: ReadonlyArray<Pick<WatchlistItem, 'symbol' | 'exchange'>> = []
): Record<string, string> {
  const errors: Record<string, string> = {};
  const symbol = normalizeWatchlistSymbol(input.symbol);
  const instrumentName = sanitizePlainText(input.instrumentName);
  const category = sanitizePlainText(input.category);
  const notes = sanitizePlainText(input.notes ?? '');

  if (
    symbol.length < WATCHLIST_LIMITS.symbolMin ||
    symbol.length > WATCHLIST_LIMITS.symbolMax ||
    !WATCHLIST_LIMITS.symbolPattern.test(symbol)
  ) {
    errors.symbol =
      'Enter a valid NSE/BSE ticker symbol (1–32 characters: A-Z, 0-9, ., _, -, &).';
  }

  if (!WATCHLIST_EXCHANGES.includes(input.exchange)) {
    errors.exchange = 'Exchange must be NSE or BSE.';
  }

  if (
    !errors.symbol &&
    !errors.exchange &&
    existingItems.length > 0 &&
    hasDuplicateWatchlistEntry(existingItems, symbol, input.exchange)
  ) {
    errors.symbol = `${input.exchange}: ${symbol} is already in your personal watchlist.`;
  }

  if (
    instrumentName.length < WATCHLIST_LIMITS.instrumentNameMin ||
    instrumentName.length > WATCHLIST_LIMITS.instrumentNameMax
  ) {
    errors.instrumentName = 'Instrument name must be between 2 and 120 characters.';
  }

  if (
    category.length < WATCHLIST_LIMITS.categoryMin ||
    category.length > WATCHLIST_LIMITS.categoryMax
  ) {
    errors.category = 'Study category must be between 2 and 60 characters.';
  }

  if (notes.length > WATCHLIST_LIMITS.notesMax) {
    errors.notes = `Study notes must be ${WATCHLIST_LIMITS.notesMax} characters or fewer.`;
  }

  return errors;
}

export function validateUpdateWatchlistInput(
  input: UpdateWatchlistInput
): Record<string, string> {
  const errors: Record<string, string> = {};
  const category = sanitizePlainText(input.category);
  const notes = sanitizePlainText(input.notes ?? '');

  if (
    category.length < WATCHLIST_LIMITS.categoryMin ||
    category.length > WATCHLIST_LIMITS.categoryMax
  ) {
    errors.category = 'Study category must be between 2 and 60 characters.';
  }

  if (notes.length > WATCHLIST_LIMITS.notesMax) {
    errors.notes = `Study notes must be ${WATCHLIST_LIMITS.notesMax} characters or fewer.`;
  }

  return errors;
}

function timestampToIso(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string') {
    return value;
  }
  return new Date().toISOString();
}

/**
 * Lists owner-scoped personal watchlist items matching `/watchlists` security rules
 * and the `(uid ASC, createdAt DESC)` composite index in `firestore.indexes.json`.
 */
export async function listOwnWatchlist(uid: string): Promise<WatchlistItem[]> {
  if (!uid) return [];
  if (!isFirebaseClientConfigured() || !db) {
    throw new Error(
      'Firebase Firestore is unavailable because client configuration is missing or invalid for this environment.'
    );
  }
  const path = 'watchlists';
  try {
    const q = query(
      collection(db, path),
      where('uid', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(WATCHLIST_LIMITS.maxItemsPerMember)
    );
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => {
      const data = docSnap.data();
      return {
        id: docSnap.id,
        uid: String(data.uid ?? uid),
        symbol: String(data.symbol ?? ''),
        exchange: data.exchange === 'BSE' ? 'BSE' : 'NSE',
        instrumentName: String(data.instrumentName ?? ''),
        category: String(data.category ?? 'Core Equity'),
        notes: typeof data.notes === 'string' ? data.notes : '',
        createdAt: timestampToIso(data.createdAt),
        updatedAt: timestampToIso(data.updatedAt ?? data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Creates a strictly owner-scoped watchlist record adhering to `isValidWatchlistItem`
 * in `firestore.rules` (only permitted fields + serverTimestamp()), preventing duplicate
 * (exchange, symbol) entries across all member workflows.
 */
export async function addWatchlistItem(
  uid: string,
  input: CreateWatchlistInput
): Promise<string> {
  const errors = validateCreateWatchlistInput(input);
  if (Object.keys(errors).length > 0) {
    throw new Error(Object.values(errors)[0]);
  }
  if (!isFirebaseClientConfigured() || !db) {
    throw new Error(
      'Firebase Firestore is unavailable because client configuration is missing or invalid for this environment.'
    );
  }

  const symbol = normalizeWatchlistSymbol(input.symbol);
  const existing = await listOwnWatchlist(uid);
  if (hasDuplicateWatchlistEntry(existing, symbol, input.exchange)) {
    throw new Error(`${input.exchange}: ${symbol} is already in your personal watchlist.`);
  }
  if (existing.length >= WATCHLIST_LIMITS.maxItemsPerMember) {
    throw new Error(
      `Personal watchlist limit (${WATCHLIST_LIMITS.maxItemsPerMember} instruments) reached.`
    );
  }

  const instrumentName = sanitizePlainText(input.instrumentName).slice(
    0,
    WATCHLIST_LIMITS.instrumentNameMax
  );
  const category = normalizeWatchlistCategory(input.category);
  const notes = sanitizePlainText(input.notes ?? '').slice(0, WATCHLIST_LIMITS.notesMax);

  const path = 'watchlists';
  try {
    const docRef = await addDoc(collection(db, path), {
      uid,
      symbol,
      exchange: input.exchange,
      instrumentName,
      category,
      notes,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return docRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

/**
 * Updates strictly permitted mutable fields (`category`, `notes`, `updatedAt`)
 * matching `incoming().diff(existing()).affectedKeys().hasOnly(['category', 'notes', 'updatedAt'])`.
 */
export async function updateWatchlistItem(
  itemId: string,
  input: UpdateWatchlistInput
): Promise<void> {
  const errors = validateUpdateWatchlistInput(input);
  if (Object.keys(errors).length > 0) {
    throw new Error(Object.values(errors)[0]);
  }
  if (!isFirebaseClientConfigured() || !db) {
    throw new Error(
      'Firebase Firestore is unavailable because client configuration is missing or invalid for this environment.'
    );
  }

  const category = normalizeWatchlistCategory(input.category);
  const notes = sanitizePlainText(input.notes ?? '').slice(0, WATCHLIST_LIMITS.notesMax);
  const path = `watchlists/${itemId}`;

  try {
    await updateDoc(doc(db, 'watchlists', itemId), {
      category,
      notes,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Removes an owner-scoped watchlist entry.
 */
export async function deleteWatchlistItem(itemId: string): Promise<void> {
  if (!isFirebaseClientConfigured() || !db) {
    throw new Error(
      'Firebase Firestore is unavailable because client configuration is missing or invalid for this environment.'
    );
  }
  const path = `watchlists/${itemId}`;
  try {
    await deleteDoc(doc(db, 'watchlists', itemId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
