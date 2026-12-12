import type { ComplianceStatus, RegulatoryMode } from '../types/domain.js';

export const VERIFICATION_CHECKLIST_KEYS = [
  'registrationEligibilityVerified',
  'entityDisclosuresRecorded',
  'qualificationsVerified',
  'complianceOfficerRecorded',
  'clientDocumentationApproved',
  'riskDisclosuresApproved',
  'feeStructureApproved',
  'auditProceduresEstablished',
  'legalSignOffCompleted',
] as const;

export type VerificationChecklistKey = (typeof VERIFICATION_CHECKLIST_KEYS)[number];
export type VerificationChecklist = Record<VerificationChecklistKey, boolean>;

export interface ServerComplianceConfig {
  regulatoryStatus: RegulatoryMode;
  registrationVerified: boolean;
  requiredDisclosuresApproved: boolean;
  legalReviewCompleted: boolean;
  paidResearchDistributionEnabled: boolean;
  paidSubscriptionCollectionEnabled: boolean;
  lastUpdatedAt: string;
  verificationChecklist: VerificationChecklist;
}

/**
 * Validates that an unknown object is a well-formed 9-item boolean checklist
 * with no missing, extra, or non-boolean properties.
 */
export function isValidVerificationChecklistShape(value: unknown): value is VerificationChecklist {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record);
  if (keys.length !== VERIFICATION_CHECKLIST_KEYS.length) {
    return false;
  }
  for (const key of VERIFICATION_CHECKLIST_KEYS) {
    if (typeof record[key] !== 'boolean') {
      return false;
    }
  }
  return true;
}

/**
 * Returns true ONLY if all 9 mandatory verification checklist items are strictly boolean true.
 * Matches `hasValidVerificationChecklist(c)` in firestore.rules identically.
 */
export function hasCompleteVerificationChecklist(value: unknown): boolean {
  if (!isValidVerificationChecklistShape(value)) {
    return false;
  }
  return VERIFICATION_CHECKLIST_KEYS.every((key) => value[key] === true);
}

/**
 * Fail-closed default compliance configuration.
 * CRITICAL: paidResearchDistributionEnabled, paidSubscriptionCollectionEnabled, and
 * all 9 verificationChecklist items MUST remain false by default.
 */
export function createDefaultComplianceConfig(): ServerComplianceConfig {
  return {
    regulatoryStatus: 'DEVELOPMENT_EDUCATIONAL',
    registrationVerified: false,
    requiredDisclosuresApproved: false,
    legalReviewCompleted: false,
    paidResearchDistributionEnabled: false,
    paidSubscriptionCollectionEnabled: false,
    lastUpdatedAt: new Date().toISOString(),
    verificationChecklist: {
      registrationEligibilityVerified: false,
      entityDisclosuresRecorded: false,
      qualificationsVerified: false,
      complianceOfficerRecorded: false,
      clientDocumentationApproved: false,
      riskDisclosuresApproved: false,
      feeStructureApproved: false,
      auditProceduresEstablished: false,
      legalSignOffCompleted: false,
    },
  };
}

/**
 * Independently evaluates whether regulated research distribution is permitted.
 * Fails closed on missing, null, or incomplete compliance configuration or checklist.
 * Strictly synchronized with `isRegulatedResearchActive()` in firestore.rules.
 */
export function isRegulatedResearchPermitted(
  config: Partial<ServerComplianceConfig> | null | undefined
): boolean {
  if (!config) return false;
  return (
    config.regulatoryStatus === 'AUTHORIZED_RESEARCH' &&
    config.registrationVerified === true &&
    config.requiredDisclosuresApproved === true &&
    config.legalReviewCompleted === true &&
    config.paidResearchDistributionEnabled === true &&
    hasCompleteVerificationChecklist(config.verificationChecklist)
  );
}

/**
 * Independently evaluates whether paid subscription fee collection is permitted.
 * Fails closed on missing, null, or incomplete compliance configuration or checklist.
 * Strictly synchronized with `isPaidSubscriptionActive()` in firestore.rules.
 */
export function isPaidSubscriptionPermitted(
  config: Partial<ServerComplianceConfig> | null | undefined
): boolean {
  if (!config) return false;
  return (
    config.regulatoryStatus === 'AUTHORIZED_RESEARCH' &&
    config.registrationVerified === true &&
    config.requiredDisclosuresApproved === true &&
    config.legalReviewCompleted === true &&
    config.paidSubscriptionCollectionEnabled === true &&
    hasCompleteVerificationChecklist(config.verificationChecklist)
  );
}

export function serializeComplianceStatus(config: ServerComplianceConfig): ComplianceStatus {
  const regulated = isRegulatedResearchPermitted(config);
  const payments = isPaidSubscriptionPermitted(config);
  const completed = VERIFICATION_CHECKLIST_KEYS.filter(
    (key) => config.verificationChecklist?.[key] === true
  ).length;
  const total = VERIFICATION_CHECKLIST_KEYS.length;

  return {
    mode: config.regulatoryStatus,
    regulatoryStatus: config.regulatoryStatus,
    registrationVerified: config.registrationVerified,
    requiredDisclosuresApproved: config.requiredDisclosuresApproved,
    legalReviewCompleted: config.legalReviewCompleted,
    paidResearchDistributionEnabled: regulated,
    paidSubscriptionCollectionEnabled: payments,
    regulatedResearchEnabled: regulated,
    paidSubscriptionsEnabled: payments,
    paymentCollectionEnabled: payments,
    lastUpdatedAt: config.lastUpdatedAt,
    verificationSummary: {
      completed,
      total,
    },
  };
}

/**
 * Validates that an admin compliance update cannot turn on paid flags
 * unless all mandatory verification flags AND all 9 verificationChecklist items are strictly true,
 * and rejects any malformed or non-boolean verificationChecklist payload.
 */
export function validateComplianceUpdate(
  next: Partial<ServerComplianceConfig>
): { valid: boolean; reason?: string } {
  if (
    next.verificationChecklist !== undefined &&
    !isValidVerificationChecklistShape(next.verificationChecklist)
  ) {
    return {
      valid: false,
      reason:
        'verificationChecklist must include all 9 required boolean fields with no malformed or unexpected entries.',
    };
  }

  const wantsPaidResearch = next.paidResearchDistributionEnabled === true;
  const wantsPaidCheckout = next.paidSubscriptionCollectionEnabled === true;

  if (wantsPaidResearch || wantsPaidCheckout) {
    if (
      next.regulatoryStatus !== 'AUTHORIZED_RESEARCH' ||
      next.registrationVerified !== true ||
      next.requiredDisclosuresApproved !== true ||
      next.legalReviewCompleted !== true
    ) {
      return {
        valid: false,
        reason:
          'Cannot enable paid research distribution or subscription collection until regulatoryStatus is AUTHORIZED_RESEARCH and registrationVerified, requiredDisclosuresApproved, and legalReviewCompleted are all true.',
      };
    }

    if (!hasCompleteVerificationChecklist(next.verificationChecklist)) {
      return {
        valid: false,
        reason:
          'Cannot enable paid research distribution or subscription collection until all 9 verificationChecklist items are explicitly verified true.',
      };
    }
  }

  return { valid: true };
}
