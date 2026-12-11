import React, { createContext, useContext, useEffect, useState } from 'react';
import type { ComplianceStatus } from '../types/domain';

const DEFAULT_SAFE_STATE: ComplianceStatus = {
  mode: 'DEVELOPMENT_EDUCATIONAL',
  regulatoryStatus: 'DEVELOPMENT_EDUCATIONAL',
  registrationVerified: false,
  requiredDisclosuresApproved: false,
  legalReviewCompleted: false,
  paidResearchDistributionEnabled: false,
  paidSubscriptionCollectionEnabled: false,
  regulatedResearchEnabled: false,
  paidSubscriptionsEnabled: false,
  paymentCollectionEnabled: false,
  lastUpdatedAt: new Date().toISOString(),
  verificationSummary: {
    completed: 0,
    total: 9,
  },
};

interface ComplianceContextValue {
  status: ComplianceStatus;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

const ComplianceContext = createContext<ComplianceContextValue>({
  status: DEFAULT_SAFE_STATE,
  loading: true,
  error: null,
  refresh: async () => {},
});

export function ComplianceProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<ComplianceStatus>(DEFAULT_SAFE_STATE);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const fetchComplianceStatus = async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/compliance/status', {
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) {
        throw new Error('Unable to verify regulatory activation status.');
      }
      const data = (await res.json()) as ComplianceStatus;
      setStatus(data);
      setError(null);
    } catch {
      setStatus(DEFAULT_SAFE_STATE);
      setError('Server verification unavailable; defaulting to Educational Mode.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchComplianceStatus();
  }, []);

  return (
    <ComplianceContext.Provider value={{ status, loading, error, refresh: fetchComplianceStatus }}>
      {children}
    </ComplianceContext.Provider>
  );
}

export function useCompliance() {
  return useContext(ComplianceContext);
}
