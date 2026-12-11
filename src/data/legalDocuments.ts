import type { LegalDocument } from '../types/domain';
import { BRAND } from '../config/brand';

export const LEGAL_DOCUMENTS: LegalDocument[] = [
  {
    slug: 'privacy-policy',
    title: 'Privacy Policy',
    shortTitle: 'Privacy Policy',
    status: 'DRAFT',
    lastRevised: 'Draft v0.1 — Pending Legal Counsel Review',
    summary:
      'Draft framework governing collection, purpose limitation, security safeguards, and retention of personal data on the ALFA RESEARCH platform.',
    sections: [
      {
        number: '01',
        heading: 'Draft Status & Scope',
        body: [
          'THIS DOCUMENT IS A PRELIMINARY DRAFT PREPARED FOR DEVELOPMENT AND PLANNING PURPOSES ONLY. It has not yet received final legal approval and is subject to revision prior to commercial or regulated operations.',
          'This draft describes how ALFA RESEARCH intends to handle personal information submitted through general enquiry forms, future member registrations, and communications in alignment with applicable Indian data protection law, including the Digital Personal Data Protection Act, 2023 (as notified and amended).',
        ],
      },
      {
        number: '02',
        heading: 'Information Collected',
        body: [
          'During Development / Educational Mode, personal information is limited to details you voluntarily submit via the General Enquiry form (such as name, email address, optional phone number, and message content) and standard technical security logs required for spam prevention and rate limiting.',
          'ALFA RESEARCH never collects or stores payment card numbers, CVV codes, or banking passwords. Any future payment processing (once authorised) will be delegated exclusively to a compliant third-party payment gateway.',
        ],
      },
      {
        number: '03',
        heading: 'Use, Retention, and Security',
        body: [
          'Submitted enquiry information is used solely to review and respond to your enquiry, maintain compliance audit records, and protect the platform from automated abuse.',
          'Access to stored records is restricted through role-based backend controls. Users may request correction or deletion of their submitted enquiry data by contacting the general enquiry desk pending publication of formal Data Protection Officer details.',
        ],
      },
      {
        number: '04',
        heading: 'Contact for Privacy Enquiries',
        body: [
          `General Enquiry Email (Subject to Owner Confirmation): ${BRAND.contact.email}`,
          `General Enquiry Phone (Subject to Owner Confirmation): ${BRAND.contact.phone}`,
          'Registered Entity Address & Data Protection Contact: [PENDING VERIFICATION & LEGAL APPROVAL]',
        ],
      },
    ],
  },
  {
    slug: 'terms-and-conditions',
    title: 'Terms and Conditions',
    shortTitle: 'Terms & Conditions',
    status: 'DRAFT',
    lastRevised: 'Draft v0.1 — Pending Legal Counsel Review',
    summary:
      'Draft terms governing website access, intellectual property, educational content limitations, and prohibited conduct.',
    sections: [
      {
        number: '01',
        heading: 'Draft Status & Acceptance',
        body: [
          'THIS DOCUMENT IS A DRAFT PENDING LEGAL REVIEW AND OWNER SIGN-OFF. By accessing this website during its Development / Educational Mode, you acknowledge that all materials are provided strictly for general educational and informational purposes.',
        ],
      },
      {
        number: '02',
        heading: 'Scope of Current Services',
        body: [
          'While operating in Development / Educational Mode, ALFA RESEARCH does not offer personalised investment advice, portfolio management, execution services, or paid stock-specific research recommendations.',
          'No paid subscriptions, client onboarding, or regulated research distribution may occur unless and until Authorized Research Mode is formally activated following verification of all statutory requirements.',
        ],
      },
      {
        number: '03',
        heading: 'Intellectual Property & Acceptable Use',
        body: [
          'All editorial text, analytical frameworks, layouts, and visual assets published on this platform remain the provisional intellectual property of ALFA RESEARCH and may not be scraped, redistributed commercially, or misrepresented without prior written permission.',
          'Automated submission of enquiry forms, attempts to bypass compliance gates, or unauthorised access testing are strictly prohibited.',
        ],
      },
      {
        number: '04',
        heading: 'Governing Law & Jurisdiction',
        body: [
          'These draft terms are intended to be governed by the laws of India. Specific court jurisdiction and registered entity particulars remain [PENDING VERIFICATION & LEGAL APPROVAL].',
        ],
      },
    ],
  },
  {
    slug: 'risk-disclosure',
    title: 'Risk Disclosure',
    shortTitle: 'Risk Disclosure',
    status: 'DRAFT',
    lastRevised: 'Draft v0.1 — Pending Legal Counsel Review',
    summary:
      'Mandatory plain-language disclosure regarding capital market risks, volatility, and absence of return guarantees.',
    sections: [
      {
        number: '01',
        heading: 'Standard Market Risk Warning',
        body: [
          'Investment in securities market are subject to market risks. Read all the related documents carefully before investing.',
          'Equities, debt instruments, and market-linked securities carry the risk of partial or complete loss of capital. Market prices fluctuate due to macroeconomic policy, interest rates, corporate earnings, governance events, liquidity shifts, and geopolitical developments.',
        ],
      },
      {
        number: '02',
        heading: 'No Guarantee of Returns or Accuracy',
        body: [
          'ALFA RESEARCH never promises guaranteed returns, fixed profits, risk-free strategies, or predetermined accuracy percentages. Analytical frameworks and educational illustrations cannot eliminate uncertainty in capital markets.',
          'Past performance—whether illustrative, backtested, or actual—does not guarantee or reliably predict future results.',
        ],
      },
      {
        number: '03',
        heading: 'Illustrative Demonstration Data',
        body: [
          'All charts, sample metrics, and structural previews displayed during Development / Educational Mode use clearly labelled synthetic or illustrative data solely to demonstrate platform design and analytical concepts. They must never be interpreted as live market signals or investment recommendations.',
        ],
      },
    ],
  },
  {
    slug: 'refund-and-cancellation',
    title: 'Refund and Cancellation Policy',
    shortTitle: 'Refund Policy',
    status: 'DRAFT',
    lastRevised: 'Draft v0.1 — Pending Legal Counsel Review',
    summary:
      'Draft policy outline governing subscription cancellations and fee refunds once paid services are legally authorised.',
    sections: [
      {
        number: '01',
        heading: 'Current Payment Status — Disabled',
        body: [
          'THIS DOCUMENT IS A DRAFT. Payment collection and paid memberships are currently DISABLED across the entire ALFA RESEARCH platform while in Development / Educational Mode. No fees are being solicited or collected.',
        ],
      },
      {
        number: '02',
        heading: 'Planned Policy Framework (Post-Approval)',
        body: [
          'Prior to activating any paid subscription plan, ALFA RESEARCH will publish a legally reviewed Refund and Cancellation Policy aligned with applicable Indian regulatory norms, including transparent billing cycles, pro-rata refund rules where mandated by regulation, and documented invoice procedures.',
          'Exact refund eligibility timelines, processing timelines, and tax/GST invoice terms remain [PENDING VERIFICATION & LEGAL APPROVAL].',
        ],
      },
    ],
  },
  {
    slug: 'disclaimer',
    title: 'General Disclaimer',
    shortTitle: 'Disclaimer',
    status: 'DRAFT',
    lastRevised: 'Draft v0.1 — Pending Legal Counsel Review',
    summary:
      'Clear boundary between general educational commentary and regulated investment research or advisory services.',
    sections: [
      {
        number: '01',
        heading: 'Educational Purpose Only',
        body: [
          'All articles, methodology descriptions, charts, and terminology published on ALFA RESEARCH in its current mode are intended solely for general educational and informational reading. Nothing on this website should be construed as an offer, solicitation, or recommendation to buy, sell, or hold any security or financial instrument.',
        ],
      },
      {
        number: '02',
        heading: 'Independent Judgement Required',
        body: [
          'Readers should consult appropriately qualified and registered financial, legal, and tax professionals before making any investment decision. ALFA RESEARCH makes no representation regarding the suitability of any analytical framework for any individual financial situation.',
        ],
      },
      {
        number: '03',
        heading: 'No Regulatory Affiliation Claimed',
        body: [
          'Nothing on this website implies registration with, endorsement by, or approval from the Securities and Exchange Board of India (SEBI), stock exchanges, or any other regulatory authority during the current planning stage.',
        ],
      },
    ],
  },
  {
    slug: 'grievance-redressal',
    title: 'Grievance Redressal Mechanism',
    shortTitle: 'Grievance Redressal',
    status: 'DRAFT',
    lastRevised: 'Draft v0.1 — Pending Legal Counsel Review',
    summary:
      'Draft escalation procedure and placeholders for mandatory Compliance Officer and Grievance Officer disclosures.',
    sections: [
      {
        number: '01',
        heading: 'Draft Status & Pre-Activation Escalation',
        body: [
          'THIS DOCUMENT IS A DRAFT PENDING LEGAL AND REGULATORY VERIFICATION. Dedicated statutory Compliance Officer, Grievance Officer, and external regulatory escalation portal links (such as SCORES / SMART ODR where applicable) will be populated and verified before Authorized Research Mode can be enabled.',
        ],
      },
      {
        number: '02',
        heading: 'Configured Placeholders (Unpublished Until Verified)',
        body: [
          'Compliance Officer Name & Contact: [PENDING VERIFICATION]',
          'Principal / Grievance Officer Details: [PENDING VERIFICATION]',
          'Registered Office Address: [PENDING VERIFICATION]',
          'Statutory Escalation Matrix & Resolution Timelines: [PENDING VERIFICATION]',
        ],
      },
      {
        number: '03',
        heading: 'Interim General Enquiry Desk',
        body: [
          `For general website feedback or corrections during Educational Mode (subject to owner confirmation): ${BRAND.contact.email} | ${BRAND.contact.phone}.`,
        ],
      },
    ],
  },
  {
    slug: 'regulatory-disclosures',
    title: 'Regulatory Disclosures',
    shortTitle: 'Regulatory Disclosures',
    status: 'DRAFT',
    lastRevised: 'Draft v0.1 — Pre-Activation Placeholder',
    summary:
      'Mandatory regulatory disclosure registry kept unpublished until formally verified under the Regulatory Activation Gate.',
    sections: [
      {
        number: '01',
        heading: 'Current Regulatory Status',
        body: [
          'ALFA RESEARCH is a provisional brand name currently in its regulatory planning and software development phase. The platform operates strictly in Development / Educational Mode.',
          'No SEBI registration number, corporate identification number (CIN), analyst qualification, or regulatory affiliation is claimed or displayed on this website.',
        ],
      },
      {
        number: '02',
        heading: 'Mandatory Pre-Activation Disclosure Registry',
        body: [
          'Before Authorized Research Mode can be activated in the backend compliance console, an authorised administrator must verify and publish the following mandatory fields:',
          '1. Legal Entity Name, Type of Registration & Registration Number: [UNPUBLISHED — PENDING VERIFICATION]',
          '2. Validity Period & Exchange / Supervisory Body Details: [UNPUBLISHED — PENDING VERIFICATION]',
          '3. Principal Officer / Research Analyst Qualifications & Certifications: [UNPUBLISHED — PENDING VERIFICATION]',
          '4. Compliance Officer & Grievance Officer Particulars: [UNPUBLISHED — PENDING VERIFICATION]',
          '5. Standardised Investor Charter, Conflict-of-Interest Disclosures & Complaint Table: [UNPUBLISHED — PENDING VERIFICATION]',
        ],
      },
    ],
  },
];

export function getLegalDocumentBySlug(slug: string | undefined): LegalDocument | undefined {
  return LEGAL_DOCUMENTS.find((doc) => doc.slug === slug);
}
