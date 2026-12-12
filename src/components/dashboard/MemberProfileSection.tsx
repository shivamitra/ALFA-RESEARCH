import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Mail,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  changeMemberPassword,
  mapFirebaseAuthError,
  resendVerificationEmail,
} from '../../services/authService';
import { isVerifiedActiveProfile, updateOwnProfile } from '../../services/userService';
import type { SubscriptionRecord } from '../../types/domain';

interface MemberProfileSectionProps {
  subscription: SubscriptionRecord | null;
}

export function MemberProfileSection({ subscription }: MemberProfileSectionProps) {
  const { user, profile, effectiveRole, profileLoading, refreshError, refreshProfile } =
    useAuth();

  const [displayName, setDisplayName] = useState('');
  const [phone, setPhone] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwSaving, setPwSaving] = useState(false);
  const [pwMessage, setPwMessage] = useState<string | null>(null);
  const [pwError, setPwError] = useState<string | null>(null);

  const [verifyMessage, setVerifyMessage] = useState<string | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.displayName || user?.displayName || '');
      setPhone(profile.phone || '');
    } else if (user) {
      setDisplayName(user.displayName || '');
      setPhone('');
    }
  }, [profile, user]);

  if (!user) return null;

  const isAccountActive = isVerifiedActiveProfile(profile);
  const hasPasswordProvider = Boolean(
    user.providerData?.some((provider) => provider.providerId === 'password')
  );

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError(null);
    setSaveMessage(null);
    setSaving(true);
    try {
      await updateOwnProfile(user.uid, { displayName, phone });
      await refreshProfile();
      setSaveMessage('Personal profile details saved securely to Cloud Firestore.');
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : 'Unable to save personal profile updates.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError(null);
    setPwMessage(null);
    setPwSaving(true);
    try {
      await changeMemberPassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setPwMessage('Password updated successfully.');
    } catch (err) {
      setPwError(mapFirebaseAuthError(err));
    } finally {
      setPwSaving(false);
    }
  };

  const handleResendVerification = async () => {
    setVerifyMessage(null);
    setVerifyError(null);
    try {
      await resendVerificationEmail();
      setVerifyMessage('Verification email sent. Verify your inbox, then click Refresh Status.');
    } catch (err) {
      setVerifyError(mapFirebaseAuthError(err));
    }
  };

  return (
    <div className="space-y-8">
      <div className="space-y-2 border-b border-[#E5E9EF] pb-6">
        <p className="text-xs font-medium text-[#8E733E]">Member Identity & Security</p>
        <h1 className="font-serif text-3xl font-semibold text-[#172B4D]">
          Profile and Account Status
        </h1>
        <p className="text-sm text-[#526174] max-w-2xl leading-relaxed">
          View your authoritative account metadata and update permitted contact fields. Role,
          account status, and subscription records are governed exclusively on the server.
        </p>
      </div>

      {/* Authoritative Account Status Ledger */}
      <div className="border border-[#E5E9EF] bg-[#FAFAF7] p-6 sm:p-7 space-y-5">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#172B4D]">
            <ShieldCheck className="w-4 h-4 text-[#8E733E]" aria-hidden="true" />
            <span>Authoritative Account Record</span>
          </div>
          <button
            type="button"
            onClick={() => void refreshProfile()}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#526174] hover:text-[#172B4D]"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            Refresh Status
          </button>
        </div>

        {refreshError && (
          <div
            role="alert"
            className="p-3 bg-[#FFFFFF] border border-[#C64747]/40 text-xs text-[#C64747] flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{refreshError}</span>
          </div>
        )}

        <dl className="divide-y divide-[#E5E9EF] text-xs">
          <div className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
            <dt className="text-[#526174]">Full Name</dt>
            <dd className="font-semibold text-[#172B4D]">
              {profileLoading ? 'Loading...' : profile?.displayName || user.displayName || '—'}
            </dd>
          </div>
          <div className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
            <dt className="text-[#526174]">Registered Email</dt>
            <dd className="font-mono text-[#172B4D] break-all">{user.email}</dd>
          </div>
          <div className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
            <dt className="text-[#526174]">Email Verification</dt>
            <dd
              className={`font-mono font-semibold ${
                user.emailVerified ? 'text-[#16845B]' : 'text-[#8E733E]'
              }`}
            >
              {user.emailVerified ? 'VERIFIED' : 'PENDING_EMAIL_VERIFICATION'}
            </dd>
          </div>
          <div className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
            <dt className="text-[#526174]">Assigned Role (Read-Only)</dt>
            <dd className="font-mono font-semibold text-[#172B4D]">{effectiveRole}</dd>
          </div>
          <div className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
            <dt className="text-[#526174]">Lifecycle Status (Read-Only)</dt>
            <dd
              className={`font-mono font-semibold ${
                profile?.status === 'ACTIVE' ? 'text-[#16845B]' : 'text-[#8E733E]'
              }`}
            >
              {profile?.status ?? 'UNVERIFIED'}
            </dd>
          </div>
          <div className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
            <dt className="text-[#526174]">Membership & Entitlement</dt>
            <dd className="font-mono text-[#526174]">
              {subscription
                ? `${subscription.planId} (${subscription.status})`
                : 'Educational Access (INR 0) · Paid Tiers Locked'}
            </dd>
          </div>
          <div className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
            <dt className="text-[#526174]">Member Since</dt>
            <dd className="font-mono text-[#172B4D] tabular-nums">
              {profile?.createdAt
                ? new Date(profile.createdAt).toISOString().slice(0, 10)
                : user.metadata.creationTime
                  ? new Date(user.metadata.creationTime).toISOString().slice(0, 10)
                  : '—'}
            </dd>
          </div>
        </dl>

        {!user.emailVerified && (
          <div className="p-4 bg-[#FFFFFF] border border-[#B39457]/50 space-y-3">
            <p className="text-xs text-[#526174] leading-relaxed">
              Your email address is not verified yet. Complete email verification to enable
              verified-member capabilities.
            </p>
            {verifyMessage && (
              <p className="text-xs text-[#16845B] font-medium">{verifyMessage}</p>
            )}
            {verifyError && <p className="text-xs text-[#C64747] font-medium">{verifyError}</p>}
            <button
              type="button"
              onClick={() => void handleResendVerification()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#172B4D] bg-[#FAFAF7] border border-[#E5E9EF] hover:border-[#172B4D] rounded-sm"
            >
              <Mail className="w-3.5 h-3.5" aria-hidden="true" />
              Resend Verification Email
            </button>
          </div>
        )}
      </div>

      {/* Editable Personal Profile Fields */}
      <form
        onSubmit={handleSaveProfile}
        className="border border-[#E5E9EF] bg-[#FFFFFF] p-6 sm:p-7 space-y-5"
      >
        <div>
          <h2 className="font-serif text-2xl font-semibold text-[#172B4D]">
            Update Personal Contact Details
          </h2>
          <p className="text-xs text-[#526174] mt-1">
            Firestore rules allow active members to update only their display name, mobile phone,
            and verified email sync flag.
          </p>
        </div>

        {!isAccountActive && (
          <div
            role="alert"
            className="p-3 bg-[#FAFAF7] border border-[#C64747]/40 text-xs text-[#C64747]"
          >
            Profile editing is disabled while account status is{' '}
            {profile?.status ?? 'UNVERIFIED / PROFILE MISSING'}.
          </div>
        )}

        {saveError && (
          <div
            role="alert"
            className="p-3 bg-[#FAFAF7] border border-[#C64747]/40 text-xs text-[#C64747] flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{saveError}</span>
          </div>
        )}
        {saveMessage && (
          <div className="p-3 bg-[#FAFAF7] border border-[#16845B]/40 text-xs text-[#16845B] flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{saveMessage}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="dashboard-profile-name"
              className="block text-xs font-semibold text-[#172B4D] mb-1.5"
            >
              Full Name
            </label>
            <input
              id="dashboard-profile-name"
              type="text"
              required
              minLength={2}
              maxLength={120}
              disabled={!isAccountActive || saving}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm bg-[#FAFAF7] border border-[#E5E9EF] rounded-sm text-[#182230] focus:bg-[#FFFFFF] focus:border-[#172B4D] disabled:opacity-60"
            />
          </div>
          <div>
            <label
              htmlFor="dashboard-profile-phone"
              className="block text-xs font-semibold text-[#172B4D] mb-1.5"
            >
              Mobile Number
            </label>
            <input
              id="dashboard-profile-phone"
              type="tel"
              maxLength={20}
              disabled={!isAccountActive || saving}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 98XXXXXXXX"
              className="w-full px-3.5 py-2.5 text-sm bg-[#FAFAF7] border border-[#E5E9EF] rounded-sm text-[#182230] tabular-nums focus:bg-[#FFFFFF] focus:border-[#172B4D] disabled:opacity-60"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <button
            type="submit"
            disabled={!isAccountActive || saving}
            className="inline-flex items-center px-5 py-2.5 text-xs font-semibold text-white bg-[#172B4D] hover:bg-[#0F1E38] disabled:opacity-60 rounded-sm transition-colors"
          >
            {saving ? 'Saving Profile...' : 'Save Personal Details'}
          </button>
          <Link
            to="/membership"
            className="text-xs font-medium text-[#526174] hover:text-[#172B4D] underline underline-offset-4"
          >
            View Membership & Gate Status
          </Link>
        </div>
      </form>

      {/* Password Security Form (for Email/Password Auth accounts) */}
      {hasPasswordProvider && (
        <form
          onSubmit={handlePasswordChange}
          className="border border-[#E5E9EF] bg-[#FFFFFF] p-6 sm:p-7 space-y-5"
        >
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-[#8E733E]" aria-hidden="true" />
            <h2 className="font-serif text-xl font-semibold text-[#172B4D]">
              Account Password Security
            </h2>
          </div>

          {pwError && (
            <div
              role="alert"
              className="p-3 bg-[#FAFAF7] border border-[#C64747]/40 text-xs text-[#C64747]"
            >
              {pwError}
            </div>
          )}
          {pwMessage && (
            <div className="p-3 bg-[#FAFAF7] border border-[#16845B]/40 text-xs text-[#16845B]">
              {pwMessage}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="dash-current-pw"
                className="block text-xs font-semibold text-[#172B4D] mb-1.5"
              >
                Current Password
              </label>
              <input
                id="dash-current-pw"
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
                htmlFor="dash-new-pw"
                className="block text-xs font-semibold text-[#172B4D] mb-1.5"
              >
                New Password
              </label>
              <input
                id="dash-new-pw"
                type="password"
                required
                autoComplete="new-password"
                placeholder="Min 8 chars, 1 uppercase, 1 number"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-[#FAFAF7] border border-[#E5E9EF] rounded-sm text-[#182230] focus:bg-[#FFFFFF] focus:border-[#172B4D]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={pwSaving}
            className="inline-flex items-center px-5 py-2.5 text-xs font-semibold text-[#172B4D] bg-[#FAFAF7] border border-[#E5E9EF] hover:border-[#172B4D] disabled:opacity-60 rounded-sm transition-colors"
          >
            {pwSaving ? 'Updating...' : 'Update Password'}
          </button>
        </form>
      )}
    </div>
  );
}
