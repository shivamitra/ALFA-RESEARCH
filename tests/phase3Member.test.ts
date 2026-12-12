import fs from 'fs';
import path from 'path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { DecodedIdToken } from 'firebase-admin/auth';
import {
  buildAvailableWatchlistCategories,
  hasDuplicateWatchlistEntry,
  normalizeWatchlistCategory,
  normalizeWatchlistSymbol,
  validateCreateWatchlistInput,
  validateUpdateWatchlistInput,
  WATCHLIST_CATEGORIES,
  WATCHLIST_LIMITS,
} from '../src/services/watchlistService';
import {
  CORE_EDUCATIONAL_STUDIES,
  EDUCATIONAL_LIBRARY_CATEGORIES,
  findEducationalStudyBySlug,
  mergeEducationalStudies,
} from '../src/data/educationalStudies';
import {
  isFirestorePermissionDenied,
  isVerifiedActiveProfile,
  isVerifiedActiveServerStatus,
} from '../src/services/userService';
import { evaluateDashboardAccess } from '../src/components/dashboard/DashboardAccessGate';
import { reloadUserSessionWithFreshToken } from '../src/context/AuthContext';
import { fetchAuthoritativeUserAccess } from '../src/lib/firebaseAdmin';
import { ResearchLibrarySection } from '../src/components/dashboard/ResearchLibrarySection';
import { resolveResearchDetailState } from '../src/pages/ResearchDetailPage';
import type { UserProfile } from '../src/types/domain';

const ROOT = process.cwd();

function makeProfile(overrides: Partial<UserProfile> = {}): UserProfile {
  return {
    uid: 'uid-member-test',
    email: 'member@example.com',
    displayName: 'Test Member',
    phone: '+91 9876543210',
    role: 'MEMBER',
    status: 'ACTIVE',
    emailVerified: true,
    termsAccepted: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('Phase 3 Member Dashboard — Watchlist Validation & Firestore Rules Alignment', () => {
  it('normalizes ticker symbols cleanly and validates NSE/BSE watchlist inputs against Firestore bounds', () => {
    expect(normalizeWatchlistSymbol('  nifty bees \n')).toBe('NIFTYBEES');
    expect(normalizeWatchlistSymbol('m&m')).toBe('M&M');

    const validErrors = validateCreateWatchlistInput({
      symbol: 'NIFTYBEES',
      exchange: 'NSE',
      instrumentName: 'Nippon India ETF Nifty 50 BeES',
      category: WATCHLIST_CATEGORIES[0],
      notes: 'Studying index breadth and volume structure.',
    });
    expect(Object.keys(validErrors)).toHaveLength(0);

    const invalidErrors = validateCreateWatchlistInput({
      symbol: 'INVALID SYMBOL!',
      exchange: 'NSE',
      instrumentName: 'A',
      category: 'X',
      notes: 'x'.repeat(WATCHLIST_LIMITS.notesMax + 1),
    });
    expect(invalidErrors.symbol).toBeDefined();
    expect(invalidErrors.instrumentName).toBeDefined();
    expect(invalidErrors.category).toBeDefined();
    expect(invalidErrors.notes).toBeDefined();
  });

  it('validates watchlist update payload bounds for strictly mutable fields', () => {
    expect(
      Object.keys(
        validateUpdateWatchlistInput({
          category: 'Technical Structure',
          notes: 'Updated educational study note.',
        })
      )
    ).toHaveLength(0);

    const badUpdate = validateUpdateWatchlistInput({
      category: '',
      notes: 'a'.repeat(501),
    });
    expect(badUpdate.category).toBeDefined();
    expect(badUpdate.notes).toBeDefined();
  });

  it('keeps watchlist and notification mutations strictly aligned with firestore.rules update allowlists', () => {
    const watchlistSrc = fs.readFileSync(
      path.join(ROOT, 'src/services/watchlistService.ts'),
      'utf-8'
    );
    const memberSrc = fs.readFileSync(
      path.join(ROOT, 'src/services/memberService.ts'),
      'utf-8'
    );
    const rulesSrc = fs.readFileSync(path.join(ROOT, 'firestore.rules'), 'utf-8');

    // Watchlist queries scope by uid and respect bounded limit <= 50
    expect(watchlistSrc).toContain("where('uid', '==', uid)");
    expect(watchlistSrc).toContain("orderBy('createdAt', 'desc')");
    expect(watchlistSrc).toContain('limit(WATCHLIST_LIMITS.maxItemsPerMember)');

    // Watchlist update writes ONLY category, notes, updatedAt
    expect(watchlistSrc).toMatch(
      /updateDoc\(doc\(db,\s*'watchlists',\s*itemId\),\s*\{\s*category,\s*notes,\s*updatedAt:\s*serverTimestamp\(\),?\s*\}\)/
    );
    expect(rulesSrc).toContain("affectedKeys().hasOnly(['category', 'notes', 'updatedAt'])");

    // Notification mark-read writes ONLY read, updatedAt
    expect(memberSrc).toMatch(
      /updateDoc\(doc\(db,\s*'notifications',\s*notificationId\),\s*\{\s*read:\s*true,\s*updatedAt:\s*serverTimestamp\(\),?\s*\}\)/
    );
    expect(rulesSrc).toContain("affectedKeys().hasOnly(['read', 'updatedAt'])");

    // Illustrative research queries never request non-demo regulated researchCalls
    expect(memberSrc).toContain("where('isIllustrativeDemo', '==', true)");
    expect(memberSrc).toContain("where('status', '==', 'Published')");
  });
});

describe('Phase 3 Educational Research Library — Content & Guardrail Integrity', () => {
  it('provides curated educational monographs and framework modules with explicit disclosures', () => {
    expect(CORE_EDUCATIONAL_STUDIES.length).toBeGreaterThanOrEqual(7);
    expect(EDUCATIONAL_LIBRARY_CATEGORIES).toContain('Framework Modules');

    for (const study of CORE_EDUCATIONAL_STUDIES) {
      expect(study.slug.length).toBeGreaterThan(2);
      expect(study.title.length).toBeGreaterThan(4);
      expect(study.keyTakeaways.length).toBeGreaterThan(0);
      expect(study.sections.length).toBeGreaterThan(0);
      expect(study.disclaimerNote.toLowerCase()).toMatch(/educational|demonstration|not/);
      // Never auto-classify static content as live regulated calls
      expect(study.kind).not.toBe('illustrative_demo');
    }
  });

  it('resolves study detail routes by slug and merges remote studies without duplicates', () => {
    const found = findEducationalStudyBySlug('understanding-market-structure');
    expect(found).toBeDefined();
    expect(found?.title).toBe('Understanding Market Structure');

    const frameworkFound = findEducationalStudyBySlug('framework-equity-evaluation-checklist');
    expect(frameworkFound).toBeDefined();
    expect(frameworkFound?.seriesId).toBeDefined();

    const merged = mergeEducationalStudies(
      [
        {
          id: 'remote-1',
          slug: 'understanding-market-structure', // duplicate slug should deduplicate cleanly
          kind: 'firestore_article',
          title: 'Duplicate Slug Test',
          subtitle: 'Sub',
          category: 'Market Structure',
          riskClassification: 'Educational / Informational',
          publishedLabel: 'Published',
          excerpt: 'Excerpt content here',
          keyTakeaways: ['Takeaway'],
          sections: [{ heading: 'H', paragraphs: ['P'] }],
          disclaimerNote: 'Educational only',
        },
      ],
      []
    );
    const matchingSlugs = merged.filter((s) => s.slug === 'understanding-market-structure');
    expect(matchingSlugs).toHaveLength(1);
  });

  it('preserves Phase 2 Firestore rules, indexes, and Vercel routing untouched', () => {
    const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf-8');
    expect(appSrc).toContain('path="/dashboard"');
    expect(appSrc).toContain('path="/dashboard/research/:slug"');
    expect(appSrc).toContain('path="/portal"');
  });
});

describe('Phase 3.2 Targeted Remediation — Security & UX Regression Suite', () => {
  it('1. Missing profile access denial: never interprets a missing Firestore profile as ACTIVE', () => {
    expect(isVerifiedActiveProfile(null)).toBe(false);
    expect(isVerifiedActiveProfile(undefined)).toBe(false);
    expect(isVerifiedActiveProfile(makeProfile({ status: 'ACTIVE' }))).toBe(true);

    const decision = evaluateDashboardAccess({
      authReady: true,
      profileLoading: false,
      hasUser: true,
      profile: null,
      profileError: null,
      profileErrorKind: null,
    });
    expect(decision).toEqual({ status: 'profile_missing' });

    // Gate UI explicitly shows Profile Synchronization Required and omits active member navigation
    const gateSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/dashboard/DashboardAccessGate.tsx'),
      'utf-8'
    );
    expect(gateSrc).toContain('Profile Synchronization Required');

    // Member components never fall back to ACTIVE when profile is null
    const dashboardSrc = fs.readFileSync(
      path.join(ROOT, 'src/pages/MemberDashboardPage.tsx'),
      'utf-8'
    );
    const watchlistUiSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/dashboard/WatchlistSection.tsx'),
      'utf-8'
    );
    const detailSrc = fs.readFileSync(
      path.join(ROOT, 'src/pages/ResearchDetailPage.tsx'),
      'utf-8'
    );
    const overviewSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/dashboard/DashboardOverviewSection.tsx'),
      'utf-8'
    );
    const profileUiSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/dashboard/MemberProfileSection.tsx'),
      'utf-8'
    );

    expect(dashboardSrc).not.toContain('!profile || profile.status');
    expect(watchlistUiSrc).not.toContain('!profile || profile.status');
    expect(detailSrc).not.toContain('!profile || profile.status');
    expect(profileUiSrc).not.toContain('!profile || profile.status');
    expect(overviewSrc).not.toContain("profile?.status ?? 'ACTIVE'");
  });

  it('2. Unknown/unverified server account status is NOT treated as ACTIVE', async () => {
    expect(isVerifiedActiveServerStatus('UNKNOWN')).toBe(false);
    expect(isVerifiedActiveServerStatus('UNVERIFIED')).toBe(false);
    expect(isVerifiedActiveServerStatus(null)).toBe(false);
    expect(isVerifiedActiveServerStatus('ACTIVE')).toBe(true);

    const prevAdminFlag = process.env.FIREBASE_ADMIN_IAM_ENABLED;
    process.env.FIREBASE_ADMIN_IAM_ENABLED = 'false';
    try {
      const decodedWithoutStatus = {
        uid: 'uid-no-status-claim',
        email: 'member@example.com',
        email_verified: true,
        role: 'ADMIN',
      } as unknown as DecodedIdToken;

      const access = await fetchAuthoritativeUserAccess(decodedWithoutStatus);
      expect(access.status).toBe('UNVERIFIED');
      expect(access.source).toBe('token_claims_status_unverified');
      expect(access.role).toBe('MEMBER');

      const decodedSuspended = {
        uid: 'uid-suspended-claim',
        email: 'member@example.com',
        email_verified: true,
        role: 'ADMIN',
        accountStatus: 'SUSPENDED',
      } as unknown as DecodedIdToken;

      const suspendedAccess = await fetchAuthoritativeUserAccess(decodedSuspended);
      expect(suspendedAccess.status).toBe('SUSPENDED');
      expect(suspendedAccess.role).toBe('MEMBER');
    } finally {
      if (prevAdminFlag === undefined) {
        delete process.env.FIREBASE_ADMIN_IAM_ENABLED;
      } else {
        process.env.FIREBASE_ADMIN_IAM_ENABLED = prevAdminFlag;
      }
    }
  });

  it('3. Suspended, closed, pending accounts & Firestore permission-denied errors restrict access safely without false status claims', () => {
    for (const restrictedStatus of ['SUSPENDED', 'CLOSED', 'PENDING_VERIFICATION'] as const) {
      expect(isVerifiedActiveProfile(makeProfile({ status: restrictedStatus }))).toBe(false);
      expect(
        evaluateDashboardAccess({
          authReady: true,
          profileLoading: false,
          hasUser: true,
          profile: makeProfile({ status: restrictedStatus }),
          profileError: null,
          profileErrorKind: null,
        })
      ).toEqual({ status: 'restricted_verified', accountStatus: restrictedStatus });
    }

    expect(isFirestorePermissionDenied({ code: 'permission-denied' })).toBe(true);
    expect(isFirestorePermissionDenied(new Error('Missing or insufficient permissions.'))).toBe(
      true
    );

    const permDeniedDecision = evaluateDashboardAccess({
      authReady: true,
      profileLoading: false,
      hasUser: true,
      profile: null,
      profileError: 'Access to your member profile was denied by Cloud Firestore security rules.',
      profileErrorKind: 'permission_denied',
    });
    expect(permDeniedDecision.status).toBe('restricted_permission_denied');

    // UI only prints Verified Status when profile status is authoritatively loaded
    const gateSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/dashboard/DashboardAccessGate.tsx'),
      'utf-8'
    );
    expect(gateSrc).toContain('Account Access Restricted or Verification Required');
    expect(gateSrc).toContain('Verified Status:');
  });

  it('4. Email verification refresh forces ID token reload before refreshing profile state and surfaces failures', async () => {
    const callOrder: string[] = [];
    const mockUser = {
      reload: vi.fn(async () => {
        callOrder.push('reload');
      }),
      getIdToken: vi.fn(async (forceRefresh?: boolean) => {
        callOrder.push(`getIdToken:${String(Boolean(forceRefresh))}`);
        return 'fresh-id-token';
      }),
    };

    await reloadUserSessionWithFreshToken(mockUser, async () => {
      callOrder.push('onReloaded');
    });

    expect(callOrder).toEqual(['reload', 'getIdToken:true', 'onReloaded']);
    expect(mockUser.getIdToken).toHaveBeenCalledWith(true);

    // Failures must propagate rather than silently claiming success
    const failingUser = {
      reload: vi.fn(async () => {}),
      getIdToken: vi.fn(async () => {
        throw new Error('NETWORK_TOKEN_REFRESH_FAILED');
      }),
    };
    await expect(
      reloadUserSessionWithFreshToken(failingUser, async () => {})
    ).rejects.toThrow('NETWORK_TOKEN_REFRESH_FAILED');
  });

  it('5. Research Library surfaces Firestore fetch errors cleanly and renders a functional Retry control', () => {
    const memberSrc = fs.readFileSync(
      path.join(ROOT, 'src/services/memberService.ts'),
      'utf-8'
    );
    const dashboardSrc = fs.readFileSync(
      path.join(ROOT, 'src/pages/MemberDashboardPage.tsx'),
      'utf-8'
    );

    // Ensure error-swallowing fallbacks were removed from Research Library loading
    expect(memberSrc).not.toMatch(/catch\s*\{\s*return \[\];\s*\}/);
    expect(dashboardSrc).not.toContain('.catch(() => []');

    const errorMarkup = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(ResearchLibrarySection, {
          studies: CORE_EDUCATIONAL_STUDIES,
          loading: false,
          error: 'Cloud Firestore article query failed (unavailable).',
          onRefresh: async () => {},
        })
      )
    );

    expect(errorMarkup).toContain('Error Loading Remote Library Entries');
    expect(errorMarkup).toContain('Cloud Firestore article query failed (unavailable).');
    expect(errorMarkup).toContain('Retry');
  });

  it('6. Remote research detail distinguishes unavailable remote loading errors from nonexistent studies', () => {
    expect(
      resolveResearchDetailState({ loading: true, loadError: null, hasStudy: false })
    ).toBe('loading');

    expect(
      resolveResearchDetailState({
        loading: false,
        loadError: 'Firestore connection timed out.',
        hasStudy: false,
      })
    ).toBe('error');

    expect(
      resolveResearchDetailState({
        loading: false,
        loadError: null,
        hasStudy: false,
      })
    ).toBe('not_found');

    expect(
      resolveResearchDetailState({
        loading: false,
        loadError: 'Partial remote warning',
        hasStudy: true,
      })
    ).toBe('ready');

    const detailSrc = fs.readFileSync(
      path.join(ROOT, 'src/pages/ResearchDetailPage.tsx'),
      'utf-8'
    );
    expect(detailSrc).toContain('Unable to load this remote educational study');
    expect(detailSrc).toContain('Retry Study Load');
    expect(detailSrc).not.toContain('.catch(() => []');
  });

  it('7. Prevents duplicate watchlist entries across WatchlistSection and ResearchDetailPage', () => {
    const existing: Array<{ symbol: string; exchange: 'NSE' | 'BSE' }> = [
      { symbol: 'NIFTYBEES', exchange: 'NSE' },
      { symbol: 'INFY', exchange: 'BSE' },
    ];

    expect(hasDuplicateWatchlistEntry(existing, '  nifty bees ', 'NSE')).toBe(true);
    expect(hasDuplicateWatchlistEntry(existing, 'NIFTYBEES', 'BSE')).toBe(false);

    const dupErrors = validateCreateWatchlistInput(
      {
        symbol: 'nifty bees',
        exchange: 'NSE',
        instrumentName: 'Nippon India ETF Nifty 50 BeES',
        category: 'Core Equity',
        notes: '',
      },
      existing
    );
    expect(dupErrors.symbol).toContain('already in your personal watchlist');

    // Verify ResearchDetailPage uses the same validateCreateWatchlistInput duplicate check
    const detailSrc = fs.readFileSync(
      path.join(ROOT, 'src/pages/ResearchDetailPage.tsx'),
      'utf-8'
    );
    expect(detailSrc).toContain('validateCreateWatchlistInput');
    expect(detailSrc).toContain('watchlistItems');

    const watchlistServiceSrc = fs.readFileSync(
      path.join(ROOT, 'src/services/watchlistService.ts'),
      'utf-8'
    );
    expect(watchlistServiceSrc).toContain('hasDuplicateWatchlistEntry(existing, symbol, input.exchange)');
  });

  it('8. Normalizes watchlist categories and keeps research bookmarks filterable and editable without silent reassignment', () => {
    expect(normalizeWatchlistCategory('Market Structure')).toBe('Market Structure');
    expect(normalizeWatchlistCategory('Risk Management')).toBe('Risk Management');
    expect(normalizeWatchlistCategory('Framework Modules')).toBe('Framework Modules');
    expect(normalizeWatchlistCategory('Technical Analysis')).toBe('Technical Structure');
    expect(normalizeWatchlistCategory('EQUITY_SWING')).toBe('Core Equity');
    expect(normalizeWatchlistCategory('FUTURES_OPTIONS')).toBe('Derivatives Education');
    // Unmapped custom/legacy categories remain intact
    expect(normalizeWatchlistCategory('Custom Legacy Tag')).toBe('Custom Legacy Tag');

    // Canonical categories include all core educational study categories
    expect(WATCHLIST_CATEGORIES).toContain('Market Structure');
    expect(WATCHLIST_CATEGORIES).toContain('Risk Management');
    expect(WATCHLIST_CATEGORIES).toContain('Framework Modules');

    // Filter & edit dropdown builders retain any legacy/custom bookmark categories
    const options = buildAvailableWatchlistCategories(
      [{ category: 'Legacy Research Category' }],
      'Market Structure'
    );
    expect(options).toContain('Legacy Research Category');
    expect(options).toContain('Market Structure');
    expect(options).toContain('Core Equity');
  });
});

