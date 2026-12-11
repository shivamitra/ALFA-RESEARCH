import { Link } from 'react-router-dom';
import { BRAND } from '../../config/brand';
import { LEGAL_DOCUMENTS } from '../../data/legalDocuments';
import { useCompliance } from '../../context/ComplianceContext';

export function SiteFooter() {
  const { status } = useCompliance();

  return (
    <footer className="bg-[#FAFAF7] border-t border-[#E5E9EF] text-[#526174]">
      <div className="max-w-[1240px] mx-auto px-6 py-16">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-10 pb-12 border-b border-[#E5E9EF]">
          {/* Brand Column */}
          <div className="lg:col-span-3 space-y-4">
            <Link
              to="/"
              className="inline-flex items-center gap-2.5 font-serif text-lg font-semibold tracking-[0.08em] text-[#172B4D]"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <rect x="1.5" y="1.5" width="21" height="21" stroke="#172B4D" strokeWidth="1.5" />
                <path d="M6.5 17.5L12 6.5L17.5 17.5" stroke="#172B4D" strokeWidth="1.6" />
                <path d="M8.8 14.2H15.2" stroke="#B39457" strokeWidth="1.6" />
              </svg>
              <span>{BRAND.name}</span>
            </Link>
            <p className="text-sm leading-relaxed text-[#526174]">
              Independent financial research, structured analytical frameworks, and disciplined
              market intelligence for India’s capital markets.
            </p>
            <p className="text-xs text-[#526174]">
              Status:{' '}
              <span className="font-medium text-[#182230]">
                {status.regulatoryStatus === 'AUTHORIZED_RESEARCH'
                  ? 'Authorized Research Mode'
                  : 'Development / Educational Mode'}
              </span>
            </p>
          </div>

          {/* Navigation Column */}
          <div className="lg:col-span-2 space-y-3">
            <h2 className="font-sans text-xs font-semibold tracking-[0.08em] text-[#172B4D]">
              Navigation
            </h2>
            <ul className="space-y-2.5 text-sm">
              <li>
                <Link to="/" className="hover:text-[#172B4D] transition-colors">
                  Home
                </Link>
              </li>
              <li>
                <Link to="/about" className="hover:text-[#172B4D] transition-colors">
                  About Us
                </Link>
              </li>
              <li>
                <Link to="/research-approach" className="hover:text-[#172B4D] transition-colors">
                  Research Approach
                </Link>
              </li>
              <li>
                <Link to="/insights" className="hover:text-[#172B4D] transition-colors">
                  Market Insights
                </Link>
              </li>
              <li>
                <Link to="/membership" className="hover:text-[#172B4D] transition-colors">
                  Membership
                </Link>
              </li>
              <li>
                <Link to="/portal" className="hover:text-[#172B4D] transition-colors">
                  Member Login
                </Link>
              </li>
            </ul>
          </div>

          {/* Research Categories Column */}
          <div className="lg:col-span-2 space-y-3">
            <h2 className="font-sans text-xs font-semibold tracking-[0.08em] text-[#172B4D]">
              Research Categories
            </h2>
            <ul className="space-y-2.5 text-sm">
              <li>
                <Link
                  to="/research-categories#equity_cash"
                  className="hover:text-[#172B4D] transition-colors"
                >
                  Equity Cash
                </Link>
              </li>
              <li>
                <Link
                  to="/research-categories#futures_options"
                  className="hover:text-[#172B4D] transition-colors"
                >
                  Futures & Options
                </Link>
              </li>
              <li>
                <Link
                  to="/research-categories#market_intelligence"
                  className="hover:text-[#172B4D] transition-colors"
                >
                  Technical Analysis
                </Link>
              </li>
              <li>
                <Link
                  to="/research-categories#market_intelligence"
                  className="hover:text-[#172B4D] transition-colors"
                >
                  Sector Analysis
                </Link>
              </li>
              <li>
                <Link
                  to="/research-categories#market_intelligence"
                  className="hover:text-[#172B4D] transition-colors"
                >
                  Weekly Reports
                </Link>
              </li>
            </ul>
          </div>

          {/* Legal Links Column */}
          <div className="lg:col-span-2 space-y-3">
            <h2 className="font-sans text-xs font-semibold tracking-[0.08em] text-[#172B4D]">
              Legal (Drafts)
            </h2>
            <ul className="space-y-2.5 text-sm">
              {LEGAL_DOCUMENTS.map((doc) => (
                <li key={doc.slug}>
                  <Link
                    to={`/legal/${doc.slug}`}
                    className="hover:text-[#172B4D] transition-colors"
                  >
                    {doc.shortTitle}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Contact Column (No invented physical address) */}
          <div className="lg:col-span-3 space-y-3">
            <h2 className="font-sans text-xs font-semibold tracking-[0.08em] text-[#172B4D]">
              Contact & Grievances
            </h2>
            <dl className="space-y-2.5 text-sm">
              <div>
                <dt className="text-xs text-[#526174]">Email</dt>
                <dd>
                  <a
                    href={`mailto:${BRAND.contact.email}`}
                    className="text-[#172B4D] font-medium hover:underline break-all"
                  >
                    {BRAND.contact.email}
                  </a>
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#526174]">Mobile</dt>
                <dd className="tabular-nums">
                  <a
                    href={`tel:${BRAND.contact.phone.replace(/\s+/g, '')}`}
                    className="text-[#172B4D] font-medium hover:underline"
                  >
                    {BRAND.contact.phone}
                  </a>
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#526174]">Grievance / Complaints</dt>
                <dd>
                  <Link
                    to="/legal/grievance-redressal"
                    className="text-xs text-[#172B4D] underline underline-offset-4"
                  >
                    View Draft Grievance Mechanism
                  </Link>
                </dd>
              </div>
            </dl>
            <p className="text-xs leading-relaxed text-[#526174]">
              {BRAND.contact.confirmationNote}
            </p>
          </div>
        </div>

        {/* Mandatory Risk & Pre-Activation Disclosure Block */}
        <div className="pt-8 space-y-4 text-xs leading-relaxed text-[#526174]">
          <p>
            <strong className="font-semibold text-[#182230]">Compliance & Stage Notice:</strong>{' '}
            {BRAND.regulatory.noticeBody} {BRAND.regulatory.noRegistrationClaim}
          </p>
          <p>
            Investment in securities market are subject to market risks. Read all related documents
            carefully before investing. Educational demonstrations and sample visualisations on
            this platform do not constitute investment recommendations or promises of returns.
          </p>
          <div className="pt-4 border-t border-[#E5E9EF] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <p>© {new Date().getFullYear()} {BRAND.name}. All rights reserved.</p>
            <p>All legal policies displayed are provisional drafts pending legal review.</p>
          </div>
        </div>
      </div>
    </footer>
  );
}
