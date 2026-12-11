import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Eye,
  EyeOff,
  LogOut,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import {
  formatAuthErrorMessage,
  signOutUser,
  signUpWithUsername,
} from '../lib/firebase';
import { registerSoleAdmin } from '../services/schoolService';
import {
  AdminAccount,
  CAMPUS_HERO_IMAGE,
  CURRENT_SESSION,
  SCHOOL_CREST_IMAGE,
  SCHOOL_MOTTO,
  SCHOOL_NAME,
  USERNAME_REGEX,
  normalizeUsername,
  usernameToAuthEmail,
} from '../types/school';

interface AdminSignupPageProps {
  pendingAdminUser?: {
    uid: string;
    username: string;
    email: string;
    displayName: string;
  } | null;
  onBackToLogin: () => void;
  onSignupComplete: (admin: AdminAccount) => void;
}

export const AdminSignupPage: React.FC<AdminSignupPageProps> = ({
  pendingAdminUser,
  onBackToLogin,
  onSignupComplete,
}) => {
  const [username, setUsername] = useState(pendingAdminUser?.username || '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fullName, setFullName] = useState(pendingAdminUser?.displayName || '');
  const [roleTitle, setRoleTitle] = useState('Head of School / Administrator');
  const [phone, setPhone] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [heroLoaded, setHeroLoaded] = useState(true);
  const [crestLoaded, setCrestLoaded] = useState(true);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const cleanUsername = normalizeUsername(pendingAdminUser?.username || username);
    if (!USERNAME_REGEX.test(cleanUsername)) {
      setErrorMsg(
        'Administrator username must be 3–32 characters using letters, numbers, dots, underscores, or hyphens.'
      );
      return;
    }
    if (fullName.trim().length < 2) {
      setErrorMsg('Please enter the Administrator full name (at least 2 characters).');
      return;
    }
    if (roleTitle.trim().length < 2) {
      setErrorMsg('Please enter an official role title.');
      return;
    }
    if (!pendingAdminUser) {
      if (password.length < 6) {
        setErrorMsg('Password must be at least 6 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg('Passwords do not match. Please re-enter your password.');
        return;
      }
    }

    setSubmitting(true);
    let createdNewAuthUser = false;
    try {
      let activeUser: { uid: string; email: string } | null = pendingAdminUser
        ? { uid: pendingAdminUser.uid, email: pendingAdminUser.email }
        : null;

      if (!activeUser) {
        const cred = await signUpWithUsername(cleanUsername, password, fullName.trim());
        createdNewAuthUser = true;
        activeUser = {
          uid: cred.user.uid,
          email: (cred.user.email || usernameToAuthEmail(cleanUsername)).trim().toLowerCase(),
        };
      }

      const created = await registerSoleAdmin({
        uid: activeUser.uid,
        username: cleanUsername,
        email: activeUser.email,
        fullName,
        roleTitle,
        phone,
      });

      onSignupComplete(created);
    } catch (err) {
      if (createdNewAuthUser) {
        await signOutUser().catch(() => undefined);
      }
      setErrorMsg(
        formatAuthErrorMessage(err, 'Unable to complete administrator sign-up.')
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 grid grid-cols-1 lg:grid-cols-12 items-stretch">
      {/* Left Institutional Showcase Column */}
      <div className="lg:col-span-6 relative overflow-hidden bg-slate-900 flex flex-col justify-between min-h-[300px] lg:min-h-screen">
        {heroLoaded ? (
          <img
            src={CAMPUS_HERO_IMAGE}
            alt="Excel Children School campus"
            referrerPolicy="no-referrer"
            onError={() => setHeroLoaded(false)}
            className="absolute inset-0 w-full h-full object-cover opacity-50"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-slate-900 via-blue-950 to-slate-900" />
        )}
        <div
          className="absolute inset-0 bg-gradient-to-t from-slate-950/95 via-slate-900/60 to-slate-950/65"
          aria-hidden="true"
        />

        <div className="relative z-10 p-8 lg:p-12 flex items-center gap-4">
          {crestLoaded ? (
            <img
              src={SCHOOL_CREST_IMAGE}
              alt="Excel Children School crest"
              referrerPolicy="no-referrer"
              onError={() => setCrestLoaded(false)}
              className="w-12 h-12 rounded-lg object-cover bg-white p-0.5 border border-white/20 shrink-0"
            />
          ) : (
            <div className="w-12 h-12 rounded-lg bg-blue-700 text-white flex items-center justify-center font-display font-bold text-lg shrink-0">
              ECS
            </div>
          )}
          <div>
            <p className="font-display text-lg font-bold text-white tracking-tight">
              {SCHOOL_NAME}
            </p>
            <p className="text-xs text-slate-300">
              Session {CURRENT_SESSION} · Pre-Primary 1–3 &amp; Primary 1–6
            </p>
          </div>
        </div>

        <div className="relative z-10 p-8 lg:p-12 max-w-xl space-y-5">
          <p className="text-xs font-medium text-blue-300 tracking-wide">
            {SCHOOL_MOTTO}
          </p>
          <h1 className="font-display text-3xl font-bold text-white tracking-tight leading-tight [text-wrap:balance]">
            Sole School Administrator Sign-Up
          </h1>
          <p className="text-sm text-slate-200 leading-relaxed">
            Excel Children School permits strictly one Administrator account. Once registered, the Administrator controls all teaching staff registrations, monitors class enrollment across Pre-Primary 1–3 and Primary 1–6, adds remarks to report cards, and views school-wide analytics.
          </p>

          <div className="pt-5 border-t border-white/15 space-y-2 text-xs text-slate-300">
            <div className="flex items-center gap-2 text-white font-semibold">
              <ShieldCheck className="w-4 h-4 text-blue-300 shrink-0" />
              <span>Single-Admin Governance Lock</span>
            </div>
            <p className="leading-relaxed">
              After this initial Administrator registration is completed, the sign-up seat is permanently locked so no second administrator can be created.
            </p>
          </div>
        </div>
      </div>

      {/* Right Sign-Up Form Column */}
      <div className="lg:col-span-6 flex items-center justify-center p-8 lg:p-14 bg-white">
        <div className="w-full max-w-md">
          {!pendingAdminUser && (
            <button
              type="button"
              onClick={onBackToLogin}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 mb-6"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Portal Sign-In
            </button>
          )}

          <div className="mb-6">
            <p className="text-xs font-medium text-slate-500 mb-1.5">
              {SCHOOL_NAME} · Single Administrator Setup
            </p>
            <h2 className="font-display text-2xl font-bold text-slate-900 tracking-tight mb-2">
              Administrator Sign-Up Form
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Create your Administrator username and password credentials below. Only one administrator account is permitted for the school.
            </p>
          </div>

          {errorMsg && (
            <div className="mb-6 p-4 border border-red-200 bg-red-50 rounded-lg flex items-start gap-3 text-sm text-red-900">
              <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            <div>
              <label
                htmlFor="admin-signup-username"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Administrator Username
              </label>
              <input
                id="admin-signup-username"
                type="text"
                required
                minLength={3}
                maxLength={32}
                autoComplete="username"
                readOnly={Boolean(pendingAdminUser)}
                value={pendingAdminUser?.username || username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g. head_admin"
                className={`w-full px-3.5 py-2.5 text-sm font-mono border border-slate-300 rounded-lg ${
                  pendingAdminUser
                    ? 'bg-slate-100 text-slate-700'
                    : 'bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-700'
                }`}
              />
              <p className="text-xs text-slate-500 mt-1">
                3–32 characters using letters, numbers, dots, underscores, or hyphens.
              </p>
            </div>

            {!pendingAdminUser && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="admin-signup-password"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="admin-signup-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Min 6 characters"
                      className="w-full pl-3.5 pr-9 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-slate-800"
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="admin-signup-confirm"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Confirm Password
                  </label>
                  <input
                    id="admin-signup-confirm"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
                  />
                </div>
              </div>
            )}

            <div>
              <label
                htmlFor="admin-signup-name"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Administrator Full Name
              </label>
              <input
                id="admin-signup-name"
                type="text"
                required
                maxLength={100}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. Mrs. Victoria Adeyemi"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
              />
            </div>

            <div>
              <label
                htmlFor="admin-signup-role"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Official Role / Title
              </label>
              <input
                id="admin-signup-role"
                type="text"
                required
                maxLength={60}
                value={roleTitle}
                onChange={(e) => setRoleTitle(e.target.value)}
                placeholder="Head of School / Proprietor"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
              />
            </div>

            <div>
              <label
                htmlFor="admin-signup-phone"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Official Contact Phone
              </label>
              <input
                id="admin-signup-phone"
                type="text"
                maxLength={32}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+234 800 000 0000"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
              />
            </div>

            <div className="pt-2 space-y-3">
              <button
                type="submit"
                disabled={submitting}
                className="w-full flex items-center justify-center gap-2.5 px-5 py-3 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors"
              >
                <UserCheck className="w-4 h-4" />
                <span>
                  {submitting
                    ? 'Registering Sole Administrator...'
                    : pendingAdminUser
                    ? 'Complete Sole Admin Registration'
                    : 'Sign Up as Sole Administrator'}
                </span>
              </button>

              {pendingAdminUser && (
                <button
                  type="button"
                  onClick={() => void signOutUser()}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign out &amp; switch account
                </button>
              )}
            </div>
          </form>

          {!pendingAdminUser && (
            <div className="mt-6 pt-5 border-t border-slate-200 text-xs text-slate-500 flex items-center justify-between gap-4">
              <span>Already registered as Administrator?</span>
              <button
                type="button"
                onClick={onBackToLogin}
                className="font-semibold text-blue-700 hover:text-blue-900"
              >
                Sign in here
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
