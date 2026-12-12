import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { ComplianceProvider } from './context/ComplianceContext';
import { AuthProvider } from './context/AuthContext';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { PublicLayout } from './components/layout/PublicLayout';
import { HomePage } from './pages/HomePage';
import { AboutPage } from './pages/AboutPage';
import { MethodologyPage } from './pages/MethodologyPage';
import { ResearchCategoriesPage } from './pages/ResearchCategoriesPage';
import { InsightsPage } from './pages/InsightsPage';
import { ArticleDetailPage } from './pages/ArticleDetailPage';
import { MembershipPage } from './pages/MembershipPage';
import { ContactPage } from './pages/ContactPage';
import { LegalDocumentPage } from './pages/LegalDocumentPage';
import { PortalAccessPage } from './pages/PortalAccessPage';
import { MemberDashboardPage } from './pages/MemberDashboardPage';
import { ResearchDetailPage } from './pages/ResearchDetailPage';

function NotFoundPage() {
  return (
    <div className="max-w-[1240px] mx-auto px-6 py-24 text-center space-y-4">
      <p className="font-mono text-xs text-[#8E733E]">404</p>
      <h1 className="font-serif text-4xl font-semibold text-[#172B4D]">Page Not Found</h1>
      <p className="text-sm text-[#526174] max-w-md mx-auto">
        The requested resource could not be located on ALFA RESEARCH.
      </p>
      <div className="pt-2">
        <Link
          to="/"
          className="inline-flex items-center px-5 py-2.5 text-sm font-semibold text-white bg-[#172B4D] hover:bg-[#0F1E38] rounded-sm transition-colors"
        >
          Return to Homepage
        </Link>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <ComplianceProvider>
          <AuthProvider>
            <PublicLayout>
              <Routes>
                <Route path="/" element={<HomePage />} />
                <Route path="/about" element={<AboutPage />} />
                <Route path="/research-approach" element={<MethodologyPage />} />
                <Route path="/methodology" element={<MethodologyPage />} />
                <Route path="/research-categories" element={<ResearchCategoriesPage />} />
                <Route path="/insights" element={<InsightsPage />} />
                <Route path="/insights/:slug" element={<ArticleDetailPage />} />
                <Route path="/membership" element={<MembershipPage />} />
                <Route path="/contact" element={<ContactPage />} />
                <Route path="/legal/:docType" element={<LegalDocumentPage />} />
                <Route path="/portal" element={<PortalAccessPage />} />
                <Route path="/dashboard" element={<MemberDashboardPage />} />
                <Route path="/dashboard/research/:slug" element={<ResearchDetailPage />} />
                <Route path="*" element={<NotFoundPage />} />
              </Routes>
            </PublicLayout>
          </AuthProvider>
        </ComplianceProvider>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
