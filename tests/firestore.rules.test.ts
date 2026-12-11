import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const rulesText = fs.readFileSync(path.join(ROOT, 'firestore.rules'), 'utf-8');
const blueprint = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'firebase-blueprint.json'), 'utf-8')
) as {
  entities: Record<string, unknown>;
  firestore: Record<string, { schema: string; description: string }>;
};
const indexes = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'firestore.indexes.json'), 'utf-8')
) as { indexes: Array<{ collectionGroup: string }> };

function extractMatchBlock(collectionPath: string): string {
  const escaped = collectionPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`match\\s+${escaped}\\s*\\{([\\s\\S]*?)\\n\\s{4}\\}`, 'm');
  const match = rulesText.match(regex);
  if (!match) {
    throw new Error(`Match block for ${collectionPath} not found in firestore.rules`);
  }
  return match[1];
}

describe('Firestore Security Rules — Static & Structural Security Verification (Phase 2C)', () => {
  it('enforces a global default-deny safety net on /{document=**} with no nested wildcard leaks', () => {
    expect(rulesText).toMatch(/match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/);
    const wildcardMatches = rulesText.match(/=\*\*/g) ?? [];
    expect(wildcardMatches.length).toBe(1);
  });

  it('requires status == ACTIVE, email_verified == true, and authoritative /users/{uid} profiles with ZERO implicit email-only Super Admin elevation', () => {
    expect(rulesText).toContain("currentUserData().status == 'ACTIVE'");
    expect(rulesText).toContain('request.auth.token.email_verified == true');
    expect(rulesText).not.toContain('function isBootstrappedSuperAdmin()');
    expect(rulesText).toMatch(
      /function isBootstrapRetired\(\)\s*\{\s*return exists\(\/databases\/\$\(database\)\/documents\/complianceSettings\/bootstrap\);/
    );
    expect(rulesText).toContain('function isBootstrapProperlyRetired()');
    expect(rulesText).toMatch(/function activeVerifiedRole\(\)[\s\S]*isVerifiedActiveMember\(\)/);
    expect(rulesText).toMatch(/function isSuperAdmin\(\)\s*\{\s*return activeVerifiedRole\(\) == 'SUPER_ADMIN';/);
    expect(rulesText).toMatch(/function isAdmin\(\)\s*\{\s*return activeVerifiedRole\(\) in \['SUPER_ADMIN', 'ADMIN'\];/);
    expect(rulesText).toContain("email.lower() == 'saurav3498@gmail.com'");
  });

  it('covers all 13 collections consistently in firebase-blueprint.json and firestore.rules', () => {
    const expectedCollections = [
      '/users/{userId}',
      '/subscriptions/{subscriptionId}',
      '/payments/{paymentId}',
      '/researchCalls/{callId}',
      '/researchRevisions/{revisionId}',
      '/researchOutcomes/{outcomeId}',
      '/watchlists/{watchlistId}',
      '/notifications/{notificationId}',
      '/articles/{articleId}',
      '/enquiries/{enquiryId}',
      '/complaints/{complaintId}',
      '/auditLogs/{logId}',
      '/complianceSettings/{settingId}',
    ];

    for (const col of expectedCollections) {
      expect(blueprint.firestore[col]).toBeDefined();
      const block = extractMatchBlock(col);
      expect(block).toContain('isValidId(');
    }
  });

  it('users: forces MEMBER on signup, blocks client role/status mutation, restricts Support Staff to MEMBER PII, enforces bounded list, and allows verified-token emailVerified sync', () => {
    const usersBlock = extractMatchBlock('/users/{userId}');
    expect(usersBlock).toContain("incoming().role == 'MEMBER'");
    expect(usersBlock).toContain("incoming().status == 'ACTIVE'");
    expect(usersBlock).toContain(
      '(!isBootstrappedSuperAdminEmail(tokenEmailLower()) || (isBootstrapRetired() && isBootstrapProperlyRetired()))'
    );
    expect(usersBlock).toContain('incoming().email.lower() == tokenEmailLower()');
    expect(usersBlock).toContain("existing().status == 'ACTIVE'");
    expect(usersBlock).toContain('incoming().role == existing().role');
    expect(usersBlock).toContain('incoming().status == existing().status');
    expect(usersBlock).toContain('incoming().emailVerified == isVerifiedUser()');
    expect(usersBlock).toContain("(isSupportStaff() && existing().role == 'MEMBER')");
    expect(usersBlock).toContain('hasBoundedListLimit()');
    expect(usersBlock).toContain('allow delete: if false;');
  });

  it('subscriptions & payments: null-safe gets and deny ALL client create/update/delete to prevent forged entitlements and orphaned payments', () => {
    const subsBlock = extractMatchBlock('/subscriptions/{subscriptionId}');
    expect(subsBlock).toContain('resource != null && isActiveMember() && existing().uid == request.auth.uid');
    expect(subsBlock).toContain('allow create, update, delete: if false;');

    const payBlock = extractMatchBlock('/payments/{paymentId}');
    expect(payBlock).toContain('resource != null && isActiveMember() && existing().uid == request.auth.uid');
    expect(payBlock).toContain('allow create, update, delete: if false;');
  });

  it('enquiries: strictly denies direct public/client creation, enforces bounded staff list, validates active assignedToUid, and forbids delete', () => {
    const enqBlock = extractMatchBlock('/enquiries/{enquiryId}');
    expect(enqBlock).toContain('allow get: if isValidId(enquiryId) && isSupportStaff();');
    expect(enqBlock).toContain('allow list: if isSupportStaff() && hasBoundedListLimit();');
    expect(enqBlock).toContain('allow create: if false;');
    expect(enqBlock).toContain('isValidId(incoming().assignedToUid)');
    expect(enqBlock).toContain('exists(/databases/$(database)/documents/users/$(incoming().assignedToUid))');
    expect(enqBlock).toContain("data.status == 'ACTIVE'");
    expect(enqBlock).toContain('allow delete: if false;');
  });

  it('auditLogs: denies ALL client create/update/delete so audit trails cannot be forged or tampered with', () => {
    const auditBlock = extractMatchBlock('/auditLogs/{logId}');
    expect(auditBlock).toContain('allow get: if isValidId(logId) && isAdmin();');
    expect(auditBlock).toContain('allow list: if isAdmin() && hasBoundedListLimit();');
    expect(auditBlock).toContain('allow create, update, delete: if false;');
  });

  it('complianceSettings: restricts get to Admin only (no public UID exposure) and denies ALL client writes', () => {
    const compBlock = extractMatchBlock('/complianceSettings/{settingId}');
    expect(compBlock).toContain("allow get: if isValidId(settingId) && settingId == 'global' && isAdmin();");
    expect(compBlock).toContain('allow list: if false;');
    expect(compBlock).toContain('allow create, update, delete: if false;');
  });

  it('researchCalls: blocks unpublished illustrative drafts from members, gates regulated research behind paid entitlement, prevents silent parameter edits, and gates all non-demo member-visible statuses', () => {
    const callsBlock = extractMatchBlock('/researchCalls/{callId}');
    // Member-visible status filter on both illustrative demo and regulated branches
    expect(callsBlock).toContain(
      'isVerifiedActiveMember() && existing().isIllustrativeDemo == true && isMemberVisibleResearchStatus(existing().status)'
    );
    expect(callsBlock).toContain(
      'isRegulatedResearchActive() && hasActivePaidResearchEntitlement() && existing().isIllustrativeDemo == false && isMemberVisibleResearchStatus(existing().status)'
    );
    // Educational access separated from paid research entitlement
    expect(rulesText).toContain("'equity-cash', 'futures-options', 'combined-research'");
    expect(rulesText).not.toMatch(/hasActivePaidResearchEntitlement[\s\S]*educational-access/);
    // All non-demo member-visible status transitions gated by isRegulatedResearchActive() inside canApplyResearchCallTier
    expect(callsBlock).toContain('canApplyResearchCallTier(');
    expect(rulesText).toContain(
      '(incoming().isIllustrativeDemo == true || !isMemberVisibleResearchStatus(incoming().status) || isRegulatedResearchActive())'
    );
    // Controlled post-publication revisions require incrementing revisionNumber by +1 AND atomic matching revision doc
    expect(rulesText).toContain('incoming().revisionNumber == existing().revisionNumber + 1');
    expect(rulesText).toContain('hasMatchingAtomicRevision(callId, incoming().revisionNumber)');
    expect(callsBlock).toContain('allow delete: if false;');
  });

  it('researchRevisions & researchOutcomes: immutable history, atomic parent revision check, parent-call lifecycle eligibility, and entitlement-gated reads', () => {
    const revBlock = extractMatchBlock('/researchRevisions/{revisionId}');
    expect(revBlock).toContain('matchesAtomicParentCallIncrement(');
    expect(revBlock).toContain('allow update, delete: if false;');
    expect(revBlock).toContain('hasActivePaidResearchEntitlement()');
    expect(revBlock).toContain('hasBoundedListLimit()');

    const outBlock = extractMatchBlock('/researchOutcomes/{outcomeId}');
    expect(outBlock).toContain('canMemberReadOutcome(existing())');
    expect(outBlock).toContain('isOutcomeParentEligible(');
    expect(rulesText).toContain("status in ['Target Reached', 'Stop-Loss Reached', 'Closed']");
    expect(rulesText).toContain('parent.isIllustrativeDemo == false');
    expect(outBlock).toContain('allow update, delete: if false;');
  });

  it('complaints, watchlists, notifications & articles: null-safe gets, active member status, and verified email matching token', () => {
    const compBlock = extractMatchBlock('/complaints/{complaintId}');
    expect(compBlock).toContain('resource != null && isActiveMember() && existing().uid == request.auth.uid');
    expect(compBlock).toContain('allow create: if isVerifiedActiveMember()');
    expect(compBlock).toContain('incoming().email.lower() == tokenEmailLower()');
    expect(compBlock).toContain('hasBoundedListLimit()');
    expect(compBlock).toContain('allow delete: if false;');

    const watchBlock = extractMatchBlock('/watchlists/{watchlistId}');
    expect(watchBlock).toContain('isActiveMember() && resource != null && existing().uid == request.auth.uid');
    expect(watchBlock).toContain('allow create: if isActiveMember()');

    const notifBlock = extractMatchBlock('/notifications/{notificationId}');
    expect(notifBlock).toContain('resource != null && isActiveMember() && existing().uid == request.auth.uid');

    const artBlock = extractMatchBlock('/articles/{articleId}');
    expect(artBlock).toContain('resource != null && existing().published == true');
  });

  it('defines composite Firestore indexes for multi-field queried collections', () => {
    const indexedGroups = new Set(indexes.indexes.map((idx) => idx.collectionGroup));
    expect(indexedGroups.has('subscriptions')).toBe(true);
    expect(indexedGroups.has('enquiries')).toBe(true);
    expect(indexedGroups.has('auditLogs')).toBe(true);
    expect(indexedGroups.has('researchCalls')).toBe(true);
  });
});
