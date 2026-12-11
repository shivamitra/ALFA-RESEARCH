import React, { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Mail, Phone, Clock, AlertCircle, Info } from 'lucide-react';
import { BRAND } from '../config/brand';
import type { EnquiryCategory } from '../types/domain';

interface FormState {
  fullName: string;
  email: string;
  phone: string;
  category: EnquiryCategory;
  subject: string;
  message: string;
  consentAccepted: boolean;
  companyWebsite: string;
}

const INITIAL_FORM: FormState = {
  fullName: '',
  email: '',
  phone: '',
  category: 'general_enquiry',
  subject: '',
  message: '',
  consentAccepted: false,
  companyWebsite: '',
};

const CATEGORY_OPTIONS: Array<{ value: EnquiryCategory; label: string }> = [
  { value: 'general_enquiry', label: 'General Platform Enquiry' },
  { value: 'methodology_question', label: 'Research Approach Question' },
  { value: 'educational_content', label: 'Market Insights Feedback' },
  { value: 'membership_information', label: 'Future Membership Information' },
  { value: 'compliance_or_legal', label: 'Compliance & Legal Enquiry' },
  { value: 'institutional_media', label: 'Institutional / Media Enquiry' },
];

export function ContactPage() {
  const [form, setForm] = useState<FormState>(INITIAL_FORM);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submittedReceipt, setSubmittedReceipt] = useState<{
    referenceId: string;
    receivedAt: string;
    message: string;
    deliveryMode: string;
  } | null>(null);

  const mountedAtRef = useRef<number>(Date.now());

  const validateClient = (): Record<string, string> => {
    const errors: Record<string, string> = {};
    if (form.fullName.trim().length < 2) {
      errors.fullName = 'Please enter your full name (at least 2 characters).';
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      errors.email = 'Please enter a valid email address.';
    }
    if (!/^[+]?[0-9\s\-()]{8,20}$/.test(form.phone.trim())) {
      errors.phone = 'Please enter a valid mobile number (8–20 digits).';
    }
    if (form.subject.trim().length < 4) {
      errors.subject = 'Please provide a brief subject (at least 4 characters).';
    }
    if (form.message.trim().length < 20) {
      errors.message = 'Please enter at least 20 characters describing your enquiry.';
    }
    if (!form.consentAccepted) {
      errors.consentAccepted =
        'Please acknowledge the draft Privacy Policy and educational disclaimer.';
    }
    return errors;
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setServerError(null);

    const clientErrors = validateClient();
    if (Object.keys(clientErrors).length > 0) {
      setFieldErrors(clientErrors);
      return;
    }

    setFieldErrors({});
    setSubmitting(true);

    try {
      const elapsedMs = Date.now() - mountedAtRef.current;
      const res = await fetch('/api/enquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          elapsedMs,
        }),
      });

      const data = (await res.json()) as {
        ok?: boolean;
        validated?: boolean;
        persisted?: boolean;
        trapped?: boolean;
        deliveryMode?: string;
        referenceId?: string;
        receivedAt?: string;
        error?: string;
        message?: string;
        fieldErrors?: Record<string, string>;
      };

      if (!res.ok) {
        if (data.fieldErrors) {
          setFieldErrors(data.fieldErrors);
        }
        setServerError(
          data.message || 'Unable to submit enquiry. Please check your entries or try again.'
        );
        return;
      }

      const refId = data.referenceId || `ENQ-${Date.now().toString(36).toUpperCase()}`;

      setSubmittedReceipt({
        referenceId: refId,
        receivedAt: data.receivedAt || new Date().toISOString(),
        deliveryMode: data.trapped
          ? 'spam_filtered'
          : data.deliveryMode || 'server_admin_firestore',
        message:
          data.message ||
          'Your enquiry passed server validation and was recorded securely via our backend service.',
      });
      setForm(INITIAL_FORM);
      mountedAtRef.current = Date.now();
    } catch {
      setServerError('A network error occurred while submitting your enquiry. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-[#FFFFFF]">
      {/* Page Header */}
      <section className="bg-[#FAFAF7] border-b border-[#E5E9EF]">
        <div className="max-w-[1240px] mx-auto px-6 py-16 lg:py-20">
          <div className="max-w-3xl space-y-4">
            <p className="text-xs font-medium text-[#8E733E]">{BRAND.contact.deskLabel}</p>
            <h1 className="font-serif text-4xl sm:text-5xl font-semibold leading-tight text-[#172B4D]">
              General enquiries and institutional correspondence.
            </h1>
            <p className="text-base sm:text-lg leading-relaxed text-[#526174]">
              Reach out with general platform questions, research approach feedback, or compliance
              enquiries. Please refrain from requesting stock-specific investment advice.
            </p>
          </div>
        </div>
      </section>

      {/* Contact Details + Validated Form */}
      <section className="max-w-[1240px] mx-auto px-6 py-16 lg:py-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
          {/* Left Column: Official General Enquiry Contact Info (No invented address) */}
          <div className="lg:col-span-5 space-y-6">
            <div className="bg-[#FAFAF7] border border-[#E5E9EF] p-7 space-y-6">
              <div className="space-y-1.5">
                <h2 className="font-serif text-2xl font-semibold text-[#172B4D]">
                  Direct Enquiry Channels
                </h2>
                <p className="text-xs leading-relaxed text-[#526174]">
                  {BRAND.contact.confirmationNote}
                </p>
              </div>

              <div className="space-y-5 pt-2 border-t border-[#E5E9EF]">
                <div className="flex items-start gap-3.5">
                  <Mail className="w-4 h-4 text-[#8E733E] mt-1 shrink-0" aria-hidden="true" />
                  <div>
                    <p className="text-xs text-[#526174]">Email</p>
                    <a
                      href={`mailto:${BRAND.contact.email}`}
                      className="text-sm font-semibold text-[#172B4D] hover:underline break-all"
                    >
                      {BRAND.contact.email}
                    </a>
                  </div>
                </div>

                <div className="flex items-start gap-3.5">
                  <Phone className="w-4 h-4 text-[#8E733E] mt-1 shrink-0" aria-hidden="true" />
                  <div>
                    <p className="text-xs text-[#526174]">Mobile</p>
                    <a
                      href={`tel:${BRAND.contact.phone.replace(/\s+/g, '')}`}
                      className="text-sm font-semibold text-[#172B4D] hover:underline tabular-nums"
                    >
                      {BRAND.contact.phone}
                    </a>
                  </div>
                </div>

                <div className="flex items-start gap-3.5">
                  <Clock className="w-4 h-4 text-[#8E733E] mt-1 shrink-0" aria-hidden="true" />
                  <div>
                    <p className="text-xs text-[#526174]">Correspondence Hours</p>
                    <p className="text-sm text-[#172B4D]">{BRAND.contact.hours}</p>
                  </div>
                </div>
              </div>
            </div>

            <div className="border border-[#E5E9EF] p-6 space-y-2.5 text-xs leading-relaxed text-[#526174]">
              <div className="flex items-center gap-2 font-semibold text-[#172B4D]">
                <Info className="w-4 h-4 text-[#8E733E]" aria-hidden="true" />
                <span>Persistent Enquiry Storage Notice</span>
              </div>
                <p>
                  Submissions are validated, rate-limited, and persisted strictly through the
                  server backend using Firebase Admin SDK. Direct browser writes to the enquiries
                  collection are blocked by security rules to prevent spam abuse. For direct
                  correspondence, email {BRAND.contact.email}.
                </p>
              </div>
            </div>

          {/* Right Column: Validated Form */}
          <div className="lg:col-span-7">
            {submittedReceipt ? (
              <div className="border border-[#E5E9EF] bg-[#FAFAF7] p-8 sm:p-10 space-y-5">
                <div className="flex items-center gap-3 text-[#172B4D]">
                  <CheckCircle2 className="w-6 h-6 text-[#16845B] shrink-0" aria-hidden="true" />
                  <div>
                    <p className="text-xs font-mono text-[#16845B]">
                      {submittedReceipt.deliveryMode === 'server_admin_firestore'
                        ? 'Persisted via Server Backend · Status: NEW'
                        : 'Submission Processed'}
                    </p>
                    <h2 className="font-serif text-2xl font-semibold">
                      Enquiry Recorded Successfully
                    </h2>
                  </div>
                </div>
                <p className="text-sm leading-relaxed text-[#526174]">
                  {submittedReceipt.message}
                </p>
                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-4 border-y border-[#E5E9EF] text-xs">
                  <div>
                    <dt className="text-[#526174]">Enquiry Reference ID</dt>
                    <dd className="mt-1 font-mono text-sm font-semibold text-[#172B4D] tabular-nums">
                      {submittedReceipt.referenceId}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#526174]">Recorded Timestamp (UTC)</dt>
                    <dd className="mt-1 font-mono text-sm text-[#172B4D] tabular-nums">
                      {new Date(submittedReceipt.receivedAt)
                        .toISOString()
                        .replace('T', ' ')
                        .slice(0, 19)}
                    </dd>
                  </div>
                </dl>
                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => setSubmittedReceipt(null)}
                    className="inline-flex items-center px-5 py-2.5 text-xs font-semibold text-white bg-[#172B4D] hover:bg-[#0F1E38] rounded-sm transition-colors"
                  >
                    Reset Form
                  </button>
                  <a
                    href={`mailto:${BRAND.contact.email}`}
                    className="inline-flex items-center px-5 py-2.5 text-xs font-semibold text-[#172B4D] bg-[#FFFFFF] border border-[#E5E9EF] hover:border-[#172B4D] rounded-sm transition-colors"
                  >
                    Send Direct Email
                  </a>
                </div>
              </div>
            ) : (
              <form
                onSubmit={handleSubmit}
                noValidate
                className="border border-[#E5E9EF] bg-[#FFFFFF] p-7 sm:p-9 space-y-6"
              >
                <div className="space-y-1">
                  <h2 className="font-serif text-2xl font-semibold text-[#172B4D]">
                    General Enquiry Form
                  </h2>
                  <p className="text-xs text-[#526174]">
                    Server-validated and persisted securely to Cloud Firestore.
                  </p>
                </div>

                {serverError && (
                  <div
                    role="alert"
                    className="p-4 bg-[#FAFAF7] border border-[#C64747]/40 text-sm text-[#C64747] flex items-start gap-3"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{serverError}</span>
                  </div>
                )}

                <div className="hidden" aria-hidden="true">
                  <label htmlFor="companyWebsite">Company Website</label>
                  <input
                    id="companyWebsite"
                    name="companyWebsite"
                    type="text"
                    tabIndex={-1}
                    autoComplete="off"
                    value={form.companyWebsite}
                    onChange={(e) => setForm({ ...form, companyWebsite: e.target.value })}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div>
                    <label
                      htmlFor="fullName"
                      className="block text-xs font-semibold text-[#172B4D] mb-1.5"
                    >
                      Full Name <span className="text-[#8E733E]">*</span>
                    </label>
                    <input
                      id="fullName"
                      name="fullName"
                      type="text"
                      required
                      maxLength={120}
                      value={form.fullName}
                      onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                      className="w-full px-3.5 py-2.5 text-sm bg-[#FAFAF7] border border-[#E5E9EF] rounded-sm text-[#182230] focus:bg-[#FFFFFF] focus:border-[#172B4D]"
                      placeholder="Your full name"
                    />
                    {fieldErrors.fullName && (
                      <p className="mt-1.5 text-xs text-[#C64747]">{fieldErrors.fullName}</p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="email"
                      className="block text-xs font-semibold text-[#172B4D] mb-1.5"
                    >
                      Email <span className="text-[#8E733E]">*</span>
                    </label>
                    <input
                      id="email"
                      name="email"
                      type="email"
                      required
                      maxLength={160}
                      value={form.email}
                      onChange={(e) => setForm({ ...form, email: e.target.value })}
                      className="w-full px-3.5 py-2.5 text-sm bg-[#FAFAF7] border border-[#E5E9EF] rounded-sm text-[#182230] focus:bg-[#FFFFFF] focus:border-[#172B4D]"
                      placeholder="name@example.com"
                    />
                    {fieldErrors.email && (
                      <p className="mt-1.5 text-xs text-[#C64747]">{fieldErrors.email}</p>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div>
                    <label
                      htmlFor="phone"
                      className="block text-xs font-semibold text-[#172B4D] mb-1.5"
                    >
                      Mobile Number <span className="text-[#8E733E]">*</span>
                    </label>
                    <input
                      id="phone"
                      name="phone"
                      type="tel"
                      required
                      maxLength={20}
                      value={form.phone}
                      onChange={(e) => setForm({ ...form, phone: e.target.value })}
                      className="w-full px-3.5 py-2.5 text-sm bg-[#FAFAF7] border border-[#E5E9EF] rounded-sm text-[#182230] tabular-nums focus:bg-[#FFFFFF] focus:border-[#172B4D]"
                      placeholder="+91 98XXXXXXXX"
                    />
                    {fieldErrors.phone && (
                      <p className="mt-1.5 text-xs text-[#C64747]">{fieldErrors.phone}</p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="category"
                      className="block text-xs font-semibold text-[#172B4D] mb-1.5"
                    >
                      Enquiry Category
                    </label>
                    <select
                      id="category"
                      name="category"
                      value={form.category}
                      onChange={(e) =>
                        setForm({ ...form, category: e.target.value as EnquiryCategory })
                      }
                      className="w-full px-3.5 py-2.5 text-sm bg-[#FAFAF7] border border-[#E5E9EF] rounded-sm text-[#182230] focus:bg-[#FFFFFF] focus:border-[#172B4D]"
                    >
                      {CATEGORY_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="subject"
                    className="block text-xs font-semibold text-[#172B4D] mb-1.5"
                  >
                    Subject <span className="text-[#8E733E]">*</span>
                  </label>
                  <input
                    id="subject"
                    name="subject"
                    type="text"
                    required
                    maxLength={150}
                    value={form.subject}
                    onChange={(e) => setForm({ ...form, subject: e.target.value })}
                    className="w-full px-3.5 py-2.5 text-sm bg-[#FAFAF7] border border-[#E5E9EF] rounded-sm text-[#182230] focus:bg-[#FFFFFF] focus:border-[#172B4D]"
                    placeholder="Concise summary of your enquiry"
                  />
                  {fieldErrors.subject && (
                    <p className="mt-1.5 text-xs text-[#C64747]">{fieldErrors.subject}</p>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="message" className="text-xs font-semibold text-[#172B4D]">
                      Message <span className="text-[#8E733E]">*</span>
                    </label>
                    <span className="text-xs font-mono text-[#526174] tabular-nums">
                      {form.message.length} / 2500
                    </span>
                  </div>
                  <textarea
                    id="message"
                    name="message"
                    rows={5}
                    required
                    maxLength={2500}
                    value={form.message}
                    onChange={(e) => setForm({ ...form, message: e.target.value })}
                    className="w-full px-3.5 py-2.5 text-sm bg-[#FAFAF7] border border-[#E5E9EF] rounded-sm text-[#182230] focus:bg-[#FFFFFF] focus:border-[#172B4D]"
                    placeholder="Please describe your enquiry in detail..."
                  />
                  {fieldErrors.message && (
                    <p className="mt-1.5 text-xs text-[#C64747]">{fieldErrors.message}</p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label className="flex items-start gap-3 text-xs leading-relaxed text-[#526174] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.consentAccepted}
                      onChange={(e) => setForm({ ...form, consentAccepted: e.target.checked })}
                      className="mt-0.5 h-4 w-4 rounded-sm border-[#E5E9EF] accent-[#172B4D]"
                    />
                    <span>
                      I acknowledge that ALFA RESEARCH currently operates in Development /
                      Educational Mode, and I have reviewed the draft{' '}
                      <Link to="/legal/privacy-policy" className="text-[#172B4D] underline">
                        Privacy Policy
                      </Link>{' '}
                      and{' '}
                      <Link to="/legal/disclaimer" className="text-[#172B4D] underline">
                        Disclaimer
                      </Link>
                      .
                    </span>
                  </label>
                  {fieldErrors.consentAccepted && (
                    <p className="text-xs text-[#C64747]">{fieldErrors.consentAccepted}</p>
                  )}
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center justify-center px-6 py-3 text-sm font-semibold text-white bg-[#172B4D] hover:bg-[#0F1E38] disabled:opacity-60 transition-colors rounded-sm whitespace-nowrap shrink-0"
                  >
                    {submitting ? 'Validating & Submitting...' : 'Submit Enquiry'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
