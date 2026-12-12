import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  Database,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  RefreshCw,
  ShieldCheck,
  User as UserIcon,
} from 'lucide-react';
import { useCompliance } from '../context/ComplianceContext';
import { useAuth } from '../context/AuthContext';
import { RegulatoryNotice } from '../components/ui/RegulatoryNotice';
import {
  changeMemberPassword,
  loginWithEmail,
  loginWithGoogle,
  logoutMember,
  mapFirebaseAuthError,
  registerWithEmail,
  resendVerificationEmail,
  sendResetPasswordEmail,
  validateRegistrationInput,
} from '../services/authService';
import {
  getOwnLatestSubscription,
  isVerifiedActiveProfile,
  updateOwnProfile,
} from '../services/userService';
import { testFirestoreConnection, type ConnectionTestResult } from '../lib/firebase';
import type { SubscriptionRecord } from '../types/domain';

type AuthTab = 'signin' | 'register' | 'reset';

const RBAC_ROLES = [
  {
    role: 'Super Admin',
    scope:
      'Full system governance, Compliance Activation Gate sign-off, role assignment, audit logs.',
  },
  {
    role: 'Admin',
    scope:
      'Member lifecycle, subscription plans, payments review, reports, research approval (cannot assign Super Admin).',
  },
  {
    role: 'Research Editor',
    scope:
      'Author internal research drafts, submit for review, manage educational Market Insights.',
  },
  {
    role: 'Support Staff',
    scope:
      'Review general enquiries, track grievance complaints, assist verified member accounts.',
  },
  {
    role: 'Member',
    scope:
      'Personal profile management, educational archive, notifications, and future member workspace.',
  },
];

const ARCHITECTURE_PHASES = [
  { phase: 'Phase 1', title: 'Brand, Design System & Public Website', state: 'Completed' },
  {
    phase: 'Phase 2',
    title: 'Firebase Auth, Firestore Schema, Security Rules & RBAC Verification',
    state: 'Active',
  },
  {
    phase: 'Phase 3',
    title: 'Member Dashboard, Watchlist & Educational Research Interface',
    state: 'Active',
  },
  {
    phase: 'Phase 4',
    title: 'Admin Dashboard, Research Workflow & Immutable Revisions',
    state: 'Planned',
  },
  {
    phase: 'Phase 5',
    title: 'Subscriptions, Payment Sandbox & Notifications',
    state: 'Planned',
  },
  {
    phase: 'Phase 6',
    title: 'Outcome Analytics, CSV Reports, Compliance Gate & Audit Logs',
    state: 'Planned',
  },
];

export function PortalAccessPage() {
  const { status, loading: complianceLoading, refresh: refreshCompliance } = useCompliance();
  const {
    user,
    profile,
    effectiveRole,
    authReady,
    profileLoading,
    profileError,
    profileErrorKind,
    refreshError,
    refreshProfile,
    getIdToken,
  } = useAuth();
  const isAccountActive = isVerifiedActiveProfile(profile);

  // Auth tabs state
  const [activeTab, setActiveTab] = useState<AuthTab>('signin');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  // Sign-in form
  const [signInEmail, setSignInEmail] = useState('');
  const [signInPassword, setSignInPassword] = useState('');

  // Registration form (strictly MEMBER — never allows role selection)
  const [regFullName, setRegFullName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [regTermsAccepted, setRegTermsAccepted] = useState(false);
  const [regFieldErrors, setRegFieldErrors] = useState<Record<string, string>>({});

  // Reset password form
  const [resetEmail, setResetEmail] = useState('');

  // Member profile editing state
  const [editDisplayName, setEditDisplayName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileSaveMsg, setProfileSaveMsg] = useState<string | null>(null);
  const [profileSaveErr, setProfileSaveErr] = useState<string | null>(null);

  // Change password state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordMsg, setPasswordMsg] = useState<string | null>(null);
  const [passwordErr, setPasswordErr] = useState<string | null>(null);

  // Live subscription & verification probes
  const [latestSubscription, setLatestSubscription] = useState<SubscriptionRecord | null>(null);
  const [firestoreCheck, setFirestoreCheck] = useState<ConnectionTestResult | null>(null);
  const [gateProbeResult, setGateProbeResult] = useState<string | null>(null);
  const [tokenProbeResult, setTokenProbeResult] = useState<string | null>(null);
  const [probingGate, setProbingGate] = useState(false);
  const [probingToken, setProbingToken] = useState(false);

  useEffect(() => {
    void testFirestoreConnection().then(setFirestoreCheck);
  }, []);

  useEffect(() => {
    if (profile) {
      setEditDisplayName(profile.displayName || user?.displayName || '');
      setEditPhone(profile.phone || '');
    } else if (user) {
      setEditDisplayName(user.displayName || '');
      setEditPhone('');
    }
  }, [profile, user]);

  useEffect(() => {
    if (!user) {
      setLatestSubscription(null);
      return;
    }
    let active = true;
    void getOwnLatestSubscription(user.uid)
      .then((sub) => {
        if (active) setLatestSubscription(sub);
      })
      .catch(() => {
        if (active) setLatestSubscription(null);
      });
    return () => {
      active = false;
    };
  }, [user]);

  const hasPasswordProvider = Boolean(
    user?.providerData?.some((p) => p.providerId === 'password')
  );

  const handleEmailSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthNotice(null);
    if (!signInEmail.trim() || !signInPassword) {
      setAuthError('Please enter both your email address and password.');
      return;
    }
    setAuthBusy(true);
    try {
      await loginWithEmail(signInEmail, signInPassword);
      setSignInPassword('');
    } catch (err) {
      setAuthError(mapFirebaseAuthError(err));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setAuthNotice(null);
    setAuthBusy(true);
    try {
      await loginWithGoogle();
    } catch (err) {
      setAuthError(mapFirebaseAuthError(err));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthNotice(null);

    const input = {
      fullName: regFullName,
      email: regEmail,
      phone: regPhone,
      password: regPassword,
      confirmPassword: regConfirmPassword,
      termsAccepted: regTermsAccepted,
    };

    const errors = validateRegistrationInput(input);
    setRegFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setAuthBusy(true);
    try {
      await registerWithEmail(input);
      setRegPassword('');
      setRegConfirmPassword('');
      setAuthNotice(
        'Account created with standard Member access. A verification email has been sent to your address.'
      );
    } catch (err) {
      setAuthError(mapFirebaseAuthError(err));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthNotice(null);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(resetEmail.trim())) {
      setAuthError('Please enter a valid registered email address.');
      return;
    }
    setAuthBusy(true);
    try {
      await sendResetPasswordEmail(resetEmail);
      setAuthNotice(
        'If an account exists for that email address, a password reset link has been dispatched.'
      );
      setResetEmail('');
    } catch (err) {
      setAuthError(mapFirebaseAuthError(err));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setProfileSaveMsg(null);
    setProfileSaveErr(null);
    setProfileSaving(true);
    try {
      await updateOwnProfile(user.uid, {
        displayName: editDisplayName,
        phone: editPhone,
      });
      await refreshProfile();
      setProfileSaveMsg('Personal profile details saved to Cloud Firestore.');
    } catch (err) {
      setProfileSaveErr(
        err instanceof Error ? err.message : 'Unable to save profile updates.'
      );
    } finally {
      setProfileSaving(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordMsg(null);
    setPasswordErr(null);
    setPasswordSaving(true);
    try {
      await changeMemberPassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setPasswordMsg('Your password has been updated securely.');
    } catch (err) {
      setPasswordErr(mapFirebaseAuthError(err));
    } finally {
      setPasswordSaving(false);
    }
  };

  const handleResendVerification = async () => {
    setProfileSaveErr(null);
    setProfileSaveMsg(null);
    try {
      await resendVerificationEmail();
      setProfileSaveMsg('Verification email sent. Check your inbox and click Refresh Status.');
    } catch (err) {
      setProfileSaveErr(mapFirebaseAuthError(err));
    }
  };

  const handleLogout = async () => {
    setTokenProbeResult(null);
    await logoutMember();
  };

  const testServerComplianceGate = async () => {
    setProbingGate(true);
    try {
      const res = await fetch('/api/regulated/research-calls');
      const data = (await res.json()) as { error?: string; message?: string };
      setGateProbeResult(`HTTP ${res.status} (${data.error ?? 'LOCKED'}): ${data.message ?? ''}`);
    } catch {
      setGateProbeResult('Unable to reach server compliance endpoint.');
    } finally {
      setProbingGate(false);
    }
  };

  const testServerTokenVerification = async () => {
    setProbingToken(true);
    try {
      const token = await getIdToken(true);
      const res = await fetch('/api/auth/me', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const data = (await res.json()) as {
        uid?: string;
        role?: string;
        emailVerified?: boolean;
        permissions?: string[];
        error?: string;
        message?: string;
      };
      if (res.ok) {
        setTokenProbeResult(
          `HTTP 200 VERIFIED · uid=${data.uid} · serverRole=${data.role} · emailVerified=${String(
            data.emailVerified
          )} · permissions=${data.permissions?.length ?? 0}`
        );
      } else {
        setTokenProbeResult(
          `HTTP ${res.status} (${data.error ?? 'ERROR'}): ${data.message ?? 'Rejected'}`
        );
      }
    } catch {
      setTokenProbeResult('Unable to reach server token verification endpoint.');
    } finally {
      setProbingToken(false);
    }
  };

  return (
    <div className="bg-[#FFFFFF]">
      {/* Page Header */}
      <section className="bg-[#FAFAF7] border-b border-[#E5E9EF]">
        <div className="max-w-[1200px] mx-auto px-6 py-16 lg:py-20">
          <div className="max-w-3xl space-y-4">
            <p className="text-xs font-medium text-[#8E733E]">Member & Security Portal</p>
            <h1 className="font-serif text-4xl sm:text-5xl font-semibold leading-tight text-[#172B4D]">
              {user ? 'Member account and security controls.' : 'Account access and registration.'}
            </h1>
            <p className="text-base sm:text-lg leading-relaxed text-[#526174]">
              Authenticated via Firebase Authentication and backed by hardened Cloud Firestore
              security rules. Signed-in members can access their personal dashboard, study watchlist,
              and educational library below.
            </p>
            {user && (
              <div className="pt-2 flex flex-wrap items-center gap-3">
                <Link
                  to="/dashboard"
                  className="inline-flex items-center px-5 py-2.5 text-xs font-semibold text-white bg-[#172B4D] hover:bg-[#0F1E38] rounded-sm transition-colors"
                >
                  Open Member Dashboard
                </Link>
                <Link
                  to="/dashboard?tab=watchlist"
                  className="inline-flex items-center px-4 py-2.5 text-xs font-semibold text-[#172B4D] bg-[#FFFFFF] border border-[#E5E9EF] hover:border-[#172B4D] rounded-sm transition-colors"
                >
                  Personal Watchlist
                </Link>
                <Link
                  to="/dashboard?tab=library"
                  className="inline-flex items-center px-4 py-2.5 text-xs font-semibold text-[#172B4D] bg-[#FFFFFF] border border-[#E5E9EF] hover:border-[#172B4D] rounded-sm transition-colors"
                >
                  Educational Library
                </Link>
              </div>
            )}
          </div>
        </div>
      </section>

      <section className="max-w-[1200px] mx-auto px-6 py-12 space-y-12">
        <RegulatoryNotice />

        {/* Live Authentication / Member Account Section */}
        {!authReady ? (
          <div className="border border-[#E5E9EF] bg-[#FAFAF7] p-8 text-sm text-[#526174]">
            Initializing Firebase Authentication session...
          </div>
        ) : !user ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Auth Form Card */}
            <div className="lg:col-span-7 border border-[#E5E9EF] bg-[#FFFFFF]">
              <div className="flex border-b border-[#E5E9EF]">
                {(
                  [
                    { id: 'signin', label: 'Sign In' },
                    { id: 'register', label: 'Register Member' },
                    { id: 'reset', label: 'Reset Password' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(tab.id);
                      setAuthError(null);
                      setAuthNotice(null);
                    }}
                    className={`flex-1 py-3.5 px-4 text-xs sm:text-sm font-semibold border-b-2 transition-colors ${
                      activeTab === tab.id
                        ? 'text-[#172B4D] border-[#B39457] bg-[#FAFAF7]/60'
                        : 'text-[#526174] border-transparent hover:text-[#172B4D]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="p-7 sm:p-8 space-y-6">
                {authError && (
                  <div
                    role="alert"
                    className="p-4 bg-[#FAFAF7] border border-[#C64747]/40 text-xs sm:text-sm text-[#C64747] flex items-start gap-3"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{authError}</span>
                  </div>
                )}

                {authNotice && (
                  <div className="p-4 bg-[#FAFAF7] border border-[#16845B]/40 text-xs sm:text-sm text-[#16845B] flex items-start gap-3">
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{authNotice}</span>
                  </div>
                )}

                {activeTab === 'signin' && (
                  <form onSubmit={handleEmailSignIn} className="space-y-5" noValidate>
                    <div>
                      <label
                        htmlFor="signin-email"
                        className="block text-xs font-semibold text-[#172B4D] mb-1.5"
                      >
                        Email Address
                      </label>
                      <input
                        id="signin-email"
                        type="email"
                        required
                        autoComplete="email"
                        value={signInEmail}
                        onChange={(e) => setSignInEmail(e.target.value)}
                        className="w-full px-3.5 py-2.5 text-sm bg-[#FAFAF7] border border-[#E5E9EF] rounded-sm text-[#182230] focus:bg-[#FFFFFF] focus:border-[#172B4D]"
                        placeholder="name@example.com"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="signin-password"
                        className="block text-xs font-semibold text-[#172B4D] mb-1.5"
                      >
                        Password
                      </label>
                      <input
                        id="signin-password"
                        type="password"
                        required
                        autoComplete="current-password"
                        value={signInPassword}
                        onChange={(e) => setSignInPassword(e.target.value)}
                        className="w-full px-3.5 py-2.5 text-sm bg-[#FAFAF7] border border-[#E5E9EF] rounded-sm text-[#182230] focus:bg-[#FFFFFF] focus:border-[#172B4D]"
                        placeholder="Enter your password"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={authBusy}
                      className="w-full px-5 py-3 text-sm font-semibold text-white bg-[#172B4D] hover:bg-[#0F1E38] disabled:opacity-60 rounded-sm transition-colors"
                    >
                      {authBusy ? 'Signing In...' : 'Sign In with Email'}
                    </button>
                  </form>
                )}

                {activeTab === 'register' && (
                  <form onSubmit={handleRegister} className="space-y-4" noValidate>
                    <p className="text-xs text-[#526174]">
                      Public registration creates a standard <strong className="text-[#172B4D]">MEMBER</strong>{' '}
                      profile. Administrative and research editor roles are never publicly selectable.
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label
                          htmlFor="reg-name"
                          className="block text-xs font-semibold text-[#172B4D] mb-1.5"
                        >
                          Full Name <span className="text-[#8E733E]">*</span>
                        </label>
                        <input
                          id="reg-name"
                          type="text"
                          required
                          maxLength={120}
                          value={regFullName}
                          onChange={(e) => setRegFullName(e.target.value)}
                          className="w-full px-3.5 py-2.5 text-sm bg-[#FAFAF7] border border-[#E5E9EF] rounded-sm text-[#182230] focus:bg-[#FFFFFF] focus:border-[#172B4D]"
                          placeholder="Your full name"
                        />
                        {regFieldErrors.fullName && (
                          <p className="mt-1 text-xs text-[#C64747]">{regFieldErrors.fullName}</p>
                        )}
                      </div>
                      <div>
                        <label
                          htmlFor="reg-phone"
                          className="block text-xs font-semibold text-[#172B4D] mb-1.5"
                        >
                          Mobile Number <span className="text-[#8E733E]">*</span>
                        </label>
                        <input
                          id="reg-phone"
                          type="tel"
                          required
                          maxLength={20}
                          value={regPhone}
                          onChange={(e) => setRegPhone(e.target.value)}
                          className="w-full px-3.5 py-2.5 text-sm bg-[#FAFAF7] border border-[#E5E9EF] rounded-sm text-[#182230] tabular-nums focus:bg-[#FFFFFF] focus:border-[#172B4D]"
                          placeholder="+91 98XXXXXXXX"
                        />
                        {regFieldErrors.phone && (
                          <p className="mt-1 text-xs text-[#C64747]">{regFieldErrors.phone}</p>
                        )}
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="reg-email"
                        className="block text-xs font-semibold text-[#172B4D] mb-1.5"
                      >
                        Email Address <span className="text-[#8E733E]">*</span>
                      </label>
                      <input
                        id="reg-email"
                        type="email"
                        required
                        autoComplete="email"
                        value={regEmail}
                        onChange={(e) => setRegEmail(e.target.value)}
                        className="w-full px-3.5 py-2.5 text-sm bg-[#FAFAF7] border border-[#E5E9EF] rounded-sm text-[#182230] focus:bg-[#FFFFFF] focus:border-[#172B4D]"
                        placeholder="name@example.com"
                      />
                      {regFieldErrors.email && (
                        <p className="mt-1 text-xs text-[#C64747]">{regFieldErrors.email}</p>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label
                          htmlFor="reg-password"
                          className="block text-xs font-semibold text-[#172B4D] mb-1.5"
                        >
                          Password <span className="text-[#8E733E]">*</span>
                        </label>
                        <input
                          id="reg-password"
                          type="password"
                          required
                          autoComplete="new-password"
                          value={regPassword}
                          onChange={(e) => setRegPassword(e.target.value)}
                          className="w-full px-3.5 py-2.5 text-sm bg-[#FAFAF7] border border-[#E5E9EF] rounded-sm text-[#182230] focus:bg-[#FFFFFF] focus:border-[#172B4D]"
                          placeholder="Min 8 chars, 1 uppercase, 1 number"
                        />
                        {regFieldErrors.password && (
                          <p className="mt-1 text-xs text-[#C64747]">{regFieldErrors.password}</p>
                        )}
                      </div>
                      <div>
                        <label
                          htmlFor="reg-confirm"
                          className="block text-xs font-semibold text-[#172B4D] mb-1.5"
                        >
                          Confirm Password <span className="text-[#8E733E]">*</span>
                        </label>
                        <input
                          id="reg-confirm"
                          type="password"
                          required
                          autoComplete="new-password"
                          value={regConfirmPassword}
                          onChange={(e) => setRegConfirmPassword(e.target.value)}
                          className="w-full px-3.5 py-2.5 text-sm bg-[#FAFAF7] border border-[#E5E9EF] rounded-sm text-[#182230] focus:bg-[#FFFFFF] focus:border-[#172B4D]"
                          placeholder="Re-enter password"
                        />
                        {regFieldErrors.confirmPassword && (
                          <p className="mt-1 text-xs text-[#C64747]">
                            {regFieldErrors.confirmPassword}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="flex items-start gap-2.5 text-xs leading-relaxed text-[#526174] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={regTermsAccepted}
                          onChange={(e) => setRegTermsAccepted(e.target.checked)}
                          className="mt-0.5 h-4 w-4 rounded-sm border-[#E5E9EF] accent-[#172B4D]"
                        />
                        <span>
                          I accept the draft{' '}
                          <Link to="/legal/terms-and-conditions" className="text-[#172B4D] underline">
                            Terms & Conditions
                          </Link>{' '}
                          and{' '}
                          <Link to="/legal/privacy-policy" className="text-[#172B4D] underline">
                            Privacy Policy
                          </Link>
                          , and understand ALFA RESEARCH currently operates in Educational /
                          Development Mode.
                        </span>
                      </label>
                      {regFieldErrors.termsAccepted && (
                        <p className="text-xs text-[#C64747]">{regFieldErrors.termsAccepted}</p>
                      )}
                    </div>

                    <button
                      type="submit"
                      disabled={authBusy}
                      className="w-full px-5 py-3 text-sm font-semibold text-white bg-[#172B4D] hover:bg-[#0F1E38] disabled:opacity-60 rounded-sm transition-colors"
                    >
                      {authBusy ? 'Creating Account...' : 'Create Member Account'}
                    </button>
                  </form>
                )}

                {activeTab === 'reset' && (
                  <form onSubmit={handleResetPassword} className="space-y-5" noValidate>
                    <p className="text-xs text-[#526174] leading-relaxed">
                      Enter your registered email address to request a Firebase password reset link.
                    </p>
                    <div>
                      <label
                        htmlFor="reset-email"
                        className="block text-xs font-semibold text-[#172B4D] mb-1.5"
                      >
                        Registered Email Address
                      </label>
                      <input
                        id="reset-email"
                        type="email"
                        required
                        value={resetEmail}
                        onChange={(e) => setResetEmail(e.target.value)}
                        className="w-full px-3.5 py-2.5 text-sm bg-[#FAFAF7] border border-[#E5E9EF] rounded-sm text-[#182230] focus:bg-[#FFFFFF] focus:border-[#172B4D]"
                        placeholder="name@example.com"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={authBusy}
                      className="w-full px-5 py-3 text-sm font-semibold text-white bg-[#172B4D] hover:bg-[#0F1E38] disabled:opacity-60 rounded-sm transition-colors"
                    >
                      {authBusy ? 'Sending Link...' : 'Send Password Reset Email'}
                    </button>
                  </form>
                )}

                <div className="pt-4 border-t border-[#E5E9EF] space-y-3">
                  <p className="text-xs text-[#526174]">
                    Or authenticate directly with your Google account:
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleGoogleSignIn()}
                    disabled={authBusy}
                    className="w-full px-5 py-2.5 text-sm font-semibold text-[#172B4D] bg-[#FAFAF7] border border-[#E5E9EF] hover:border-[#172B4D] disabled:opacity-60 rounded-sm transition-colors"
                  >
                    Continue with Google
                  </button>
                </div>
              </div>
            </div>

            {/* Live Connection & Security Summary Card */}
            <div className="lg:col-span-5 border border-[#E5E9EF] bg-[#FAFAF7] p-7 space-y-5">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#172B4D]">
                <Database className="w-4 h-4 text-[#8E733E]" aria-hidden="true" />
                <span>Live Firebase Backend Status</span>
              </div>
              <dl className="divide-y divide-[#E5E9EF] text-xs">
                <div className="py-2.5 flex items-center justify-between gap-4">
                  <dt className="font-mono text-[#526174]">Firestore Connection</dt>
                  <dd
                    className={`font-mono font-semibold ${
                      firestoreCheck?.connected ? 'text-[#16845B]' : 'text-[#8E733E]'
                    }`}
                  >
                    {firestoreCheck
                      ? firestoreCheck.connected
                        ? 'CONNECTED'
                        : 'OFFLINE'
                      : 'CHECKING...'}
                  </dd>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-4">
                  <dt className="font-mono text-[#526174]">Project ID</dt>
                  <dd className="font-mono text-[#172B4D]">
                    {firestoreCheck?.projectId || 'Loading...'}
                  </dd>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-4">
                  <dt className="font-mono text-[#526174]">Security Rules</dt>
                  <dd className="font-mono font-semibold text-[#16845B]">DEFAULT-DENY DEPLOYED</dd>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-4">
                  <dt className="font-mono text-[#526174]">Default Signup Role</dt>
                  <dd className="font-mono text-[#172B4D]">MEMBER (Server-Enforced)</dd>
                </div>
              </dl>
              {firestoreCheck && (
                <p className="text-xs leading-relaxed text-[#526174]">{firestoreCheck.message}</p>
              )}
              <div className="pt-2 border-t border-[#E5E9EF] space-y-2">
                <button
                  type="button"
                  onClick={() => void testServerTokenVerification()}
                  disabled={probingToken}
                  className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-[#172B4D] bg-[#FFFFFF] border border-[#E5E9EF] hover:border-[#172B4D] rounded-sm transition-colors"
                >
                  <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                  {probingToken
                    ? 'Testing...'
                    : 'Verify Unauthenticated /api/auth/me Rejection'}
                </button>
                {tokenProbeResult && (
                  <p className="p-3 bg-[#FFFFFF] border border-[#E5E9EF] font-mono text-xs text-[#172B4D] break-words">
                    {tokenProbeResult}
                  </p>
                )}
              </div>
            </div>
          </div>
        ) : (
          /* Signed-In Member Profile & Security Workspace */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Account Summary & Verification */}
            <div className="lg:col-span-5 border border-[#E5E9EF] bg-[#FAFAF7] p-7 space-y-5">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#172B4D]">
                  <UserIcon className="w-4 h-4 text-[#8E733E]" aria-hidden="true" />
                  <span>Authenticated Account</span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#C64747] hover:underline"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  Sign Out
                </button>
              </div>

              {profileError && (
                <div className="p-3 bg-[#FFFFFF] border border-[#C64747]/40 text-xs text-[#C64747]">
                  {profileError}
                </div>
              )}

              {refreshError && (
                <div
                  role="alert"
                  className="p-3 bg-[#FFFFFF] border border-[#C64747]/40 text-xs text-[#C64747]"
                >
                  {refreshError}
                </div>
              )}

              <dl className="divide-y divide-[#E5E9EF] text-xs">
                <div className="py-2.5 flex items-center justify-between gap-4">
                  <dt className="text-[#526174]">Full Name</dt>
                  <dd className="font-semibold text-[#172B4D]">
                    {profileLoading ? 'Loading...' : profile?.displayName || user.displayName || '—'}
                  </dd>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-4">
                  <dt className="text-[#526174]">Email</dt>
                  <dd className="font-mono text-[#172B4D] break-all">{user.email}</dd>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-4">
                  <dt className="text-[#526174]">Email Verified</dt>
                  <dd
                    className={`font-mono font-semibold ${
                      user.emailVerified ? 'text-[#16845B]' : 'text-[#8E733E]'
                    }`}
                  >
                    {user.emailVerified ? 'VERIFIED' : 'PENDING'}
                  </dd>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-4">
                  <dt className="text-[#526174]">Account Role</dt>
                  <dd className="font-mono font-semibold text-[#172B4D]">{effectiveRole}</dd>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-4">
                  <dt className="text-[#526174]">Account Status</dt>
                  <dd className="font-mono text-[#172B4D]">
                    {profile
                      ? profile.status
                      : profileErrorKind === 'permission_denied'
                        ? 'RESTRICTED / UNVERIFIED'
                        : profileError
                          ? 'UNAVAILABLE'
                          : 'PROFILE_NOT_SYNCED'}
                  </dd>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-4">
                  <dt className="text-[#526174]">Account Created</dt>
                  <dd className="font-mono text-[#172B4D] tabular-nums">
                    {profile?.createdAt
                      ? new Date(profile.createdAt).toISOString().slice(0, 10)
                      : user.metadata.creationTime
                        ? new Date(user.metadata.creationTime).toISOString().slice(0, 10)
                        : '—'}
                  </dd>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-4">
                  <dt className="text-[#526174]">Membership Status</dt>
                  <dd className="font-mono text-[#526174] text-right">
                    {latestSubscription
                      ? `${latestSubscription.planId} (${latestSubscription.status})`
                      : 'Educational Access · Paid Gate Locked'}
                  </dd>
                </div>
              </dl>

              {!user.emailVerified && (
                <div className="p-3.5 bg-[#FFFFFF] border border-[#B39457]/40 space-y-2.5">
                  <p className="text-xs text-[#526174] leading-relaxed">
                    Please verify your email address to complete account verification.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void handleResendVerification()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#172B4D] bg-[#FAFAF7] border border-[#E5E9EF] hover:border-[#172B4D] rounded-sm"
                    >
                      <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                      Resend Verification Email
                    </button>
                    <button
                      type="button"
                      onClick={() => void refreshProfile()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#526174] hover:text-[#172B4D]"
                    >
                      <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                      Refresh Status
                    </button>
                  </div>
                </div>
              )}

              {/* Server-Side Token Verification Check */}
              <div className="pt-3 border-t border-[#E5E9EF] space-y-2.5">
                <button
                  type="button"
                  onClick={() => void testServerTokenVerification()}
                  disabled={probingToken}
                  className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-[#172B4D] bg-[#FFFFFF] border border-[#E5E9EF] hover:border-[#172B4D] rounded-sm transition-colors"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-[#8E733E]" aria-hidden="true" />
                  {probingToken
                    ? 'Verifying Firebase ID Token...'
                    : 'Verify Session Against Server (/api/auth/me)'}
                </button>
                {tokenProbeResult && (
                  <p className="p-3 bg-[#FFFFFF] border border-[#E5E9EF] font-mono text-xs text-[#172B4D] break-words">
                    {tokenProbeResult}
                  </p>
                )}
              </div>
            </div>

            {/* Right Column: Editable Personal Details + Change Password */}
            <div className="lg:col-span-7 space-y-6">
              <form
                onSubmit={handleSaveProfile}
                className="border border-[#E5E9EF] bg-[#FFFFFF] p-7 space-y-5"
              >
                <div>
                  <h2 className="font-serif text-2xl font-semibold text-[#172B4D]">
                    Personal Details
                  </h2>
                  <p className="text-xs text-[#526174] mt-1">
                    Members may update only their name and mobile number. Role, status, and
                    subscription records are protected by Firestore security rules.
                  </p>
                </div>

                {profileSaveErr && (
                  <div className="p-3 bg-[#FAFAF7] border border-[#C64747]/40 text-xs text-[#C64747]">
                    {profileSaveErr}
                  </div>
                )}
                {profileSaveMsg && (
                  <div className="p-3 bg-[#FAFAF7] border border-[#16845B]/40 text-xs text-[#16845B]">
                    {profileSaveMsg}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="profile-name"
                      className="block text-xs font-semibold text-[#172B4D] mb-1.5"
                    >
                      Full Name
                    </label>
                    <input
                      id="profile-name"
                      type="text"
                      required
                      maxLength={120}
                      value={editDisplayName}
                      onChange={(e) => setEditDisplayName(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm bg-[#FAFAF7] border border-[#E5E9EF] rounded-sm text-[#182230] focus:bg-[#FFFFFF] focus:border-[#172B4D]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="profile-phone"
                      className="block text-xs font-semibold text-[#172B4D] mb-1.5"
                    >
                      Mobile Number
                    </label>
                    <input
                      id="profile-phone"
                      type="tel"
                      maxLength={20}
                      value={editPhone}
                      onChange={(e) => setEditPhone(e.target.value)}
                      placeholder="+91 98XXXXXXXX"
                      className="w-full px-3.5 py-2.5 text-sm bg-[#FAFAF7] border border-[#E5E9EF] rounded-sm text-[#182230] tabular-nums focus:bg-[#FFFFFF] focus:border-[#172B4D]"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={!isAccountActive || profileSaving}
                  className="inline-flex items-center px-5 py-2.5 text-xs font-semibold text-white bg-[#172B4D] hover:bg-[#0F1E38] disabled:opacity-60 rounded-sm transition-colors"
                >
                  {profileSaving ? 'Saving to Firestore...' : 'Save Personal Details'}
                </button>
              </form>

              {hasPasswordProvider && (
                <form
                  onSubmit={handleChangePassword}
                  className="border border-[#E5E9EF] bg-[#FFFFFF] p-7 space-y-5"
                >
                  <div className="flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-[#8E733E]" aria-hidden="true" />
                    <h2 className="font-serif text-xl font-semibold text-[#172B4D]">
                      Change Password
                    </h2>
                  </div>

                  {passwordErr && (
                    <div className="p-3 bg-[#FAFAF7] border border-[#C64747]/40 text-xs text-[#C64747]">
                      {passwordErr}
                    </div>
                  )}
                  {passwordMsg && (
                    <div className="p-3 bg-[#FAFAF7] border border-[#16845B]/40 text-xs text-[#16845B]">
                      {passwordMsg}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="current-password"
                        className="block text-xs font-semibold text-[#172B4D] mb-1.5"
                      >
                        Current Password
                      </label>
                      <input
                        id="current-password"
                        type="password"
                        required
                        autoComplete="current-password"
                        value={currentPassword}
                        onChange={(e) => setCurrentPassword(e.target.value)}
                        className="w-full px-3.5 py-2.5 text-sm bg-[#FAFAF7] border border-[#E5E9EF] rounded-sm text-[#182230] focus:bg-[#FFFFFF] focus:border-[#172B4D]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="new-password"
                        className="block text-xs font-semibold text-[#172B4D] mb-1.5"
                      >
                        New Password
                      </label>
                      <input
                        id="new-password"
                        type="password"
                        required
                        autoComplete="new-password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Min 8 chars, 1 uppercase, 1 number"
                        className="w-full px-3.5 py-2.5 text-sm bg-[#FAFAF7] border border-[#E5E9EF] rounded-sm text-[#182230] focus:bg-[#FFFFFF] focus:border-[#172B4D]"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={passwordSaving}
                    className="inline-flex items-center px-5 py-2.5 text-xs font-semibold text-[#172B4D] bg-[#FAFAF7] border border-[#E5E9EF] hover:border-[#172B4D] disabled:opacity-60 rounded-sm transition-colors"
                  >
                    {passwordSaving ? 'Updating Password...' : 'Update Password'}
                  </button>
                </form>
              )}
            </div>
          </div>
        )}

        {/* Live Server Compliance Gate & Implementation Sequence */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-6 border border-[#E5E9EF] bg-[#FFFFFF] p-7 space-y-5">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#172B4D]">
                <ShieldCheck className="w-4 h-4 text-[#8E733E]" aria-hidden="true" />
                <span>Live Server Compliance Gate</span>
              </div>
              <button
                type="button"
                onClick={() => void refreshCompliance()}
                disabled={complianceLoading}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#526174] hover:text-[#172B4D]"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${complianceLoading ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                Refresh
              </button>
            </div>

            <dl className="divide-y divide-[#E5E9EF] text-sm">
              <div className="py-2.5 flex items-center justify-between gap-4">
                <dt className="font-mono text-xs text-[#526174]">regulatoryStatus</dt>
                <dd className="font-mono text-xs font-semibold text-[#172B4D]">
                  {status.regulatoryStatus}
                </dd>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-4">
                <dt className="font-mono text-xs text-[#526174]">registrationVerified</dt>
                <dd className="font-mono text-xs font-semibold text-[#8E733E]">
                  {String(status.registrationVerified)}
                </dd>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-4">
                <dt className="font-mono text-xs text-[#526174]">requiredDisclosuresApproved</dt>
                <dd className="font-mono text-xs font-semibold text-[#8E733E]">
                  {String(status.requiredDisclosuresApproved)}
                </dd>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-4">
                <dt className="font-mono text-xs text-[#526174]">legalReviewCompleted</dt>
                <dd className="font-mono text-xs font-semibold text-[#8E733E]">
                  {String(status.legalReviewCompleted)}
                </dd>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-4">
                <dt className="font-mono text-xs text-[#526174]">
                  paidResearchDistributionEnabled
                </dt>
                <dd className="font-mono text-xs font-semibold text-[#C64747]">
                  {String(status.paidResearchDistributionEnabled)}
                </dd>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-4">
                <dt className="font-mono text-xs text-[#526174]">
                  paidSubscriptionCollectionEnabled
                </dt>
                <dd className="font-mono text-xs font-semibold text-[#C64747]">
                  {String(status.paidSubscriptionCollectionEnabled)}
                </dd>
              </div>
            </dl>

            <div className="pt-2 space-y-3">
              <button
                type="button"
                onClick={() => void testServerComplianceGate()}
                disabled={probingGate}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-[#172B4D] bg-[#F3F5F8] border border-[#E5E9EF] hover:border-[#172B4D] rounded-sm transition-colors"
              >
                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                {probingGate ? 'Checking Server Guard...' : 'Verify Regulated Endpoint Lock'}
              </button>

              {gateProbeResult && (
                <p className="p-3 bg-[#FAFAF7] border border-[#E5E9EF] font-mono text-xs text-[#172B4D] leading-relaxed">
                  {gateProbeResult}
                </p>
              )}
            </div>
          </div>

          <div className="lg:col-span-6 border border-[#E5E9EF] bg-[#FAFAF7] p-7 space-y-4">
            <h2 className="font-serif text-2xl font-semibold text-[#172B4D]">
              Platform Implementation Sequence
            </h2>
            <div className="divide-y divide-[#E5E9EF]">
              {ARCHITECTURE_PHASES.map((item) => (
                <div
                  key={item.phase}
                  className="py-3 flex items-center justify-between gap-4 text-sm"
                >
                  <div className="flex items-baseline gap-3">
                    <span className="font-mono text-xs font-semibold text-[#B39457] shrink-0">
                      {item.phase}
                    </span>
                    <span className="text-[#172B4D]">{item.title}</span>
                  </div>
                  <span
                    className={`font-mono text-xs whitespace-nowrap shrink-0 ${
                      item.state === 'Completed'
                        ? 'text-[#172B4D] font-semibold'
                        : item.state === 'Active'
                          ? 'text-[#16845B] font-semibold'
                          : 'text-[#526174]'
                    }`}
                  >
                    {item.state}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Role-Based Access Architecture */}
        <div className="border border-[#E5E9EF] bg-[#FFFFFF]">
          <div className="p-6 border-b border-[#E5E9EF]">
            <h2 className="font-serif text-2xl font-semibold text-[#172B4D]">
              Five-Role Authorization Model
            </h2>
            <p className="text-sm text-[#526174] mt-1">
              Every protected Firestore collection and Express backend route enforces role
              boundaries on the server and in Firestore Security Rules.
            </p>
          </div>
          <div className="divide-y divide-[#E5E9EF]">
            {RBAC_ROLES.map((item) => (
              <div
                key={item.role}
                className="px-6 py-4 grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-6 text-sm"
              >
                <div className="sm:col-span-3 font-semibold text-[#172B4D]">{item.role}</div>
                <div className="sm:col-span-9 text-[#526174]">{item.scope}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <Link
            to="/insights"
            className="inline-flex items-center px-5 py-2.5 text-sm font-semibold text-white bg-[#172B4D] hover:bg-[#0F1E38] rounded-sm transition-colors"
          >
            Continue to Educational Insights
          </Link>
          <Link
            to="/contact"
            className="inline-flex items-center px-5 py-2.5 text-sm font-semibold text-[#172B4D] border border-[#E5E9EF] hover:border-[#172B4D] rounded-sm transition-colors"
          >
            Contact General Enquiry Desk
          </Link>
        </div>
      </section>
    </div>
  );
}
