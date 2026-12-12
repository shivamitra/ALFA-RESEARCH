/**
 * Complete application domain schema foundations for ALFA RESEARCH.
 * Maps 1-to-1 to the 13 Firestore collections to be provisioned in Phase 2:
 * users, subscriptions, payments, researchCalls, researchRevisions,
 * researchOutcomes, watchlists, notifications, articles, enquiries,
 * complaints, auditLogs, complianceSettings.
 */

export type UserRole =
  | 'SUPER_ADMIN'
  | 'ADMIN'
  | 'RESEARCH_EDITOR'
  | 'SUPPORT_STAFF'
  | 'MEMBER';

export type AccountStatus = 'ACTIVE' | 'PENDING_VERIFICATION' | 'SUSPENDED' | 'CLOSED';

export type EnquiryStatus = 'NEW' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED';

export type AuditEventType =
  | 'USER_ROLE_CHANGED'
  | 'ACCOUNT_STATUS_CHANGED'
  | 'ENQUIRY_STATUS_CHANGED'
  | 'COMPLIANCE_SETTING_CHANGED'
  | 'SUBSCRIPTION_ENTITLEMENT_CHANGED'
  | 'RESEARCH_WORKFLOW_ACTION'
  | 'ADMIN_SENSITIVE_ACCESS';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  phone?: string;
  role: UserRole;
  status: AccountStatus;
  emailVerified: boolean;
  termsAccepted: boolean;
  createdAt: string;
  updatedAt: string;
}

export type RegulatoryMode = 'DEVELOPMENT_EDUCATIONAL' | 'AUTHORIZED_RESEARCH';

export interface ComplianceVerificationChecklist {
  registrationEligibilityVerified: boolean;
  entityDisclosuresRecorded: boolean;
  qualificationsVerified: boolean;
  complianceOfficerRecorded: boolean;
  clientDocumentationApproved: boolean;
  riskDisclosuresApproved: boolean;
  feeStructureApproved: boolean;
  auditProceduresEstablished: boolean;
  legalSignOffCompleted: boolean;
}

export interface ComplianceStatus {
  mode: RegulatoryMode;
  regulatoryStatus: RegulatoryMode;
  registrationVerified: boolean;
  requiredDisclosuresApproved: boolean;
  legalReviewCompleted: boolean;
  paidResearchDistributionEnabled: boolean;
  paidSubscriptionCollectionEnabled: boolean;
  regulatedResearchEnabled: boolean;
  paidSubscriptionsEnabled: boolean;
  paymentCollectionEnabled: boolean;
  lastUpdatedAt: string;
  verificationSummary: {
    completed: number;
    total: number;
  };
}

export interface ComplianceSettings extends ComplianceVerificationChecklist {
  id: 'global';
  mode: RegulatoryMode;
  regulatedResearchEnabled: boolean;
  paidSubscriptionsEnabled: boolean;
  legalEntityName?: string;
  registrationDisclosure?: string;
  complianceOfficerName?: string;
  complianceOfficerEmail?: string;
  grievanceOfficerDetails?: string;
  updatedByUid?: string;
  updatedAt: string;
}

export type ResearchStatus =
  | 'Draft'
  | 'Under Review'
  | 'Published'
  | 'Active'
  | 'Target Reached'
  | 'Stop-Loss Reached'
  | 'Closed'
  | 'Cancelled'
  | 'Suspended';

export type ResearchCategory =
  | 'Core Equity'
  | 'Sectoral Thematic'
  | 'Mid-Cap Value'
  | 'Special Situations'
  | 'Macro & Fixed Income';

export type RiskClassification = 'Moderate' | 'Moderately High' | 'High';

export interface ResearchCall {
  id: string;
  instrumentName: string;
  exchange: 'NSE' | 'BSE';
  symbol: string;
  category: ResearchCategory;
  publishedAt: string | null;
  entryRange: { min: number; max: number; currency: 'INR' };
  targetLevels: number[];
  stopLoss: number;
  investmentHorizon: string;
  rationale: string;
  riskClassification: RiskClassification;
  status: ResearchStatus;
  revisionNumber: number;
  isIllustrativeDemo: boolean;
  createdByUid: string;
  approvedByUid?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ResearchRevision {
  id: string;
  researchCallId: string;
  revisionNumber: number;
  snapshot: Omit<ResearchCall, 'id'>;
  changeSummary: string;
  editedByUid: string;
  createdAt: string;
}

export interface ResearchOutcome {
  id: string;
  researchCallId: string;
  entryPrice: number;
  exitPrice: number;
  transactionCostBps: number;
  corporateActionsAdjusted: boolean;
  priceDataSource: string;
  methodologyNote: string;
  resultClassification: 'Illustrative' | 'Backtested' | 'Actual';
  holdingPeriodDays: number;
  closedAt: string;
}

export interface WatchlistItem {
  id: string;
  uid: string;
  symbol: string;
  exchange: 'NSE' | 'BSE';
  instrumentName: string;
  category: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ServerSessionInfo {
  uid: string;
  email: string;
  emailVerified: boolean;
  role: UserRole;
  status: AccountStatus | 'UNKNOWN' | 'UNVERIFIED';
  roleSource: string;
  permissions: string[];
}

export interface EducationalStudy {
  id: string;
  slug: string;
  kind: 'monograph' | 'framework' | 'firestore_article' | 'illustrative_demo';
  title: string;
  subtitle: string;
  category: string;
  readTimeMinutes?: number;
  horizon?: string;
  riskClassification: string;
  publishedLabel: string;
  excerpt: string;
  keyTakeaways: string[];
  sections: Array<{
    heading: string;
    paragraphs: string[];
    marginNote?: {
      label: string;
      text: string;
    };
  }>;
  disclaimerNote: string;
  imageUrl?: string;
  imageCaption?: string;
  seriesId?: string;
  firestoreCallMeta?: {
    symbol: string;
    exchange: 'NSE' | 'BSE';
    entryMin: number;
    entryMax: number;
    stopLoss: number;
    status: ResearchStatus;
    revisionNumber: number;
    isIllustrativeDemo: true;
  };
}

export type BillingPeriod = 'monthly' | 'quarterly' | 'annual';

export interface SubscriptionPlan {
  id: string;
  categoryKey: 'educational_access' | 'equity_cash' | 'futures_options' | 'combined_research';
  name: string;
  audience: string;
  summary: string;
  billingCadence: {
    monthlyInr: number | null;
    quarterlyInr: number | null;
    annualInr: number | null;
  };
  regulatoryGateRequired: boolean;
  educationalModeAccess: boolean;
  features: Array<{
    label: string;
    detail: string;
    availableInEducationalMode: boolean;
  }>;
  statusNote: string;
}

export interface SubscriptionRecord {
  id: string;
  uid: string;
  planId: string;
  billingPeriod: BillingPeriod;
  status: 'inactive' | 'pending_regulatory_activation' | 'active' | 'cancelled' | 'expired';
  startedAt?: string;
  renewsAt?: string;
  createdAt: string;
}

export interface PaymentRecord {
  id: string;
  uid: string;
  subscriptionId: string;
  amountInr: number;
  currency: 'INR';
  provider: 'razorpay_test' | 'razorpay_live';
  providerOrderId: string;
  providerPaymentId?: string;
  status: 'created' | 'authorized' | 'captured' | 'failed' | 'refunded';
  invoiceNumber?: string;
  createdAt: string;
}

export interface NotificationRecord {
  id: string;
  uid: string | 'broadcast';
  title: string;
  body: string;
  category: 'compliance' | 'editorial' | 'research' | 'account';
  read: boolean;
  createdAt: string;
}

export type ArticleCategory =
  | 'Market Structure'
  | 'Risk Management'
  | 'Technical Analysis'
  | 'Derivatives Education'
  | 'Volatility & Regimes';

export interface Article {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  category: ArticleCategory;
  publishedDate: string;
  readTimeMinutes: number;
  featured?: boolean;
  imageUrl?: string;
  imageCaption?: string;
  excerpt: string;
  keyTakeaways: string[];
  sections: Array<{
    heading: string;
    paragraphs: string[];
    marginNote?: {
      label: string;
      text: string;
    };
  }>;
  disclaimerNote: string;
}

export type EnquiryCategory =
  | 'general_enquiry'
  | 'methodology_question'
  | 'educational_content'
  | 'membership_information'
  | 'compliance_or_legal'
  | 'institutional_media';

export interface EnquiryPayload {
  fullName: string;
  email: string;
  phone: string;
  category: EnquiryCategory;
  subject: string;
  message: string;
  consentAccepted: boolean;
  companyWebsite: string;
  elapsedMs: number;
}

export interface ComplaintRecord {
  id: string;
  uid?: string;
  complainantName: string;
  email: string;
  subject: string;
  description: string;
  status: 'open' | 'under_review' | 'resolved' | 'closed';
  createdAt: string;
  updatedAt: string;
}

export interface AuditLog {
  id: string;
  actorUid: string;
  actorRole: UserRole;
  action: string;
  targetCollection: string;
  targetId: string;
  metadata?: Record<string, string | number | boolean>;
  createdAt: string;
}

export type LegalDocumentSlug =
  | 'privacy-policy'
  | 'terms-and-conditions'
  | 'risk-disclosure'
  | 'refund-and-cancellation'
  | 'disclaimer'
  | 'grievance-redressal'
  | 'regulatory-disclosures';

export interface LegalDocument {
  slug: LegalDocumentSlug;
  title: string;
  shortTitle: string;
  status: 'DRAFT';
  lastRevised: string;
  summary: string;
  sections: Array<{
    number: string;
    heading: string;
    body: string[];
  }>;
}
