import { Link, NavLink, useParams } from 'react-router-dom';
import { Printer } from 'lucide-react';
import { LEGAL_DOCUMENTS, getLegalDocumentBySlug } from '../data/legalDocuments';

export function LegalDocumentPage() {
  const { docType } = useParams<{ docType: string }>();
  const document = getLegalDocumentBySlug(docType) ?? LEGAL_DOCUMENTS[0];

  return (
    <div className="bg-[#FFFFFF]">
      {/* Header */}
      <section className="bg-[#FAFAF7] border-b border-[#E5E9EF]">
        <div className="max-w-[1200px] mx-auto px-6 py-14 lg:py-16">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
            <div className="max-w-3xl space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#8E733E] font-medium">
                <span>Legal & Compliance Registry</span>
                <span aria-hidden="true">·</span>
                <span>Document Status: {document.status} (Pending Legal Approval)</span>
              </div>
              <h1 className="font-serif text-3xl sm:text-5xl font-semibold text-[#172B4D]">
                {document.title}
              </h1>
              <p className="text-sm sm:text-base leading-relaxed text-[#526174]">
                {document.summary}
              </p>
            </div>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#172B4D] bg-[#FFFFFF] border border-[#E5E9EF] hover:border-[#172B4D] rounded-sm self-start md:self-auto whitespace-nowrap shrink-0"
            >
              <Printer className="w-3.5 h-3.5" aria-hidden="true" />
              Print Document
            </button>
          </div>
        </div>
      </section>

      {/* Two-Column Legal Reader */}
      <section className="max-w-[1200px] mx-auto px-6 py-14 lg:py-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
          {/* Sidebar Navigation across all 7 Legal Documents */}
          <aside className="lg:col-span-3 space-y-4">
            <p className="text-xs font-semibold tracking-[0.06em] text-[#172B4D]">
              Compliance Documents (7)
            </p>
            <nav aria-label="Legal documents navigation" className="border-t border-[#E5E9EF]">
              {LEGAL_DOCUMENTS.map((doc) => (
                <NavLink
                  key={doc.slug}
                  to={`/legal/${doc.slug}`}
                  className={({ isActive }) =>
                    `block py-3 text-sm border-b border-[#E5E9EF] transition-colors ${
                      isActive
                        ? 'text-[#172B4D] font-semibold'
                        : 'text-[#526174] hover:text-[#172B4D]'
                    }`
                  }
                >
                  {doc.shortTitle}
                </NavLink>
              ))}
            </nav>
            <p className="text-xs leading-relaxed text-[#526174]">
              All documents in this registry are provisional drafts prepared for legal counsel
              review prior to commercial or regulated launch.
            </p>
          </aside>

          {/* Main Document Body */}
          <div className="lg:col-span-9 space-y-10 max-w-3xl">
            <div className="p-5 bg-[#FAFAF7] border border-[#E5E9EF] text-xs leading-relaxed text-[#526174] space-y-1">
              <p className="font-semibold text-[#172B4D]">{document.lastRevised}</p>
              <p>
                No unverified corporate registration, SEBI registration number, or analyst
                qualification is fabricated in this draft. Bracketed placeholders denote fields
                locked until formal verification under the Regulatory Activation Gate.
              </p>
            </div>

            <div className="space-y-10 divide-y divide-[#E5E9EF]">
              {document.sections.map((section) => (
                <section key={section.number} className="pt-8 first:pt-0 space-y-3">
                  <div className="flex items-baseline gap-3">
                    <span className="font-mono text-xs font-semibold text-[#B39457] tabular-nums">
                      {section.number}.
                    </span>
                    <h2 className="font-serif text-xl sm:text-2xl font-semibold text-[#172B4D]">
                      {section.heading}
                    </h2>
                  </div>
                  <div className="space-y-3 pl-0 sm:pl-7">
                    {section.body.map((paragraph) => (
                      <p
                        key={paragraph}
                        className="text-sm sm:text-base leading-[1.8] text-[#526174]"
                      >
                        {paragraph}
                      </p>
                    ))}
                  </div>
                </section>
              ))}
            </div>

            <div className="pt-8 border-t border-[#E5E9EF] flex flex-wrap items-center justify-between gap-4 text-xs text-[#526174]">
              <span>ALFA RESEARCH — Provisional Draft Compliance Registry</span>
              <Link
                to="/contact"
                className="font-semibold text-[#172B4D] underline underline-offset-4"
              >
                Submit Compliance Enquiry
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
