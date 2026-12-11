import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestContext,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  setLogLevel,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';

const ROOT = path.resolve(process.cwd());
const RULES_PATH = path.join(ROOT, 'firestore.rules');
const TEST_PROJECT_ID = 'alfa-research-rules-test';
const FORBIDDEN_LIVE_PROJECTS = new Set(['omega-safeguard-r2sm5', 'alfa-research']);

const EMULATOR_HOST_ENV = process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8181';
const [EMULATOR_HOST, EMULATOR_PORT_STR] = EMULATOR_HOST_ENV.split(':');
const EMULATOR_PORT = Number(EMULATOR_PORT_STR || '8181');

// Strict local-only isolation guard: never allow tests to target a live Firebase project.
function assertStrictLocalEmulatorIsolation(): void {
  if (FORBIDDEN_LIVE_PROJECTS.has(TEST_PROJECT_ID)) {
    throw new Error(`SECURITY ABORT: Test project ID "${TEST_PROJECT_ID}" matches a live Firebase project.`);
  }
  if (EMULATOR_HOST !== '127.0.0.1' && EMULATOR_HOST !== 'localhost') {
    throw new Error(
      `SECURITY ABORT: FIRESTORE_EMULATOR_HOST ("${EMULATOR_HOST_ENV}") must point to localhost/127.0.0.1.`
    );
  }
  if (!Number.isInteger(EMULATOR_PORT) || EMULATOR_PORT <= 0) {
    throw new Error(`SECURITY ABORT: Invalid emulator port "${EMULATOR_PORT_STR}".`);
  }
  if (process.env.FIREBASE_PROJECT_ID && FORBIDDEN_LIVE_PROJECTS.has(process.env.FIREBASE_PROJECT_ID)) {
    throw new Error('SECURITY ABORT: Live FIREBASE_PROJECT_ID detected in emulator test environment.');
  }
}

function asDb(ctx: RulesTestContext): Firestore {
  return ctx.firestore() as unknown as Firestore;
}

const FIXED_TS = Timestamp.fromDate(new Date('2026-01-15T10:00:00.000Z'));

// Canonical actor UIDs & emails
const UIDS = {
  memberActive: 'uid-member-active',
  memberPaid: 'uid-member-paid',
  memberEdu: 'uid-member-edu',
  memberUnverified: 'uid-member-unverified',
  memberPending: 'uid-member-pending',
  memberSuspended: 'uid-member-suspended',
  memberClosed: 'uid-member-closed',
  editorActive: 'uid-editor-active',
  editorUnverified: 'uid-editor-unverified',
  supportActive: 'uid-support-active',
  supportUnverified: 'uid-support-unverified',
  adminActive: 'uid-admin-active',
  adminUnverified: 'uid-admin-unverified',
  superAdminActive: 'uid-superadmin-active',
  bootstrappedSuper: 'uid-bootstrapped-super',
  adminSuspended: 'uid-admin-suspended',
  superAdminSuspended: 'uid-superadmin-suspended',
} as const;

let testEnv: RulesTestEnvironment;

function ctxUnauth(): Firestore {
  return asDb(testEnv.unauthenticatedContext());
}

function ctxActiveMember(): Firestore {
  return asDb(
    testEnv.authenticatedContext(UIDS.memberActive, {
      email: 'member.active@alfaresearch.test',
      email_verified: true,
      role: 'MEMBER',
    })
  );
}

function ctxPaidMember(): Firestore {
  return asDb(
    testEnv.authenticatedContext(UIDS.memberPaid, {
      email: 'member.paid@alfaresearch.test',
      email_verified: true,
      role: 'MEMBER',
    })
  );
}

function ctxEduMember(): Firestore {
  return asDb(
    testEnv.authenticatedContext(UIDS.memberEdu, {
      email: 'member.edu@alfaresearch.test',
      email_verified: true,
      role: 'MEMBER',
    })
  );
}

function ctxUnverifiedMember(): Firestore {
  return asDb(
    testEnv.authenticatedContext(UIDS.memberUnverified, {
      email: 'member.unverified@alfaresearch.test',
      email_verified: false,
      role: 'MEMBER',
    })
  );
}

function ctxSuspendedMember(): Firestore {
  return asDb(
    testEnv.authenticatedContext(UIDS.memberSuspended, {
      email: 'member.suspended@alfaresearch.test',
      email_verified: true,
      role: 'MEMBER',
    })
  );
}

function ctxClosedMember(): Firestore {
  return asDb(
    testEnv.authenticatedContext(UIDS.memberClosed, {
      email: 'member.closed@alfaresearch.test',
      email_verified: true,
      role: 'MEMBER',
    })
  );
}

function ctxPendingMember(): Firestore {
  return asDb(
    testEnv.authenticatedContext(UIDS.memberPending, {
      email: 'member.pending@alfaresearch.test',
      email_verified: true,
      role: 'MEMBER',
    })
  );
}

function ctxActiveEditor(): Firestore {
  return asDb(
    testEnv.authenticatedContext(UIDS.editorActive, {
      email: 'editor.active@alfaresearch.test',
      email_verified: true,
      role: 'RESEARCH_EDITOR',
    })
  );
}

function ctxUnverifiedEditor(): Firestore {
  return asDb(
    testEnv.authenticatedContext(UIDS.editorUnverified, {
      email: 'editor.unverified@alfaresearch.test',
      email_verified: false,
      role: 'RESEARCH_EDITOR',
    })
  );
}

function ctxActiveSupport(): Firestore {
  return asDb(
    testEnv.authenticatedContext(UIDS.supportActive, {
      email: 'support.active@alfaresearch.test',
      email_verified: true,
      role: 'SUPPORT_STAFF',
    })
  );
}

function ctxUnverifiedSupport(): Firestore {
  return asDb(
    testEnv.authenticatedContext(UIDS.supportUnverified, {
      email: 'support.unverified@alfaresearch.test',
      email_verified: false,
      role: 'SUPPORT_STAFF',
    })
  );
}

function ctxActiveAdmin(): Firestore {
  return asDb(
    testEnv.authenticatedContext(UIDS.adminActive, {
      email: 'admin.active@alfaresearch.test',
      email_verified: true,
      role: 'ADMIN',
    })
  );
}

function ctxUnverifiedAdmin(): Firestore {
  return asDb(
    testEnv.authenticatedContext(UIDS.adminUnverified, {
      email: 'admin.unverified@alfaresearch.test',
      email_verified: false,
      role: 'ADMIN',
    })
  );
}

function ctxActiveSuperAdmin(): Firestore {
  return asDb(
    testEnv.authenticatedContext(UIDS.superAdminActive, {
      email: 'superadmin.active@alfaresearch.test',
      email_verified: true,
      role: 'SUPER_ADMIN',
    })
  );
}

function ctxBootstrappedSuperAdmin(email = 'SAURAV3498@GMAIL.COM', emailVerified = true): Firestore {
  return asDb(
    testEnv.authenticatedContext(UIDS.bootstrappedSuper, {
      email,
      email_verified: emailVerified,
    })
  );
}

function ctxSuspendedAdmin(): Firestore {
  // Stale custom claim still says ADMIN even though Firestore doc is SUSPENDED
  return asDb(
    testEnv.authenticatedContext(UIDS.adminSuspended, {
      email: 'admin.suspended@alfaresearch.test',
      email_verified: true,
      role: 'ADMIN',
    })
  );
}

function ctxSuspendedSuperAdmin(): Firestore {
  // Stale custom claim still says SUPER_ADMIN even though Firestore doc is SUSPENDED
  return asDb(
    testEnv.authenticatedContext(UIDS.superAdminSuspended, {
      email: 'superadmin.suspended@alfaresearch.test',
      email_verified: true,
      role: 'SUPER_ADMIN',
    })
  );
}

function makeUserDoc(
  uid: string,
  email: string,
  role: 'SUPER_ADMIN' | 'ADMIN' | 'RESEARCH_EDITOR' | 'SUPPORT_STAFF' | 'MEMBER',
  status: 'ACTIVE' | 'PENDING_VERIFICATION' | 'SUSPENDED' | 'CLOSED',
  emailVerified = true
) {
  return {
    uid,
    email,
    displayName: `Test ${role} (${uid})`,
    phone: '+919876543210',
    role,
    status,
    emailVerified,
    termsAccepted: true,
    createdAt: FIXED_TS,
    updatedAt: FIXED_TS,
  };
}

function makeResearchCallPayload(overrides: Record<string, unknown> = {}) {
  return {
    instrumentName: 'HDFC Bank Limited',
    exchange: 'NSE',
    symbol: 'HDFCBANK',
    category: 'EQUITY_SWING',
    entryMin: 1620,
    entryMax: 1645,
    stopLoss: 1580,
    investmentHorizon: '2-4 Weeks',
    rationale: 'Institutional balance sheet resilience with improving NIM trajectory and valuation support.',
    riskClassification: 'Moderate',
    status: 'Draft',
    revisionNumber: 1,
    isIllustrativeDemo: true,
    createdByUid: UIDS.editorActive,
    createdAt: FIXED_TS,
    updatedAt: FIXED_TS,
    ...overrides,
  };
}

function makeComplianceDoc(overrides: Record<string, unknown> = {}) {
  return {
    regulatoryStatus: 'DEVELOPMENT_EDUCATIONAL',
    registrationVerified: false,
    requiredDisclosuresApproved: false,
    legalReviewCompleted: false,
    paidResearchDistributionEnabled: false,
    paidSubscriptionCollectionEnabled: false,
    updatedByUid: UIDS.superAdminActive,
    updatedAt: FIXED_TS,
    ...overrides,
  };
}

function makeAuthorizedComplianceDoc(overrides: Record<string, unknown> = {}) {
  return {
    regulatoryStatus: 'AUTHORIZED_RESEARCH',
    registrationVerified: true,
    requiredDisclosuresApproved: true,
    legalReviewCompleted: true,
    paidResearchDistributionEnabled: true,
    paidSubscriptionCollectionEnabled: true,
    verificationChecklist: {
      registrationEligibilityVerified: true,
      entityDisclosuresRecorded: true,
      qualificationsVerified: true,
      complianceOfficerRecorded: true,
      clientDocumentationApproved: true,
      riskDisclosuresApproved: true,
      feeStructureApproved: true,
      auditProceduresEstablished: true,
      legalSignOffCompleted: true,
    },
    updatedByUid: UIDS.superAdminActive,
    updatedAt: FIXED_TS,
    ...overrides,
  };
}

async function seedBaseData(): Promise<void> {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = asDb(ctx);

    // 1. Seed all actor user profiles (intentionally omit bootstrappedSuper so initial bootstrap state is testable)
    await Promise.all([
      setDoc(
        doc(db, 'users', UIDS.memberActive),
        makeUserDoc(UIDS.memberActive, 'member.active@alfaresearch.test', 'MEMBER', 'ACTIVE')
      ),
      setDoc(
        doc(db, 'users', UIDS.memberPaid),
        makeUserDoc(UIDS.memberPaid, 'member.paid@alfaresearch.test', 'MEMBER', 'ACTIVE')
      ),
      setDoc(
        doc(db, 'users', UIDS.memberEdu),
        makeUserDoc(UIDS.memberEdu, 'member.edu@alfaresearch.test', 'MEMBER', 'ACTIVE')
      ),
      setDoc(
        doc(db, 'users', UIDS.memberUnverified),
        makeUserDoc(UIDS.memberUnverified, 'member.unverified@alfaresearch.test', 'MEMBER', 'ACTIVE', false)
      ),
      setDoc(
        doc(db, 'users', UIDS.memberPending),
        makeUserDoc(UIDS.memberPending, 'member.pending@alfaresearch.test', 'MEMBER', 'PENDING_VERIFICATION', true)
      ),
      setDoc(
        doc(db, 'users', UIDS.memberSuspended),
        makeUserDoc(UIDS.memberSuspended, 'member.suspended@alfaresearch.test', 'MEMBER', 'SUSPENDED')
      ),
      setDoc(
        doc(db, 'users', UIDS.memberClosed),
        makeUserDoc(UIDS.memberClosed, 'member.closed@alfaresearch.test', 'MEMBER', 'CLOSED')
      ),
      setDoc(
        doc(db, 'users', UIDS.editorActive),
        makeUserDoc(UIDS.editorActive, 'editor.active@alfaresearch.test', 'RESEARCH_EDITOR', 'ACTIVE')
      ),
      setDoc(
        doc(db, 'users', UIDS.editorUnverified),
        makeUserDoc(UIDS.editorUnverified, 'editor.unverified@alfaresearch.test', 'RESEARCH_EDITOR', 'ACTIVE', false)
      ),
      setDoc(
        doc(db, 'users', UIDS.supportActive),
        makeUserDoc(UIDS.supportActive, 'support.active@alfaresearch.test', 'SUPPORT_STAFF', 'ACTIVE')
      ),
      setDoc(
        doc(db, 'users', UIDS.supportUnverified),
        makeUserDoc(UIDS.supportUnverified, 'support.unverified@alfaresearch.test', 'SUPPORT_STAFF', 'ACTIVE', false)
      ),
      setDoc(
        doc(db, 'users', UIDS.adminActive),
        makeUserDoc(UIDS.adminActive, 'admin.active@alfaresearch.test', 'ADMIN', 'ACTIVE')
      ),
      setDoc(
        doc(db, 'users', UIDS.adminUnverified),
        makeUserDoc(UIDS.adminUnverified, 'admin.unverified@alfaresearch.test', 'ADMIN', 'ACTIVE', false)
      ),
      setDoc(
        doc(db, 'users', UIDS.superAdminActive),
        makeUserDoc(UIDS.superAdminActive, 'superadmin.active@alfaresearch.test', 'SUPER_ADMIN', 'ACTIVE')
      ),
      setDoc(
        doc(db, 'users', UIDS.adminSuspended),
        makeUserDoc(UIDS.adminSuspended, 'admin.suspended@alfaresearch.test', 'ADMIN', 'SUSPENDED')
      ),
      setDoc(
        doc(db, 'users', UIDS.superAdminSuspended),
        makeUserDoc(UIDS.superAdminSuspended, 'superadmin.suspended@alfaresearch.test', 'SUPER_ADMIN', 'SUSPENDED')
      ),
    ]);

    // 2. Seed complianceSettings/global in default DEVELOPMENT_EDUCATIONAL mode
    await setDoc(doc(db, 'complianceSettings', 'global'), makeComplianceDoc());

    // 3. Seed subscriptions (paid entitlement vs educational-access vs suspended member's old sub)
    await Promise.all([
      setDoc(doc(db, 'subscriptions', UIDS.memberPaid), {
        uid: UIDS.memberPaid,
        planId: 'equity-cash',
        billingPeriod: 'quarterly',
        status: 'ACTIVE',
        createdAt: FIXED_TS,
        updatedAt: FIXED_TS,
      }),
      setDoc(doc(db, 'subscriptions', UIDS.memberEdu), {
        uid: UIDS.memberEdu,
        planId: 'educational-access',
        billingPeriod: 'monthly',
        status: 'ACTIVE',
        createdAt: FIXED_TS,
        updatedAt: FIXED_TS,
      }),
      setDoc(doc(db, 'subscriptions', UIDS.memberSuspended), {
        uid: UIDS.memberSuspended,
        planId: 'combined-research',
        billingPeriod: 'annual',
        status: 'ACTIVE',
        createdAt: FIXED_TS,
        updatedAt: FIXED_TS,
      }),
    ]);

    // 4. Seed payments
    await Promise.all([
      setDoc(doc(db, 'payments', 'pay-paid-1'), {
        uid: UIDS.memberPaid,
        subscriptionId: UIDS.memberPaid,
        amountInr: 14999,
        currency: 'INR',
        status: 'CAPTURED',
        createdAt: FIXED_TS,
        updatedAt: FIXED_TS,
      }),
      setDoc(doc(db, 'payments', 'pay-suspended-1'), {
        uid: UIDS.memberSuspended,
        subscriptionId: UIDS.memberSuspended,
        amountInr: 24999,
        currency: 'INR',
        status: 'CAPTURED',
        createdAt: FIXED_TS,
        updatedAt: FIXED_TS,
      }),
    ]);

    // 5. Seed researchCalls (draft demo, published demo, draft regulated, published regulated, closed regulated)
    await Promise.all([
      setDoc(
        doc(db, 'researchCalls', 'call-demo-draft'),
        makeResearchCallPayload({ status: 'Draft', isIllustrativeDemo: true })
      ),
      setDoc(
        doc(db, 'researchCalls', 'call-demo-published'),
        makeResearchCallPayload({ status: 'Published', isIllustrativeDemo: true })
      ),
      setDoc(
        doc(db, 'researchCalls', 'call-reg-draft'),
        makeResearchCallPayload({ status: 'Draft', isIllustrativeDemo: false, symbol: 'ICICIBANK' })
      ),
      setDoc(
        doc(db, 'researchCalls', 'call-reg-review'),
        makeResearchCallPayload({ status: 'Under Review', isIllustrativeDemo: false, symbol: 'INFY' })
      ),
      setDoc(
        doc(db, 'researchCalls', 'call-reg-published'),
        makeResearchCallPayload({ status: 'Published', isIllustrativeDemo: false, symbol: 'TCS' })
      ),
      setDoc(
        doc(db, 'researchCalls', 'call-demo-cancelled'),
        makeResearchCallPayload({ status: 'Cancelled', isIllustrativeDemo: true, symbol: 'SBIN' })
      ),
      setDoc(
        doc(db, 'researchCalls', 'call-reg-closed'),
        makeResearchCallPayload({ status: 'Closed', isIllustrativeDemo: false, symbol: 'RELIANCE' })
      ),
      setDoc(
        doc(db, 'researchCalls', 'call-reg-cancelled'),
        makeResearchCallPayload({ status: 'Cancelled', isIllustrativeDemo: false, symbol: 'LT' })
      ),
      setDoc(
        doc(db, 'researchCalls', 'call-reg-suspended'),
        makeResearchCallPayload({ status: 'Suspended', isIllustrativeDemo: false, symbol: 'AXISBANK' })
      ),
    ]);

    // 6. Seed researchRevisions (one on draft call, one on published regulated call)
    await Promise.all([
      setDoc(doc(db, 'researchRevisions', 'call-reg-draft_rev_1'), {
        researchCallId: 'call-reg-draft',
        revisionNumber: 1,
        changeSummary: 'Initial draft snapshot before review.',
        editedByUid: UIDS.adminActive,
        createdAt: FIXED_TS,
      }),
      setDoc(doc(db, 'researchRevisions', 'call-reg-published_rev_1'), {
        researchCallId: 'call-reg-published',
        revisionNumber: 1,
        changeSummary: 'Initial published snapshot for TCS research call.',
        editedByUid: UIDS.adminActive,
        createdAt: FIXED_TS,
      }),
    ]);

    // 7. Seed researchOutcomes (illustrative vs actual)
    await Promise.all([
      setDoc(doc(db, 'researchOutcomes', 'outcome-illustrative-1'), {
        researchCallId: 'call-demo-published',
        entryPrice: 1630,
        exitPrice: 1715,
        transactionCostBps: 15,
        corporateActionsAdjusted: true,
        priceDataSource: 'NSE EOD Historical Series',
        resultClassification: 'Illustrative',
        holdingPeriodDays: 14,
        createdAt: FIXED_TS,
      }),
      setDoc(doc(db, 'researchOutcomes', 'outcome-actual-1'), {
        researchCallId: 'call-reg-closed',
        entryPrice: 2800,
        exitPrice: 2940,
        transactionCostBps: 12,
        corporateActionsAdjusted: true,
        priceDataSource: 'NSE Cash Segment',
        resultClassification: 'Actual',
        holdingPeriodDays: 18,
        createdAt: FIXED_TS,
      }),
    ]);

    // 8. Seed watchlists
    await Promise.all([
      setDoc(doc(db, 'watchlists', 'wl-member-1'), {
        uid: UIDS.memberActive,
        symbol: 'HDFCBANK',
        exchange: 'NSE',
        instrumentName: 'HDFC Bank Limited',
        category: 'Large Cap Banks',
        notes: 'Monitoring quarterly credit growth.',
        createdAt: FIXED_TS,
        updatedAt: FIXED_TS,
      }),
      setDoc(doc(db, 'watchlists', 'wl-suspended-1'), {
        uid: UIDS.memberSuspended,
        symbol: 'INFY',
        exchange: 'NSE',
        instrumentName: 'Infosys Limited',
        category: 'IT Services',
        createdAt: FIXED_TS,
        updatedAt: FIXED_TS,
      }),
    ]);

    // 9. Seed notifications
    await Promise.all([
      setDoc(doc(db, 'notifications', 'notif-member-1'), {
        uid: UIDS.memberActive,
        title: 'Methodology Update',
        body: 'New risk framework monograph published in Market Insights.',
        category: 'editorial',
        read: false,
        createdAt: FIXED_TS,
        updatedAt: FIXED_TS,
      }),
      setDoc(doc(db, 'notifications', 'notif-suspended-1'), {
        uid: UIDS.memberSuspended,
        title: 'Account Notice',
        body: 'Account status notification.',
        category: 'account',
        read: false,
        createdAt: FIXED_TS,
        updatedAt: FIXED_TS,
      }),
    ]);

    // 10. Seed articles (published + unpublished draft)
    await Promise.all([
      setDoc(doc(db, 'articles', 'art-published-1'), {
        slug: 'institutional-risk-architecture',
        title: 'Institutional Risk Architecture in Indian Equities',
        category: 'Risk Management',
        excerpt: 'A disciplined framework for sizing, liquidity filters, and drawdown governance.',
        published: true,
        authorUid: UIDS.editorActive,
        createdAt: FIXED_TS,
        updatedAt: FIXED_TS,
      }),
      setDoc(doc(db, 'articles', 'art-draft-1'), {
        slug: 'unpublished-derivatives-note',
        title: 'Draft Derivatives Positioning Monograph',
        category: 'Derivatives',
        excerpt: 'Internal working draft reviewing index options skew and expiry dispersion.',
        published: false,
        authorUid: UIDS.editorActive,
        createdAt: FIXED_TS,
        updatedAt: FIXED_TS,
      }),
    ]);

    // 11. Seed enquiries (created server-side only)
    await setDoc(doc(db, 'enquiries', 'enq-1'), {
      fullName: 'Aarav Mehta',
      email: 'aarav.mehta@example.com',
      phone: '+919820011223',
      category: 'methodology_question',
      subject: 'Question regarding equity screening cadence',
      message: 'Could you clarify how corporate actions are normalized in historical studies?',
      status: 'NEW',
      source: 'public_contact_form',
      createdAt: FIXED_TS,
      updatedAt: FIXED_TS,
    });

    // 12. Seed complaints
    await setDoc(doc(db, 'complaints', 'comp-member-1'), {
      uid: UIDS.memberActive,
      complainantName: 'Active Member',
      email: 'member.active@alfaresearch.test',
      subject: 'Delayed response to methodology clarification',
      description: 'Submitted a clarification enquiry five business days ago and requesting status update.',
      status: 'OPEN',
      createdAt: FIXED_TS,
      updatedAt: FIXED_TS,
    });

    // 13. Seed auditLogs (created server-side only)
    await setDoc(doc(db, 'auditLogs', 'audit-1'), {
      eventType: 'COMPLIANCE_SETTING_CHANGED',
      actorUid: UIDS.superAdminActive,
      actorRole: 'SUPER_ADMIN',
      targetCollection: 'complianceSettings',
      targetId: 'global',
      actionResult: 'SUCCESS',
      summary: 'Initialized complianceSettings/global in DEVELOPMENT_EDUCATIONAL mode.',
      createdAt: FIXED_TS,
    });
  });
}

describe('ALFA RESEARCH — Firestore Rules Local Emulator Security Suite', () => {
  beforeAll(async () => {
    assertStrictLocalEmulatorIsolation();
    setLogLevel('error');

    const rules = fs.readFileSync(RULES_PATH, 'utf-8');
    testEnv = await initializeTestEnvironment({
      projectId: TEST_PROJECT_ID,
      firestore: {
        host: EMULATOR_HOST,
        port: EMULATOR_PORT,
        rules,
      },
    });
  });

  beforeEach(async () => {
    await testEnv.clearFirestore();
    await seedBaseData();
  });

  afterAll(async () => {
    if (testEnv) {
      await testEnv.clearFirestore();
      await testEnv.cleanup();
    }
  });

  // =========================================================================
  // 0. Environment Isolation Check
  // =========================================================================
  describe('0. Local Emulator Isolation', () => {
    it('runs strictly against dedicated local emulator project and never a live Firebase project', () => {
      expect(testEnv.projectId).toBe(TEST_PROJECT_ID);
      expect(FORBIDDEN_LIVE_PROJECTS.has(testEnv.projectId)).toBe(false);
      expect(['127.0.0.1', 'localhost']).toContain(testEnv.emulators.firestore?.host);
      expect(testEnv.emulators.firestore?.port).toBe(EMULATOR_PORT);
    });
  });

  // =========================================================================
  // 1. Collection: users & Authentication / Role / Suspension Security (4A)
  // =========================================================================
  describe('1. users — Authentication, RBAC, Suspension & Bootstrap Security', () => {
    it('denies unauthenticated reads, creates, updates, and deletes on users', async () => {
      const db = ctxUnauth();
      await assertFails(getDoc(doc(db, 'users', UIDS.memberActive)));
      await assertFails(getDocs(query(collection(db, 'users'), limit(10))));
      await assertFails(
        setDoc(doc(db, 'users', 'anon-user'), {
          ...makeUserDoc('anon-user', 'anon@example.com', 'MEMBER', 'ACTIVE'),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(updateDoc(doc(db, 'users', UIDS.memberActive), { displayName: 'Hacked' }));
      await assertFails(deleteDoc(doc(db, 'users', UIDS.memberActive)));
    });

    it('allows self-registration with MEMBER role, ACTIVE status, and matching normalized email (verified & unverified)', async () => {
      const verifiedNew = asDb(
        testEnv.authenticatedContext('uid-new-verified', {
          email: 'NewUser@AlfaResearch.TEST',
          email_verified: true,
        })
      );
      await assertSucceeds(
        setDoc(doc(verifiedNew, 'users', 'uid-new-verified'), {
          uid: 'uid-new-verified',
          email: 'newuser@alfaresearch.test',
          displayName: 'New Verified Member',
          role: 'MEMBER',
          status: 'ACTIVE',
          emailVerified: true,
          termsAccepted: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );

      // Unverified email/password signup without email_verified claim in JWT must also work cleanly
      const unverifiedNew = asDb(
        testEnv.authenticatedContext('uid-new-unverified', {
          email: 'fresh.signup@alfaresearch.test',
        })
      );
      await assertSucceeds(
        setDoc(doc(unverifiedNew, 'users', 'uid-new-unverified'), {
          uid: 'uid-new-unverified',
          email: 'fresh.signup@alfaresearch.test',
          displayName: 'Fresh Unverified Member',
          role: 'MEMBER',
          status: 'ACTIVE',
          emailVerified: false,
          termsAccepted: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    });

    it('blocks self-escalation to privileged roles, email spoofing, emailVerified spoofing, and unknown fields at signup', async () => {
      const attacker = asDb(
        testEnv.authenticatedContext('uid-attacker', {
          email: 'attacker@example.com',
          email_verified: false,
        })
      );
      const base = {
        uid: 'uid-attacker',
        email: 'attacker@example.com',
        displayName: 'Attacker User',
        role: 'MEMBER',
        status: 'ACTIVE',
        emailVerified: false,
        termsAccepted: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      // Privileged role escalation
      await assertFails(setDoc(doc(attacker, 'users', 'uid-attacker'), { ...base, role: 'SUPER_ADMIN' }));
      await assertFails(setDoc(doc(attacker, 'users', 'uid-attacker'), { ...base, role: 'ADMIN' }));
      await assertFails(setDoc(doc(attacker, 'users', 'uid-attacker'), { ...base, role: 'RESEARCH_EDITOR' }));
      await assertFails(setDoc(doc(attacker, 'users', 'uid-attacker'), { ...base, role: 'SUPPORT_STAFF' }));
      // Spoofing emailVerified == true when token is unverified
      await assertFails(setDoc(doc(attacker, 'users', 'uid-attacker'), { ...base, emailVerified: true }));
      // Spoofing bootstrapped Super Admin email
      await assertFails(setDoc(doc(attacker, 'users', 'uid-attacker'), { ...base, email: 'saurav3498@gmail.com' }));
      // Unknown/unexpected privilege fields
      await assertFails(setDoc(doc(attacker, 'users', 'uid-attacker'), { ...base, isAdmin: true }));
      // Creating profile for another UID
      await assertFails(setDoc(doc(attacker, 'users', 'uid-other'), { ...base, uid: 'uid-other' }));
    });

    it('permits active owner to read and update safe profile fields only; blocks role/status/email tampering and deletes', async () => {
      const memberDb = ctxActiveMember();
      await assertSucceeds(getDoc(doc(memberDb, 'users', UIDS.memberActive)));
      await assertFails(getDoc(doc(memberDb, 'users', UIDS.memberPaid)));

      await assertSucceeds(
        updateDoc(doc(memberDb, 'users', UIDS.memberActive), {
          displayName: 'Updated Active Member',
          phone: '+919999888877',
          updatedAt: serverTimestamp(),
        })
      );

      // Role/status/email/termsAccepted escalation attempts denied
      await assertFails(
        updateDoc(doc(memberDb, 'users', UIDS.memberActive), {
          role: 'ADMIN',
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(memberDb, 'users', UIDS.memberActive), {
          status: 'SUSPENDED',
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(memberDb, 'users', UIDS.memberActive), {
          email: 'saurav3498@gmail.com',
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(memberDb, 'users', UIDS.memberActive), {
          isSuperAdmin: true,
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(deleteDoc(doc(memberDb, 'users', UIDS.memberActive)));
    });

    it('revokes ALL access immediately for SUSPENDED and CLOSED members, SUSPENDED ADMIN, and SUSPENDED SUPER_ADMIN', async () => {
      // Suspended & closed members cannot read or update even their own profiles
      await assertFails(getDoc(doc(ctxSuspendedMember(), 'users', UIDS.memberSuspended)));
      await assertFails(
        updateDoc(doc(ctxSuspendedMember(), 'users', UIDS.memberSuspended), {
          displayName: 'Still Here',
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(getDoc(doc(ctxClosedMember(), 'users', UIDS.memberClosed)));
      await assertFails(
        updateDoc(doc(ctxClosedMember(), 'users', UIDS.memberClosed), {
          displayName: 'Reopened',
          updatedAt: serverTimestamp(),
        })
      );

      // Suspended ADMIN and Suspended SUPER_ADMIN retain ZERO privileges despite stale Auth token claims
      await assertFails(getDoc(doc(ctxSuspendedAdmin(), 'users', UIDS.memberActive)));
      await assertFails(getDocs(query(collection(ctxSuspendedAdmin(), 'users'), limit(10))));
      await assertFails(getDoc(doc(ctxSuspendedAdmin(), 'complianceSettings', 'global')));
      await assertFails(getDoc(doc(ctxSuspendedAdmin(), 'auditLogs', 'audit-1')));

      await assertFails(getDoc(doc(ctxSuspendedSuperAdmin(), 'users', UIDS.memberActive)));
      await assertFails(getDocs(query(collection(ctxSuspendedSuperAdmin(), 'users'), limit(10))));
      await assertFails(getDoc(doc(ctxSuspendedSuperAdmin(), 'complianceSettings', 'global')));
      await assertFails(getDoc(doc(ctxSuspendedSuperAdmin(), 'auditLogs', 'audit-1')));
    });

    it('restricts SUPPORT_STAFF to reading/listing MEMBER profiles only (no staff/admin PII) and enforces bounded list', async () => {
      const supportDb = ctxActiveSupport();
      await assertSucceeds(getDoc(doc(supportDb, 'users', UIDS.memberActive)));
      await assertSucceeds(
        getDocs(query(collection(supportDb, 'users'), where('role', '==', 'MEMBER'), limit(25)))
      );

      // Forbidden: reading ADMIN / SUPER_ADMIN / RESEARCH_EDITOR PII or listing without role == 'MEMBER' / limit <= 50
      await assertFails(getDoc(doc(supportDb, 'users', UIDS.adminActive)));
      await assertFails(getDoc(doc(supportDb, 'users', UIDS.superAdminActive)));
      await assertFails(getDoc(doc(supportDb, 'users', UIDS.editorActive)));
      await assertFails(getDocs(query(collection(supportDb, 'users'), limit(25))));
      await assertFails(getDocs(query(collection(supportDb, 'users'), where('role', '==', 'MEMBER'), limit(100))));
      await assertFails(getDocs(query(collection(supportDb, 'users'), where('role', '==', 'MEMBER'))));
    });

    it('blocks direct client role/status changes by ADMIN and SUPER_ADMIN (protecting Super Admin & last Super Admin)', async () => {
      // Seed bootstrapped Super Admin user doc
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(
          doc(asDb(ctx), 'users', UIDS.bootstrappedSuper),
          makeUserDoc(UIDS.bootstrappedSuper, 'saurav3498@gmail.com', 'SUPER_ADMIN', 'ACTIVE')
        );
      });

      const adminDb = ctxActiveAdmin();
      const superDb = ctxActiveSuperAdmin();

      // Admin can read and bounded-list users, but cannot exceed limit 50
      await assertSucceeds(getDoc(doc(adminDb, 'users', UIDS.memberActive)));
      await assertSucceeds(getDocs(query(collection(adminDb, 'users'), limit(50))));
      await assertFails(getDocs(query(collection(adminDb, 'users'), limit(51))));
      await assertFails(getDocs(collection(adminDb, 'users')));

      // Admin CANNOT suspend or downgrade bootstrapped Super Admin or remove active Super Admin
      await assertFails(
        updateDoc(doc(adminDb, 'users', UIDS.bootstrappedSuper), {
          status: 'SUSPENDED',
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(adminDb, 'users', UIDS.bootstrappedSuper), {
          role: 'MEMBER',
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(adminDb, 'users', UIDS.superAdminActive), {
          role: 'ADMIN',
          status: 'SUSPENDED',
          updatedAt: serverTimestamp(),
        })
      );
      // Even SUPER_ADMIN must mutate roles/statuses via server Admin SDK (not client Firestore write)
      await assertFails(
        updateDoc(doc(superDb, 'users', UIDS.memberActive), {
          role: 'ADMIN',
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(deleteDoc(doc(superDb, 'users', UIDS.memberActive)));
    });

    it('denies implicit pre-profile Super Admin elevation for bootstrap email and strictly requires an authoritative ACTIVE SUPER_ADMIN profile', async () => {
      // 1. Pre-profile verified bootstrap email receives ZERO implicit Super Admin / Admin privileges
      const bootUpper = ctxBootstrappedSuperAdmin('SAURAV3498@GMAIL.COM', true);
      await assertFails(getDoc(doc(bootUpper, 'complianceSettings', 'global')));
      await assertFails(getDoc(doc(bootUpper, 'auditLogs', 'audit-1')));
      await assertFails(getDoc(doc(bootUpper, 'users', UIDS.memberActive)));
      // Reading own non-existent user doc before bootstrap profile creation must NOT crash rules
      await assertSucceeds(getDoc(doc(bootUpper, 'users', UIDS.bootstrappedSuper)));

      // 2. Unverified token with bootstrap email is DENIED
      const bootUnverified = ctxBootstrappedSuperAdmin('saurav3498@gmail.com', false);
      await assertFails(getDoc(doc(bootUnverified, 'complianceSettings', 'global')));

      // 3. Even with a malformed /complianceSettings/bootstrap doc, bootstrap email receives ZERO privileges
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(asDb(ctx), 'complianceSettings', 'bootstrap'), { malformed: true });
      });
      await assertFails(getDoc(doc(bootUpper, 'complianceSettings', 'global')));
      await assertFails(getDoc(doc(bootUpper, 'auditLogs', 'audit-1')));

      // 4. ONLY once server bootstrap creates an authoritative ACTIVE SUPER_ADMIN /users/{uid} doc does it gain SUPER_ADMIN access
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        const db = asDb(ctx);
        await setDoc(
          doc(db, 'users', UIDS.bootstrappedSuper),
          makeUserDoc(UIDS.bootstrappedSuper, 'saurav3498@gmail.com', 'SUPER_ADMIN', 'ACTIVE')
        );
        await setDoc(doc(db, 'complianceSettings', 'bootstrap'), {
          retired: true,
          establishedSuperAdminUid: UIDS.bootstrappedSuper,
          retiredByUid: UIDS.bootstrappedSuper,
          retiredAt: FIXED_TS,
        });
      });
      await assertSucceeds(getDoc(doc(bootUpper, 'complianceSettings', 'global')));
      await assertSucceeds(getDoc(doc(bootUpper, 'auditLogs', 'audit-1')));
      await assertSucceeds(getDoc(doc(bootUpper, 'users', UIDS.memberActive)));

      // 5. Once downgraded to MEMBER or RESEARCH_EDITOR, privileges strictly match that doc
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(
          doc(asDb(ctx), 'users', UIDS.bootstrappedSuper),
          makeUserDoc(UIDS.bootstrappedSuper, 'saurav3498@gmail.com', 'MEMBER', 'ACTIVE')
        );
      });
      await assertFails(getDoc(doc(bootUpper, 'complianceSettings', 'global')));
      await assertFails(getDoc(doc(bootUpper, 'auditLogs', 'audit-1')));
      await assertSucceeds(getDoc(doc(bootUpper, 'users', UIDS.bootstrappedSuper)));

      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(
          doc(asDb(ctx), 'users', UIDS.bootstrappedSuper),
          makeUserDoc(UIDS.bootstrappedSuper, 'saurav3498@gmail.com', 'RESEARCH_EDITOR', 'ACTIVE')
        );
      });
      await assertFails(getDoc(doc(bootUpper, 'complianceSettings', 'global')));
      await assertSucceeds(getDoc(doc(bootUpper, 'researchCalls', 'call-demo-draft')));

      // 6. After suspension of SUPER_ADMIN profile, privileges vanish immediately
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(
          doc(asDb(ctx), 'users', UIDS.bootstrappedSuper),
          makeUserDoc(UIDS.bootstrappedSuper, 'saurav3498@gmail.com', 'SUPER_ADMIN', 'SUSPENDED')
        );
      });
      await assertFails(getDoc(doc(bootUpper, 'complianceSettings', 'global')));
      await assertFails(getDoc(doc(bootUpper, 'auditLogs', 'audit-1')));
    });

    it('blocks ordinary client MEMBER signup for the designated bootstrap email before retirement and handles malformed bootstrap docs safely', async () => {
      const bootVerified = ctxBootstrappedSuperAdmin('SAURAV3498@GMAIL.COM', true);
      const bootUnverified = ctxBootstrappedSuperAdmin('saurav3498@gmail.com', false);

      // Before /complianceSettings/bootstrap exists, neither verified nor unverified client
      // can create a MEMBER profile for the bootstrap Super Admin email
      await assertFails(
        setDoc(doc(bootVerified, 'users', UIDS.bootstrappedSuper), {
          uid: UIDS.bootstrappedSuper,
          email: 'saurav3498@gmail.com',
          displayName: 'Bootstrap User',
          role: 'MEMBER',
          status: 'ACTIVE',
          emailVerified: true,
          termsAccepted: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        setDoc(doc(bootUnverified, 'users', UIDS.bootstrappedSuper), {
          uid: UIDS.bootstrappedSuper,
          email: 'saurav3498@gmail.com',
          displayName: 'Bootstrap User',
          role: 'MEMBER',
          status: 'ACTIVE',
          emailVerified: false,
          termsAccepted: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );

      // Malformed /complianceSettings/bootstrap doc without `retired` field still denies client MEMBER creation
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(asDb(ctx), 'complianceSettings', 'bootstrap'), { note: 'incomplete' });
      });
      await assertFails(
        setDoc(doc(bootVerified, 'users', UIDS.bootstrappedSuper), {
          uid: UIDS.bootstrappedSuper,
          email: 'saurav3498@gmail.com',
          displayName: 'Bootstrap User',
          role: 'MEMBER',
          status: 'ACTIVE',
          emailVerified: true,
          termsAccepted: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );

      // Once bootstrap is permanently retired, ordinary MEMBER creation is allowed (with zero Super Admin privilege)
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(asDb(ctx), 'complianceSettings', 'bootstrap'), {
          retired: true,
          establishedSuperAdminUid: UIDS.superAdminActive,
          retiredByUid: UIDS.superAdminActive,
          retiredAt: FIXED_TS,
        });
      });
      await assertSucceeds(
        setDoc(doc(bootVerified, 'users', UIDS.bootstrappedSuper), {
          uid: UIDS.bootstrappedSuper,
          email: 'saurav3498@gmail.com',
          displayName: 'Post-Retirement Member',
          role: 'MEMBER',
          status: 'ACTIVE',
          emailVerified: true,
          termsAccepted: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(getDoc(doc(bootVerified, 'complianceSettings', 'global')));
    });

    it('denies PENDING_VERIFICATION members and unverified (email_verified: false) ADMIN, RESEARCH_EDITOR, and SUPPORT_STAFF accounts', async () => {
      // PENDING_VERIFICATION member is denied across protected collections
      const pendingDb = ctxPendingMember();
      await assertFails(getDoc(doc(pendingDb, 'users', UIDS.memberPending)));
      await assertFails(getDoc(doc(pendingDb, 'researchCalls', 'call-demo-published')));
      await assertFails(
        setDoc(doc(pendingDb, 'watchlists', 'wl-pending-1'), {
          uid: UIDS.memberPending,
          symbol: 'TCS',
          exchange: 'NSE',
          instrumentName: 'Tata Consultancy Services',
          category: 'IT Services',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );

      // Unverified ADMIN loses all admin privileges
      const unverifiedAdmin = ctxUnverifiedAdmin();
      await assertFails(getDoc(doc(unverifiedAdmin, 'users', UIDS.memberActive)));
      await assertFails(getDoc(doc(unverifiedAdmin, 'complianceSettings', 'global')));
      await assertFails(getDoc(doc(unverifiedAdmin, 'auditLogs', 'audit-1')));
      await assertFails(
        updateDoc(doc(unverifiedAdmin, 'researchCalls', 'call-demo-draft'), {
          status: 'Published',
          updatedAt: serverTimestamp(),
        })
      );

      // Unverified RESEARCH_EDITOR loses all editor privileges
      const unverifiedEditor = ctxUnverifiedEditor();
      await assertFails(getDoc(doc(unverifiedEditor, 'researchCalls', 'call-demo-draft')));
      await assertFails(getDoc(doc(unverifiedEditor, 'articles', 'art-draft-1')));
      await assertFails(
        setDoc(doc(unverifiedEditor, 'researchCalls', 'call-unverified-ed'), {
          ...makeResearchCallPayload({ createdByUid: UIDS.editorUnverified }),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );

      // Unverified SUPPORT_STAFF loses all support privileges
      const unverifiedSupport = ctxUnverifiedSupport();
      await assertFails(getDoc(doc(unverifiedSupport, 'users', UIDS.memberActive)));
      await assertFails(getDoc(doc(unverifiedSupport, 'enquiries', 'enq-1')));
      await assertFails(getDoc(doc(unverifiedSupport, 'complaints', 'comp-member-1')));
    });
  });

  // =========================================================================
  // 2 & 3. Collections: subscriptions & payments — Financial Security (4B)
  // =========================================================================
  describe('2 & 3. subscriptions & payments — Financial Security', () => {
    it('allows active owner and Admin (bounded) to read subscriptions; denies other members, suspended/closed, and unauth', async () => {
      await assertSucceeds(getDoc(doc(ctxPaidMember(), 'subscriptions', UIDS.memberPaid)));
      await assertSucceeds(
        getDocs(query(collection(ctxPaidMember(), 'subscriptions'), where('uid', '==', UIDS.memberPaid)))
      );
      await assertSucceeds(getDoc(doc(ctxActiveAdmin(), 'subscriptions', UIDS.memberPaid)));
      await assertSucceeds(getDocs(query(collection(ctxActiveAdmin(), 'subscriptions'), limit(25))));

      await assertFails(getDoc(doc(ctxActiveMember(), 'subscriptions', UIDS.memberPaid)));
      await assertFails(getDoc(doc(ctxSuspendedMember(), 'subscriptions', UIDS.memberSuspended)));
      await assertFails(getDoc(doc(ctxUnauth(), 'subscriptions', UIDS.memberPaid)));
      await assertFails(getDocs(collection(ctxActiveAdmin(), 'subscriptions')));
      await assertFails(getDoc(doc(ctxActiveSupport(), 'subscriptions', UIDS.memberPaid)));
    });

    it('strictly blocks ALL browser clients (including ADMIN & SUPER_ADMIN) from creating, modifying, or deleting subscriptions', async () => {
      const subPayload = {
        uid: UIDS.memberActive,
        planId: 'combined-research',
        billingPeriod: 'annual',
        status: 'ACTIVE',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      for (const db of [
        ctxUnauth(),
        ctxActiveMember(),
        ctxActiveEditor(),
        ctxActiveSupport(),
        ctxActiveAdmin(),
        ctxActiveSuperAdmin(),
        ctxBootstrappedSuperAdmin(),
      ]) {
        await assertFails(setDoc(doc(db, 'subscriptions', UIDS.memberActive), subPayload));
        await assertFails(updateDoc(doc(db, 'subscriptions', UIDS.memberPaid), { status: 'CANCELLED' }));
        await assertFails(deleteDoc(doc(db, 'subscriptions', UIDS.memberPaid)));
      }
    });

    it('allows active owner and Admin (bounded) to read payments; strictly blocks ALL browser writes (including orphaned payments)', async () => {
      await assertSucceeds(getDoc(doc(ctxPaidMember(), 'payments', 'pay-paid-1')));
      await assertSucceeds(
        getDocs(query(collection(ctxPaidMember(), 'payments'), where('uid', '==', UIDS.memberPaid)))
      );
      await assertSucceeds(getDoc(doc(ctxActiveAdmin(), 'payments', 'pay-paid-1')));
      await assertSucceeds(getDocs(query(collection(ctxActiveAdmin(), 'payments'), limit(20))));

      await assertFails(getDoc(doc(ctxActiveMember(), 'payments', 'pay-paid-1')));
      await assertFails(getDoc(doc(ctxSuspendedMember(), 'payments', 'pay-suspended-1')));
      await assertFails(getDoc(doc(ctxUnauth(), 'payments', 'pay-paid-1')));
      await assertFails(getDocs(query(collection(ctxActiveAdmin(), 'payments'), limit(51))));

      const orphanPayment = {
        uid: UIDS.memberActive,
        subscriptionId: 'non-existent-sub',
        amountInr: 9999,
        currency: 'INR',
        status: 'CAPTURED',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      for (const db of [
        ctxUnauth(),
        ctxActiveMember(),
        ctxActiveEditor(),
        ctxActiveSupport(),
        ctxActiveAdmin(),
        ctxActiveSuperAdmin(),
        ctxBootstrappedSuperAdmin(),
      ]) {
        await assertFails(setDoc(doc(db, 'payments', 'pay-forged-1'), orphanPayment));
        await assertFails(updateDoc(doc(db, 'payments', 'pay-paid-1'), { status: 'REFUNDED' }));
        await assertFails(deleteDoc(doc(db, 'payments', 'pay-paid-1')));
      }
    });
  });

  // =========================================================================
  // 4, 5 & 6. researchCalls, researchRevisions, researchOutcomes (4C & Sec 5)
  // =========================================================================
  describe('4, 5 & 6. researchCalls, researchRevisions & researchOutcomes — Research & Atomic Security', () => {
    it('blocks members from reading unpublished drafts (demo or regulated) and enforces paid entitlement vs educational-access', async () => {
      // Unauthenticated, suspended, closed, unverified denied
      await assertFails(getDoc(doc(ctxUnauth(), 'researchCalls', 'call-demo-published')));
      await assertFails(getDoc(doc(ctxSuspendedMember(), 'researchCalls', 'call-demo-published')));
      await assertFails(getDoc(doc(ctxClosedMember(), 'researchCalls', 'call-demo-published')));
      await assertFails(getDoc(doc(ctxUnverifiedMember(), 'researchCalls', 'call-demo-published')));

      // Verified active member CAN read published illustrative demo, CANNOT read drafts or regulated calls
      await assertSucceeds(getDoc(doc(ctxActiveMember(), 'researchCalls', 'call-demo-published')));
      await assertSucceeds(
        getDocs(
          query(
            collection(ctxActiveMember(), 'researchCalls'),
            where('isIllustrativeDemo', '==', true),
            where('status', '==', 'Published')
          )
        )
      );
      await assertFails(getDoc(doc(ctxActiveMember(), 'researchCalls', 'call-demo-draft')));
      await assertFails(getDoc(doc(ctxActiveMember(), 'researchCalls', 'call-reg-draft')));
      await assertFails(getDoc(doc(ctxActiveMember(), 'researchCalls', 'call-reg-review')));
      await assertFails(getDoc(doc(ctxActiveMember(), 'researchCalls', 'call-reg-published')));
      await assertFails(
        getDocs(query(collection(ctxActiveMember(), 'researchCalls'), where('isIllustrativeDemo', '==', true)))
      );

      // Even paid member CANNOT read regulated call while compliance is in DEVELOPMENT_EDUCATIONAL
      await assertFails(getDoc(doc(ctxPaidMember(), 'researchCalls', 'call-reg-published')));

      // Activate AUTHORIZED_RESEARCH with valid checklist
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(asDb(ctx), 'complianceSettings', 'global'), makeAuthorizedComplianceDoc());
      });

      // Paid member CAN read published regulated call; educational-access & unsubscribed members STILL DENIED
      await assertSucceeds(getDoc(doc(ctxPaidMember(), 'researchCalls', 'call-reg-published')));
      await assertSucceeds(
        getDocs(
          query(
            collection(ctxPaidMember(), 'researchCalls'),
            where('isIllustrativeDemo', '==', false),
            where('status', 'in', ['Published', 'Active'])
          )
        )
      );
      await assertFails(getDoc(doc(ctxEduMember(), 'researchCalls', 'call-reg-published')));
      await assertFails(getDoc(doc(ctxActiveMember(), 'researchCalls', 'call-reg-published')));
      // Suspended member with old active paid subscription STILL DENIED
      await assertFails(getDoc(doc(ctxSuspendedMember(), 'researchCalls', 'call-reg-published')));
      // Paid member STILL CANNOT read Draft or Under Review regulated calls
      await assertFails(getDoc(doc(ctxPaidMember(), 'researchCalls', 'call-reg-draft')));
      await assertFails(getDoc(doc(ctxPaidMember(), 'researchCalls', 'call-reg-review')));
    });

    it('enforces Editor draft-only workflow, Admin compliance-gated publishing, and denies invalid status transitions', async () => {
      const editorDb = ctxActiveEditor();
      const adminDb = ctxActiveAdmin();

      // Editor creates Draft with revisionNumber == 1
      await assertSucceeds(
        setDoc(doc(editorDb, 'researchCalls', 'call-editor-new'), {
          ...makeResearchCallPayload({ createdByUid: UIDS.editorActive, status: 'Draft', revisionNumber: 1 }),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );

      // Editor CANNOT create directly as Published or with fractional revisionNumber
      await assertFails(
        setDoc(doc(editorDb, 'researchCalls', 'call-editor-bypass'), {
          ...makeResearchCallPayload({ createdByUid: UIDS.editorActive, status: 'Published', revisionNumber: 1 }),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        setDoc(doc(editorDb, 'researchCalls', 'call-editor-float'), {
          ...makeResearchCallPayload({ createdByUid: UIDS.editorActive, status: 'Draft', revisionNumber: 1.5 }),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );

      // Editor submits Draft -> Under Review, CANNOT publish directly
      await assertSucceeds(
        updateDoc(doc(editorDb, 'researchCalls', 'call-demo-draft'), {
          status: 'Under Review',
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(editorDb, 'researchCalls', 'call-demo-draft'), {
          status: 'Published',
          updatedAt: serverTimestamp(),
        })
      );

      // Admin CAN publish illustrative demo call in development mode
      await assertSucceeds(
        updateDoc(doc(adminDb, 'researchCalls', 'call-demo-draft'), {
          status: 'Published',
          updatedAt: serverTimestamp(),
        })
      );

      // Admin CANNOT publish non-demo regulated call while compliance is DEVELOPMENT_EDUCATIONAL
      await assertFails(
        updateDoc(doc(adminDb, 'researchCalls', 'call-reg-review'), {
          status: 'Published',
          updatedAt: serverTimestamp(),
        })
      );

      // Invalid status transitions DENIED (Closed -> Active, Draft -> Closed, Published -> Draft, toggling isIllustrativeDemo)
      await assertFails(
        updateDoc(doc(adminDb, 'researchCalls', 'call-reg-closed'), {
          status: 'Active',
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(adminDb, 'researchCalls', 'call-reg-draft'), {
          status: 'Closed',
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(adminDb, 'researchCalls', 'call-demo-published'), {
          status: 'Draft',
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(adminDb, 'researchCalls', 'call-reg-draft'), {
          isIllustrativeDemo: true,
          updatedAt: serverTimestamp(),
        })
      );

      // Deletes strictly DENIED even for Super Admin
      await assertFails(deleteDoc(doc(ctxActiveSuperAdmin(), 'researchCalls', 'call-demo-draft')));
    });

    it('blocks silent post-publication edits and standalone writes; requires atomic batch/transaction with matching researchRevision', async () => {
      // Enable AUTHORIZED_RESEARCH for regulated call testing
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(asDb(ctx), 'complianceSettings', 'global'), makeAuthorizedComplianceDoc());
      });

      const adminDb = ctxActiveAdmin();

      // 1. Silent parameter edit on published call (without incrementing revisionNumber) -> DENIED
      await assertFails(
        updateDoc(doc(adminDb, 'researchCalls', 'call-reg-published'), {
          stopLoss: 1550,
          updatedAt: serverTimestamp(),
        })
      );

      // 2. Standalone revisionNumber increment on published call WITHOUT matching researchRevisions doc -> DENIED!
      await assertFails(
        updateDoc(doc(adminDb, 'researchCalls', 'call-reg-published'), {
          stopLoss: 1555,
          revisionNumber: 2,
          updatedAt: serverTimestamp(),
        })
      );

      // 3. Standalone researchRevisions create WITHOUT atomically incrementing parent researchCalls doc -> DENIED!
      await assertFails(
        setDoc(doc(adminDb, 'researchRevisions', 'call-reg-published_rev_2'), {
          researchCallId: 'call-reg-published',
          revisionNumber: 2,
          changeSummary: 'Attempted orphan revision without parent call update.',
          editedByUid: UIDS.adminActive,
          createdAt: serverTimestamp(),
        })
      );

      // 4. Atomic batch with mismatched revision ID -> DENIED!
      const badBatch = writeBatch(adminDb);
      badBatch.update(doc(adminDb, 'researchCalls', 'call-reg-published'), {
        stopLoss: 1555,
        revisionNumber: 2,
        updatedAt: serverTimestamp(),
      });
      badBatch.set(doc(adminDb, 'researchRevisions', 'arbitrary-rev-id'), {
        researchCallId: 'call-reg-published',
        revisionNumber: 2,
        changeSummary: 'Mismatched document ID.',
        editedByUid: UIDS.adminActive,
        createdAt: serverTimestamp(),
      });
      await assertFails(badBatch.commit());
      // Verify failed atomic batch left parent researchCall untouched (revisionNumber still 1, stopLoss still 1580)
      const afterBadBatch = await assertSucceeds(getDoc(doc(adminDb, 'researchCalls', 'call-reg-published')));
      expect(afterBadBatch.data()?.revisionNumber).toBe(1);
      expect(afterBadBatch.data()?.stopLoss).toBe(1580);

      // 5. Proper ATOMIC WriteBatch: updates call (rev 1 -> 2) AND appends call-reg-published_rev_2 -> SUCCEEDS!
      const validBatch = writeBatch(adminDb);
      validBatch.update(doc(adminDb, 'researchCalls', 'call-reg-published'), {
        stopLoss: 1555,
        revisionNumber: 2,
        updatedAt: serverTimestamp(),
      });
      validBatch.set(doc(adminDb, 'researchRevisions', 'call-reg-published_rev_2'), {
        researchCallId: 'call-reg-published',
        revisionNumber: 2,
        changeSummary: 'Adjusted stop-loss to 1555 following quarterly earnings gap support.',
        editedByUid: UIDS.adminActive,
        createdAt: serverTimestamp(),
      });
      await assertSucceeds(validBatch.commit());

      // 6. Proper ATOMIC Transaction: updates call (rev 2 -> 3) AND appends call-reg-published_rev_3 -> SUCCEEDS!
      await assertSucceeds(
        runTransaction(adminDb, async (tx) => {
          const callRef = doc(adminDb, 'researchCalls', 'call-reg-published');
          const snap = await tx.get(callRef);
          const nextRev = (snap.data()?.revisionNumber as number) + 1;
          tx.update(callRef, {
            rationale: 'Updated thesis incorporating revised margin guidance and institutional order flow.',
            revisionNumber: nextRev,
            updatedAt: serverTimestamp(),
          });
          tx.set(doc(adminDb, 'researchRevisions', `call-reg-published_rev_${nextRev}`), {
            researchCallId: 'call-reg-published',
            revisionNumber: nextRev,
            changeSummary: 'Updated rationale with revised margin guidance.',
            editedByUid: UIDS.adminActive,
            createdAt: serverTimestamp(),
          });
        })
      );

      // 7. Rewriting or deleting any researchRevision is strictly DENIED
      await assertFails(
        updateDoc(doc(adminDb, 'researchRevisions', 'call-reg-published_rev_2'), {
          changeSummary: 'Tampered revision summary',
        })
      );
      await assertFails(deleteDoc(doc(ctxActiveSuperAdmin(), 'researchRevisions', 'call-reg-published_rev_2')));
    });

    it('restricts researchRevisions reads to authorized staff and entitled paid members on visible calls only', async () => {
      // Development mode: paid member denied; editor allowed
      await assertSucceeds(getDoc(doc(ctxActiveEditor(), 'researchRevisions', 'call-reg-published_rev_1')));
      await assertSucceeds(getDocs(query(collection(ctxActiveEditor(), 'researchRevisions'), limit(20))));
      await assertFails(getDoc(doc(ctxPaidMember(), 'researchRevisions', 'call-reg-published_rev_1')));

      // Enable AUTHORIZED_RESEARCH
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(asDb(ctx), 'complianceSettings', 'global'), makeAuthorizedComplianceDoc());
      });

      // Paid member CAN read revision of Published call, CANNOT read revision of Draft call
      await assertSucceeds(getDoc(doc(ctxPaidMember(), 'researchRevisions', 'call-reg-published_rev_1')));
      await assertFails(getDoc(doc(ctxPaidMember(), 'researchRevisions', 'call-reg-draft_rev_1')));
      // Educational-access and non-paid members DENIED
      await assertFails(getDoc(doc(ctxEduMember(), 'researchRevisions', 'call-reg-published_rev_1')));
      await assertFails(getDoc(doc(ctxActiveMember(), 'researchRevisions', 'call-reg-published_rev_1')));
      await assertFails(getDoc(doc(ctxUnauth(), 'researchRevisions', 'call-reg-published_rev_1')));
    });

    it('gates Actual researchOutcomes behind regulatory authorization and paid entitlements; immutable after creation', async () => {
      const adminDb = ctxActiveAdmin();

      // In DEVELOPMENT_EDUCATIONAL mode: Illustrative outcome creation ALLOWED; Actual outcome DENIED
      await assertSucceeds(
        setDoc(doc(adminDb, 'researchOutcomes', 'outcome-illus-new'), {
          researchCallId: 'call-demo-published',
          entryPrice: 1625,
          exitPrice: 1700,
          transactionCostBps: 15,
          corporateActionsAdjusted: true,
          priceDataSource: 'NSE Historical EOD',
          resultClassification: 'Illustrative',
          holdingPeriodDays: 10,
          createdAt: serverTimestamp(),
        })
      );
      await assertFails(
        setDoc(doc(adminDb, 'researchOutcomes', 'outcome-actual-blocked'), {
          researchCallId: 'call-reg-closed',
          entryPrice: 2800,
          exitPrice: 2950,
          transactionCostBps: 12,
          corporateActionsAdjusted: true,
          priceDataSource: 'NSE Cash',
          resultClassification: 'Actual',
          holdingPeriodDays: 12,
          createdAt: serverTimestamp(),
        })
      );

      // Member reads Illustrative outcome, CANNOT read Actual outcome in development mode
      await assertSucceeds(getDoc(doc(ctxActiveMember(), 'researchOutcomes', 'outcome-illustrative-1')));
      await assertFails(getDoc(doc(ctxPaidMember(), 'researchOutcomes', 'outcome-actual-1')));

      // Activate AUTHORIZED_RESEARCH
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(asDb(ctx), 'complianceSettings', 'global'), makeAuthorizedComplianceDoc());
      });

      // Actual outcome on non-demo call ALLOWED; Actual outcome attached to illustrative demo call DENIED
      await assertSucceeds(
        setDoc(doc(adminDb, 'researchOutcomes', 'outcome-actual-ok'), {
          researchCallId: 'call-reg-closed',
          entryPrice: 2800,
          exitPrice: 2950,
          transactionCostBps: 12,
          corporateActionsAdjusted: true,
          priceDataSource: 'NSE Cash',
          resultClassification: 'Actual',
          holdingPeriodDays: 12,
          createdAt: serverTimestamp(),
        })
      );
      await assertFails(
        setDoc(doc(adminDb, 'researchOutcomes', 'outcome-actual-on-demo'), {
          researchCallId: 'call-demo-published',
          entryPrice: 1625,
          exitPrice: 1700,
          transactionCostBps: 15,
          corporateActionsAdjusted: true,
          priceDataSource: 'NSE Cash',
          resultClassification: 'Actual',
          holdingPeriodDays: 10,
          createdAt: serverTimestamp(),
        })
      );

      // Paid member reads Actual outcome; educational-access & unsubscribed DENIED
      await assertSucceeds(getDoc(doc(ctxPaidMember(), 'researchOutcomes', 'outcome-actual-1')));
      await assertFails(getDoc(doc(ctxEduMember(), 'researchOutcomes', 'outcome-actual-1')));
      await assertFails(getDoc(doc(ctxActiveMember(), 'researchOutcomes', 'outcome-actual-1')));

      // Immutable: update & delete DENIED for all
      await assertFails(updateDoc(doc(adminDb, 'researchOutcomes', 'outcome-actual-1'), { exitPrice: 3100 }));
      await assertFails(deleteDoc(doc(ctxActiveSuperAdmin(), 'researchOutcomes', 'outcome-actual-1')));
    });

    it('blocks researchOutcomes on Draft, Under Review, Cancelled, Suspended, or non-concluded calls and hides outcomes of invisible parents from members', async () => {
      // Activate AUTHORIZED_RESEARCH to verify lifecycle checks independent of compliance flag
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(asDb(ctx), 'complianceSettings', 'global'), makeAuthorizedComplianceDoc());
      });

      const adminDb = ctxActiveAdmin();
      const baseOutcome = {
        entryPrice: 1625,
        exitPrice: 1700,
        transactionCostBps: 15,
        corporateActionsAdjusted: true,
        priceDataSource: 'NSE Historical EOD',
        holdingPeriodDays: 10,
        createdAt: serverTimestamp(),
      };

      // Cannot attach Illustrative outcomes to Draft or Cancelled demo calls, nor to non-demo calls
      await assertFails(
        setDoc(doc(adminDb, 'researchOutcomes', 'out-illus-draft'), {
          ...baseOutcome,
          researchCallId: 'call-demo-draft',
          resultClassification: 'Illustrative',
        })
      );
      await assertFails(
        setDoc(doc(adminDb, 'researchOutcomes', 'out-illus-cancelled'), {
          ...baseOutcome,
          researchCallId: 'call-demo-cancelled',
          resultClassification: 'Illustrative',
        })
      );
      await assertFails(
        setDoc(doc(adminDb, 'researchOutcomes', 'out-illus-on-reg'), {
          ...baseOutcome,
          researchCallId: 'call-reg-closed',
          resultClassification: 'Illustrative',
        })
      );

      // Cannot attach Backtested outcomes to Draft, Under Review, Cancelled, or Suspended calls
      for (const badCallId of ['call-reg-draft', 'call-reg-review', 'call-reg-cancelled', 'call-reg-suspended']) {
        await assertFails(
          setDoc(doc(adminDb, 'researchOutcomes', `out-bt-${badCallId}`), {
            ...baseOutcome,
            researchCallId: badCallId,
            resultClassification: 'Backtested',
          })
        );
      }

      // Cannot attach Actual outcomes to Draft, Under Review, Published (not concluded!), Cancelled, or Suspended calls
      for (const badCallId of [
        'call-reg-draft',
        'call-reg-review',
        'call-reg-published',
        'call-reg-cancelled',
        'call-reg-suspended',
      ]) {
        await assertFails(
          setDoc(doc(adminDb, 'researchOutcomes', `out-actual-${badCallId}`), {
            ...baseOutcome,
            researchCallId: badCallId,
            resultClassification: 'Actual',
          })
        );
      }

      // Seed outcomes attached to hidden parent calls (Draft demo & Cancelled regulated) via Admin bypass
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        const db = asDb(ctx);
        await setDoc(doc(db, 'researchOutcomes', 'outcome-hidden-demo-draft'), {
          researchCallId: 'call-demo-draft',
          entryPrice: 1625,
          exitPrice: 1700,
          transactionCostBps: 15,
          corporateActionsAdjusted: true,
          priceDataSource: 'NSE Historical EOD',
          resultClassification: 'Illustrative',
          holdingPeriodDays: 5,
          createdAt: FIXED_TS,
        });
        await setDoc(doc(db, 'researchOutcomes', 'outcome-hidden-reg-cancelled'), {
          researchCallId: 'call-reg-cancelled',
          entryPrice: 3400,
          exitPrice: 3500,
          transactionCostBps: 12,
          corporateActionsAdjusted: true,
          priceDataSource: 'NSE Cash',
          resultClassification: 'Actual',
          holdingPeriodDays: 7,
          createdAt: FIXED_TS,
        });
      });

      // Members MUST NOT be able to read outcomes whose parent calls are Draft or Cancelled
      await assertFails(getDoc(doc(ctxActiveMember(), 'researchOutcomes', 'outcome-hidden-demo-draft')));
      await assertFails(getDoc(doc(ctxPaidMember(), 'researchOutcomes', 'outcome-hidden-demo-draft')));
      await assertFails(getDoc(doc(ctxPaidMember(), 'researchOutcomes', 'outcome-hidden-reg-cancelled')));
      // Bounded list filtered by hidden parent call also DENIED; visible parent call SUCCEEDS
      await assertFails(
        getDocs(
          query(
            collection(ctxPaidMember(), 'researchOutcomes'),
            where('researchCallId', '==', 'call-reg-cancelled'),
            limit(10)
          )
        )
      );
      await assertSucceeds(
        getDocs(
          query(
            collection(ctxActiveMember(), 'researchOutcomes'),
            where('researchCallId', '==', 'call-demo-published'),
            where('resultClassification', '==', 'Illustrative'),
            limit(10)
          )
        )
      );
      await assertSucceeds(
        getDocs(
          query(
            collection(ctxPaidMember(), 'researchOutcomes'),
            where('researchCallId', '==', 'call-reg-closed'),
            where('resultClassification', '==', 'Actual'),
            limit(10)
          )
        )
      );
      // Staff (Research Editor / Admin) CAN still inspect outcomes of Draft/Cancelled calls for audit
      await assertSucceeds(getDoc(doc(ctxActiveEditor(), 'researchOutcomes', 'outcome-hidden-demo-draft')));
      await assertSucceeds(getDoc(doc(ctxActiveAdmin(), 'researchOutcomes', 'outcome-hidden-reg-cancelled')));
    });
  });

  // =========================================================================
  // 7. watchlists & 8. notifications & 9. articles
  // =========================================================================
  describe('7, 8 & 9. watchlists, notifications & articles', () => {
    it('enforces active owner CRUD on watchlists and blocks suspended/other users and immutable field edits', async () => {
      const memberDb = ctxActiveMember();
      await assertSucceeds(getDoc(doc(memberDb, 'watchlists', 'wl-member-1')));
      await assertSucceeds(
        getDocs(query(collection(memberDb, 'watchlists'), where('uid', '==', UIDS.memberActive)))
      );
      await assertSucceeds(
        setDoc(doc(memberDb, 'watchlists', 'wl-member-2'), {
          uid: UIDS.memberActive,
          symbol: 'TCS',
          exchange: 'NSE',
          instrumentName: 'Tata Consultancy Services',
          category: 'IT Services',
          notes: 'Tracking quarterly deal TCV.',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
      await assertSucceeds(
        updateDoc(doc(memberDb, 'watchlists', 'wl-member-1'), {
          notes: 'Updated earnings watch note.',
          updatedAt: serverTimestamp(),
        })
      );
      // Cannot mutate immutable symbol or uid
      await assertFails(
        updateDoc(doc(memberDb, 'watchlists', 'wl-member-1'), {
          symbol: 'SBIN',
          updatedAt: serverTimestamp(),
        })
      );
      await assertSucceeds(deleteDoc(doc(memberDb, 'watchlists', 'wl-member-2')));

      // Other member, suspended member, closed member, unauth DENIED
      await assertFails(getDoc(doc(ctxPaidMember(), 'watchlists', 'wl-member-1')));
      await assertFails(getDoc(doc(ctxSuspendedMember(), 'watchlists', 'wl-suspended-1')));
      await assertFails(deleteDoc(doc(ctxSuspendedMember(), 'watchlists', 'wl-suspended-1')));
      await assertFails(getDoc(doc(ctxUnauth(), 'watchlists', 'wl-member-1')));
    });

    it('enforces notifications: Admin create to valid user, active owner read & mark-read only, no delete', async () => {
      const adminDb = ctxActiveAdmin();
      const memberDb = ctxActiveMember();

      await assertSucceeds(
        setDoc(doc(adminDb, 'notifications', 'notif-new-1'), {
          uid: UIDS.memberActive,
          title: 'Quarterly Research Digest',
          body: 'Educational review now available in Market Insights.',
          category: 'editorial',
          read: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
      // Target user must exist
      await assertFails(
        setDoc(doc(adminDb, 'notifications', 'notif-ghost'), {
          uid: 'non-existent-user',
          title: 'Ghost',
          body: 'Should fail because recipient does not exist.',
          category: 'account',
          read: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
      // Member cannot create notifications
      await assertFails(
        setDoc(doc(memberDb, 'notifications', 'notif-forged'), {
          uid: UIDS.memberActive,
          title: 'Self Notice',
          body: 'Attempted self-notification.',
          category: 'account',
          read: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );

      // Active owner reads & marks read, cannot tamper with title/body
      await assertSucceeds(getDoc(doc(memberDb, 'notifications', 'notif-member-1')));
      await assertSucceeds(
        updateDoc(doc(memberDb, 'notifications', 'notif-member-1'), {
          read: true,
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(memberDb, 'notifications', 'notif-member-1'), {
          title: 'Tampered',
          updatedAt: serverTimestamp(),
        })
      );

      // Suspended owner, other member, unauth DENIED; delete DENIED even for Super Admin
      await assertFails(getDoc(doc(ctxSuspendedMember(), 'notifications', 'notif-suspended-1')));
      await assertFails(getDoc(doc(ctxPaidMember(), 'notifications', 'notif-member-1')));
      await assertFails(getDoc(doc(ctxUnauth(), 'notifications', 'notif-member-1')));
      await assertFails(deleteDoc(doc(ctxActiveSuperAdmin(), 'notifications', 'notif-member-1')));
    });

    it('enforces articles: public published reads, draft isolation, Editor create/update, Admin delete', async () => {
      // Public & member can read/list published articles ONLY
      await assertSucceeds(getDoc(doc(ctxUnauth(), 'articles', 'art-published-1')));
      await assertSucceeds(
        getDocs(query(collection(ctxUnauth(), 'articles'), where('published', '==', true)))
      );
      await assertFails(getDoc(doc(ctxUnauth(), 'articles', 'art-draft-1')));
      await assertFails(getDoc(doc(ctxActiveMember(), 'articles', 'art-draft-1')));

      // Editor reads draft, creates, updates allowed fields, CANNOT delete or change slug/authorUid
      const editorDb = ctxActiveEditor();
      await assertSucceeds(getDoc(doc(editorDb, 'articles', 'art-draft-1')));
      await assertSucceeds(
        setDoc(doc(editorDb, 'articles', 'art-new-1'), {
          slug: 'capital-preservation-basics',
          title: 'Capital Preservation in Volatile Markets',
          category: 'Risk Management',
          excerpt: 'Core principles for managing downside variance across market regimes.',
          published: false,
          authorUid: UIDS.editorActive,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
      await assertSucceeds(
        updateDoc(doc(editorDb, 'articles', 'art-draft-1'), {
          published: true,
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(editorDb, 'articles', 'art-draft-1'), {
          slug: 'changed-slug',
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(deleteDoc(doc(editorDb, 'articles', 'art-new-1')));

      // Active Admin CAN delete; Suspended Admin DENIED
      await assertFails(deleteDoc(doc(ctxSuspendedAdmin(), 'articles', 'art-new-1')));
      await assertSucceeds(deleteDoc(doc(ctxActiveAdmin(), 'articles', 'art-new-1')));
    });
  });

  // =========================================================================
  // 10, 11, 12 & 13. enquiries, complaints, auditLogs, complianceSettings (4D & 4E)
  // =========================================================================
  describe('10, 11, 12 & 13. enquiries, complaints, auditLogs & complianceSettings', () => {
    it('blocks ALL direct browser enquiry creation; restricts reads & status/assignment updates to active Support Staff/Admin', async () => {
      const enquiryPayload = {
        fullName: 'Public Visitor',
        email: 'visitor@example.com',
        phone: '+919800011223',
        category: 'general_enquiry',
        subject: 'Direct client bypass test',
        message: 'Attempting to bypass POST /api/enquiries rate limiting and honeypot.',
        status: 'NEW',
        source: 'public_contact_form',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      for (const db of [
        ctxUnauth(),
        ctxActiveMember(),
        ctxActiveSupport(),
        ctxActiveAdmin(),
        ctxActiveSuperAdmin(),
      ]) {
        await assertFails(setDoc(doc(db, 'enquiries', 'enq-bypass'), enquiryPayload));
      }

      // Unauth & member cannot read enquiries
      await assertFails(getDoc(doc(ctxUnauth(), 'enquiries', 'enq-1')));
      await assertFails(getDoc(doc(ctxActiveMember(), 'enquiries', 'enq-1')));
      await assertFails(getDoc(doc(ctxActiveEditor(), 'enquiries', 'enq-1')));

      // Support Staff reads, bounded-lists, and updates status + active assignedToUid
      const supportDb = ctxActiveSupport();
      await assertSucceeds(getDoc(doc(supportDb, 'enquiries', 'enq-1')));
      await assertSucceeds(getDocs(query(collection(supportDb, 'enquiries'), limit(25))));
      await assertFails(getDocs(collection(supportDb, 'enquiries')));
      await assertSucceeds(
        updateDoc(doc(supportDb, 'enquiries', 'enq-1'), {
          status: 'IN_PROGRESS',
          assignedToUid: UIDS.supportActive,
          updatedAt: serverTimestamp(),
        })
      );

      // Assigning to suspended user or editing PII DENIED; delete DENIED
      await assertFails(
        updateDoc(doc(supportDb, 'enquiries', 'enq-1'), {
          assignedToUid: UIDS.adminSuspended,
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(supportDb, 'enquiries', 'enq-1'), {
          email: 'tampered@example.com',
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(deleteDoc(doc(ctxActiveSuperAdmin(), 'enquiries', 'enq-1')));
    });

    it('enforces complaints: verified active member own create/read, Support Staff manage, no delete', async () => {
      const memberDb = ctxActiveMember();
      await assertSucceeds(
        setDoc(doc(memberDb, 'complaints', 'comp-new-1'), {
          uid: UIDS.memberActive,
          complainantName: 'Active Member',
          email: 'MEMBER.ACTIVE@alfaresearch.test',
          subject: 'Clarification on disclosure archiving',
          description: 'Requesting reference timestamp for the quarterly risk disclosure archive.',
          status: 'OPEN',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );

      // Unverified, suspended, spoofed email, or non-OPEN initial status DENIED
      await assertFails(
        setDoc(doc(ctxUnverifiedMember(), 'complaints', 'comp-unverified'), {
          uid: UIDS.memberUnverified,
          complainantName: 'Unverified Member',
          email: 'member.unverified@alfaresearch.test',
          subject: 'Unverified submission attempt',
          description: 'Should be rejected because email_verified is false.',
          status: 'OPEN',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        setDoc(doc(memberDb, 'complaints', 'comp-spoof'), {
          uid: UIDS.memberActive,
          complainantName: 'Active Member',
          email: 'someone.else@example.com',
          subject: 'Email spoofing attempt',
          description: 'Trying to submit a complaint under another email address.',
          status: 'OPEN',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );

      // Owner reads own, cannot update status or read others
      await assertSucceeds(getDoc(doc(memberDb, 'complaints', 'comp-member-1')));
      await assertFails(getDoc(doc(ctxPaidMember(), 'complaints', 'comp-member-1')));
      await assertFails(
        updateDoc(doc(memberDb, 'complaints', 'comp-member-1'), {
          status: 'RESOLVED',
          updatedAt: serverTimestamp(),
        })
      );

      // Support Staff reads, bounded-lists, updates status ONLY; delete DENIED
      await assertSucceeds(getDoc(doc(ctxActiveSupport(), 'complaints', 'comp-member-1')));
      await assertSucceeds(getDocs(query(collection(ctxActiveSupport(), 'complaints'), limit(20))));
      await assertSucceeds(
        updateDoc(doc(ctxActiveSupport(), 'complaints', 'comp-member-1'), {
          status: 'UNDER_REVIEW',
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(deleteDoc(doc(ctxActiveSuperAdmin(), 'complaints', 'comp-member-1')));
    });

    it('blocks ALL browser clients from forging/mutating auditLogs; restricts reads to active Admin/Super Admin (bounded)', async () => {
      // Admin & Super Admin can get and bounded-list
      await assertSucceeds(getDoc(doc(ctxActiveAdmin(), 'auditLogs', 'audit-1')));
      await assertSucceeds(getDocs(query(collection(ctxActiveAdmin(), 'auditLogs'), limit(50))));
      await assertSucceeds(getDoc(doc(ctxActiveSuperAdmin(), 'auditLogs', 'audit-1')));

      // Unbounded list, Support Staff, Editor, Member, Unauth, Suspended Admin/Super Admin DENIED
      await assertFails(getDocs(collection(ctxActiveAdmin(), 'auditLogs')));
      await assertFails(getDocs(query(collection(ctxActiveAdmin(), 'auditLogs'), limit(51))));
      await assertFails(getDoc(doc(ctxActiveSupport(), 'auditLogs', 'audit-1')));
      await assertFails(getDoc(doc(ctxActiveEditor(), 'auditLogs', 'audit-1')));
      await assertFails(getDoc(doc(ctxActiveMember(), 'auditLogs', 'audit-1')));
      await assertFails(getDoc(doc(ctxUnauth(), 'auditLogs', 'audit-1')));

      // Zero browser create/update/delete across ALL roles (including Support Staff trying to emit admin events & Super Admin)
      const forgedLog = {
        eventType: 'USER_ROLE_CHANGED',
        actorUid: UIDS.supportActive,
        actorRole: 'SUPPORT_STAFF',
        targetCollection: 'users',
        targetId: UIDS.memberActive,
        actionResult: 'SUCCESS',
        summary: 'Forged administrative audit log from client SDK.',
        createdAt: serverTimestamp(),
      };
      for (const db of [
        ctxUnauth(),
        ctxActiveMember(),
        ctxActiveSupport(),
        ctxActiveEditor(),
        ctxActiveAdmin(),
        ctxActiveSuperAdmin(),
        ctxBootstrappedSuperAdmin(),
      ]) {
        await assertFails(setDoc(doc(db, 'auditLogs', 'audit-forged'), forgedLog));
        await assertFails(updateDoc(doc(db, 'auditLogs', 'audit-1'), { summary: 'Tampered' }));
        await assertFails(deleteDoc(doc(db, 'auditLogs', 'audit-1')));
      }
    });

    it('enforces complianceSettings: no public read, Admin-only get on global, zero client writes, invalid checklist fails closed', async () => {
      // Public, Member, Editor, Support, Suspended Admin/Super Admin CANNOT read /complianceSettings/global
      await assertFails(getDoc(doc(ctxUnauth(), 'complianceSettings', 'global')));
      await assertFails(getDoc(doc(ctxActiveMember(), 'complianceSettings', 'global')));
      await assertFails(getDoc(doc(ctxActiveEditor(), 'complianceSettings', 'global')));
      await assertFails(getDoc(doc(ctxActiveSupport(), 'complianceSettings', 'global')));
      await assertFails(getDoc(doc(ctxSuspendedAdmin(), 'complianceSettings', 'global')));
      await assertFails(getDoc(doc(ctxSuspendedSuperAdmin(), 'complianceSettings', 'global')));

      // Active Admin & Super Admin CAN get global; pre-bootstrap email WITHOUT profile (H-1), list, and non-global IDs DENIED
      await assertSucceeds(getDoc(doc(ctxActiveAdmin(), 'complianceSettings', 'global')));
      await assertSucceeds(getDoc(doc(ctxActiveSuperAdmin(), 'complianceSettings', 'global')));
      await assertFails(getDoc(doc(ctxBootstrappedSuperAdmin(), 'complianceSettings', 'global')));
      await assertFails(getDocs(collection(ctxActiveSuperAdmin(), 'complianceSettings')));
      await assertFails(getDoc(doc(ctxActiveSuperAdmin(), 'complianceSettings', 'other-doc')));

      // Zero direct client create/update/delete even for Super Admin & Bootstrapped Super Admin
      for (const db of [ctxUnauth(), ctxActiveMember(), ctxActiveAdmin(), ctxActiveSuperAdmin(), ctxBootstrappedSuperAdmin()]) {
        await assertFails(setDoc(doc(db, 'complianceSettings', 'global'), makeAuthorizedComplianceDoc()));
        await assertFails(
          updateDoc(doc(db, 'complianceSettings', 'global'), { paidResearchDistributionEnabled: true })
        );
        await assertFails(deleteDoc(doc(db, 'complianceSettings', 'global')));
      }

      // Invalid verification checklist (e.g., legalReviewCompleted: false OR incomplete 9-item verificationChecklist)
      // MUST NOT activate regulated research functionality!
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(
          doc(asDb(ctx), 'complianceSettings', 'global'),
          makeAuthorizedComplianceDoc({ legalReviewCompleted: false })
        );
      });
      await assertFails(getDoc(doc(ctxPaidMember(), 'researchCalls', 'call-reg-published')));
      await assertFails(
        updateDoc(doc(ctxActiveAdmin(), 'researchCalls', 'call-reg-review'), {
          status: 'Published',
          updatedAt: serverTimestamp(),
        })
      );

      // Even if top-level booleans are true, an incomplete verificationChecklist map MUST fail closed!
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(
          doc(asDb(ctx), 'complianceSettings', 'global'),
          makeAuthorizedComplianceDoc({
            verificationChecklist: {
              registrationEligibilityVerified: true,
              entityDisclosuresRecorded: true,
              qualificationsVerified: true,
              complianceOfficerRecorded: true,
              clientDocumentationApproved: true,
              riskDisclosuresApproved: true,
              feeStructureApproved: true,
              auditProceduresEstablished: true,
              legalSignOffCompleted: false, // <-- incomplete checklist!
            },
          })
        );
      });
      await assertFails(getDoc(doc(ctxPaidMember(), 'researchCalls', 'call-reg-published')));
      await assertFails(
        updateDoc(doc(ctxActiveAdmin(), 'researchCalls', 'call-reg-review'), {
          status: 'Published',
          updatedAt: serverTimestamp(),
        })
      );
    });
  });

  // =========================================================================
  // 14. Data Validation, Missing Compliance Fail-Closed & Default Deny (4F)
  // =========================================================================
  describe('14. Data Validation, Fail-Closed Compliance & Default Deny', () => {
    it('rejects unknown fields, invalid types, malformed document IDs, oversized strings, and non-server timestamps', async () => {
      const memberDb = ctxActiveMember();
      const editorDb = ctxActiveEditor();

      // Unknown field on watchlist
      await assertFails(
        setDoc(doc(memberDb, 'watchlists', 'wl-unknown'), {
          uid: UIDS.memberActive,
          symbol: 'SBIN',
          exchange: 'NSE',
          instrumentName: 'State Bank of India',
          category: 'Banks',
          injectedAdminFlag: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );

      // Malformed document ID (contains illegal characters or exceeds 128 chars)
      await assertFails(
        setDoc(doc(memberDb, 'watchlists', 'bad.id!space'), {
          uid: UIDS.memberActive,
          symbol: 'SBIN',
          exchange: 'NSE',
          instrumentName: 'State Bank of India',
          category: 'Banks',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        setDoc(doc(memberDb, 'watchlists', 'a'.repeat(129)), {
          uid: UIDS.memberActive,
          symbol: 'SBIN',
          exchange: 'NSE',
          instrumentName: 'State Bank of India',
          category: 'Banks',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );

      // Oversized string (notes > 500 chars; displayName > 120 chars; rationale > 5000 chars)
      await assertFails(
        setDoc(doc(memberDb, 'watchlists', 'wl-oversized'), {
          uid: UIDS.memberActive,
          symbol: 'SBIN',
          exchange: 'NSE',
          instrumentName: 'State Bank of India',
          category: 'Banks',
          notes: 'x'.repeat(501),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(memberDb, 'users', UIDS.memberActive), {
          displayName: 'A'.repeat(121),
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        setDoc(doc(editorDb, 'researchCalls', 'call-oversized'), {
          ...makeResearchCallPayload({ rationale: 'R'.repeat(5001) }),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );

      // Invalid types (entryMax < entryMin, negative stopLoss, string instead of number)
      await assertFails(
        setDoc(doc(editorDb, 'researchCalls', 'call-bad-price'), {
          ...makeResearchCallPayload({ entryMin: 1700, entryMax: 1600 }),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        setDoc(doc(editorDb, 'researchCalls', 'call-bad-type'), {
          ...makeResearchCallPayload({ stopLoss: '1500' }),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );

      // Invalid timestamp (client-supplied past timestamp instead of serverTimestamp / request.time)
      await assertFails(
        setDoc(doc(memberDb, 'watchlists', 'wl-fake-ts'), {
          uid: UIDS.memberActive,
          symbol: 'SBIN',
          exchange: 'NSE',
          instrumentName: 'State Bank of India',
          category: 'Banks',
          createdAt: Timestamp.fromDate(new Date('2020-01-01T00:00:00.000Z')),
          updatedAt: Timestamp.fromDate(new Date('2020-01-01T00:00:00.000Z')),
        })
      );
    });

    it('fails closed when /complianceSettings/global is completely missing', async () => {
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await deleteDoc(doc(asDb(ctx), 'complianceSettings', 'global'));
      });

      await assertFails(getDoc(doc(ctxPaidMember(), 'researchCalls', 'call-reg-published')));
      await assertFails(getDoc(doc(ctxPaidMember(), 'researchOutcomes', 'outcome-actual-1')));
      await assertFails(
        updateDoc(doc(ctxActiveAdmin(), 'researchCalls', 'call-reg-review'), {
          status: 'Published',
          updatedAt: serverTimestamp(),
        })
      );
    });

    it('denies ALL unlisted top-level collections and nested subcollections even for SUPER_ADMIN', async () => {
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        const db = asDb(ctx);
        await setDoc(doc(db, 'unlistedCollection', 'secret-1'), { flag: true });
        await setDoc(doc(db, 'users', UIDS.memberActive, 'privateTokens', 'tok-1'), { secret: 'xyz' });
        await setDoc(doc(db, 'researchCalls', 'call-reg-published', 'internalDrafts', 'note-1'), {
          text: 'internal',
        });
      });

      for (const db of [ctxUnauth(), ctxActiveMember(), ctxActiveAdmin(), ctxActiveSuperAdmin(), ctxBootstrappedSuperAdmin()]) {
        await assertFails(getDoc(doc(db, 'unlistedCollection', 'secret-1')));
        await assertFails(setDoc(doc(db, 'unlistedCollection', 'secret-2'), { flag: true }));
        await assertFails(getDoc(doc(db, 'users', UIDS.memberActive, 'privateTokens', 'tok-1')));
        await assertFails(setDoc(doc(db, 'users', UIDS.memberActive, 'privateTokens', 'tok-2'), { secret: 'abc' }));
        await assertFails(getDoc(doc(db, 'researchCalls', 'call-reg-published', 'internalDrafts', 'note-1')));
      }
    });

    it('handles null-safe getDoc on nonexistent documents cleanly across subscriptions, payments, watchlists, notifications, articles, and complaints', async () => {
      // Authorized staff reading nonexistent documents SUCCEEDS cleanly with exists() === false
      const subMissing = await assertSucceeds(getDoc(doc(ctxActiveAdmin(), 'subscriptions', 'sub-does-not-exist')));
      expect(subMissing.exists()).toBe(false);

      const payMissing = await assertSucceeds(getDoc(doc(ctxActiveAdmin(), 'payments', 'pay-does-not-exist')));
      expect(payMissing.exists()).toBe(false);

      const notifMissing = await assertSucceeds(getDoc(doc(ctxActiveAdmin(), 'notifications', 'notif-does-not-exist')));
      expect(notifMissing.exists()).toBe(false);

      const artMissing = await assertSucceeds(getDoc(doc(ctxActiveEditor(), 'articles', 'art-does-not-exist')));
      expect(artMissing.exists()).toBe(false);

      const compMissing = await assertSucceeds(getDoc(doc(ctxActiveSupport(), 'complaints', 'comp-does-not-exist')));
      expect(compMissing.exists()).toBe(false);

      // Members / unauthenticated clients probing nonexistent documents are cleanly DENIED (no null dereference)
      await assertFails(getDoc(doc(ctxActiveMember(), 'subscriptions', 'sub-does-not-exist')));
      await assertFails(getDoc(doc(ctxActiveMember(), 'payments', 'pay-does-not-exist')));
      await assertFails(getDoc(doc(ctxActiveMember(), 'watchlists', 'wl-does-not-exist')));
      await assertFails(getDoc(doc(ctxActiveMember(), 'notifications', 'notif-does-not-exist')));
      await assertFails(getDoc(doc(ctxActiveMember(), 'complaints', 'comp-does-not-exist')));
      await assertFails(getDoc(doc(ctxUnauth(), 'articles', 'art-does-not-exist')));
    });
  });
});
