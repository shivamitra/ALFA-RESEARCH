import React from 'react';
import type { FirestoreErrorInfo } from '../../lib/firebase';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
  firestoreError?: FirestoreErrorInfo | null;
}

function tryParseFirestoreError(raw: string): FirestoreErrorInfo | null {
  try {
    const parsed = JSON.parse(raw) as Partial<FirestoreErrorInfo>;
    if (parsed && typeof parsed.error === 'string' && typeof parsed.operationType === 'string') {
      return parsed as FirestoreErrorInfo;
    }
    return null;
  } catch {
    return null;
  }
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = {
      hasError: false,
      message: '',
      firestoreError: null,
    };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    const firestoreError = tryParseFirestoreError(error.message);
    if (firestoreError) {
      const isPermission = firestoreError.error.toLowerCase().includes('permission');
      return {
        hasError: true,
        firestoreError,
        message: isPermission
          ? 'Your account does not have permission to access the requested database resource.'
          : 'A database communication error occurred while loading this view.',
      };
    }

    return {
      hasError: true,
      firestoreError: null,
      message: 'An unexpected application error occurred while rendering this section.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('ALFA RESEARCH ErrorBoundary caught error:', error.message);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen bg-[#FAFAF7] flex items-center justify-center px-6 py-16">
        <div className="max-w-lg w-full bg-[#FFFFFF] border border-[#E5E9EF] p-8 space-y-5">
          <p className="font-mono text-xs text-[#8E733E]">APPLICATION NOTICE</p>
          <h1 className="font-serif text-2xl font-semibold text-[#172B4D]">
            Unable to complete this view
          </h1>
          <p className="text-sm leading-relaxed text-[#526174]">{this.state.message}</p>

          {this.state.firestoreError && (
            <div className="bg-[#FAFAF7] border border-[#E5E9EF] p-3.5 text-xs font-mono text-[#526174] space-y-1">
              <p>Operation: {this.state.firestoreError.operationType}</p>
              {this.state.firestoreError.path && <p>Resource: {this.state.firestoreError.path}</p>}
            </div>
          )}

          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '', firestoreError: null })}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#172B4D] hover:bg-[#0F1E38] rounded-sm transition-colors"
            >
              Retry View
            </button>
            <a
              href="/"
              className="px-4 py-2 text-xs font-semibold text-[#172B4D] border border-[#E5E9EF] hover:border-[#172B4D] rounded-sm transition-colors"
            >
              Return to Homepage
            </a>
          </div>
        </div>
      </div>
    );
  }
}
