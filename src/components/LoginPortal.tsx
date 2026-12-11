import React, { useState } from 'react';
import {
  AlertCircle,
  BookOpenCheck,
  Eye,
  EyeOff,
  LogIn,
  LogOut,
  ShieldCheck,
} from 'lucide-react';
import {
  CAMPUS_HERO_IMAGE,
  CURRENT_SESSION,
  EMAIL_REGEX,
  SCHOOL_CREST_IMAGE,
  SCHOOL_MOTTO,
  SCHOOL_NAME,
  USERNAME_REGEX,
  normalizeUsername,
} from '../types/school';
import {
  formatAuthErrorMessage,
  signInWithUsername,
  signOutUser,
} from '../lib/firebase';

interface LoginPortalProps {
  unregisteredUsername?: string | null;
  inactiveMessage?: string | null;
  onOpenAdminSignup?: () => void;
}

export const LoginPortal: React.FC<LoginPortalProps> = ({
  unregisteredUsername,
  inactiveMessage,
  onOpenAdminSignup,
}) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [heroLoaded, setHeroLoaded] = useState(true);
  const [crestLoaded, setCrestLoaded] = useState(true);

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const cleanUsername = normalizeUsername(username);
    const isLegacyEmail = cleanUsername.includes('@') && EMAIL_REGEX.test(cleanUsername);
    if (!isLegacyEmail && !USERNAME_REGEX.test(cleanUsername)) {
      setErrorMsg(
        'Enter a valid username (3–32 characters: letters, numbers, dots, underscores, or hyphens).'
      );
      return;
    }
    if (!password) {
      setErrorMsg('Please enter your password.');
      return;
    }

    setSubmitting(true);
    try {
      await signInWithUsername(cleanUsername, password);
    } catch (err) {
      setErrorMsg(formatAuthErrorMessage(err, 'Unable to sign in with username and password.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 grid grid-cols-1 lg:grid-cols-12 items-stretch">
      {/* Left Architectural Showcase Column */}
      <div className="lg:col-span-7 relative overflow-hidden bg-slate-900 flex flex-col justify-between min-h-[340px] lg:min-h-screen">
        {heroLoaded ? (
          <img
            src={CAMPUS_HERO_IMAGE}
            alt="Excel Children School primary campus courtyard"
            referrerPolicy="no-referrer"
            onError={() => setHeroLoaded(false)}
            className="absolute inset-0 w-full h-full object-cover opacity-55"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-slate-900 via-blue-950 to-slate-900" />
        )}
        <div
          className="absolute inset-0 bg-gradient-to-t from-slate-950/95 via-slate-900/55 to-slate-950/60"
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

        <div className="relative z-10 p-8 lg:p-12 max-w-2xl">
          <p className="text-xs font-medium text-blue-300 tracking-wide mb-3">
            {SCHOOL_MOTTO}
          </p>
          <h1 className="font-display text-3xl lg:text-4xl font-bold text-white tracking-tight leading-tight mb-4 [text-wrap:balance]">
            Unified School Administration &amp; Classroom Records Portal
          </h1>
          <p className="text-sm lg:text-base text-slate-200 leading-relaxed mb-8">
            Built for Excel Children School to manage Pre-Primary (1–3) and Primary (1–6) staff appointments, daily class attendance, section-specific assessments, school-wide performance analysis, and official term report cards.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-6 border-t border-white/15">
            <div>
              <div className="flex items-center gap-2 text-white font-display font-semibold text-sm mb-1">
                <ShieldCheck className="w-4 h-4 text-blue-300 shrink-0" />
                <span>Sole Administrator Portal</span>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                Register teaching staff with username and password, monitor student counts across Pre-Primary 1–3 and Primary 1–6, add Head Teacher remarks, and view school-wide analytics.
              </p>
            </div>
            <div>
              <div className="flex items-center gap-2 text-white font-display font-semibold text-sm mb-1">
                <BookOpenCheck className="w-4 h-4 text-blue-300 shrink-0" />
                <span>Class Teacher Workspace</span>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                Sign in with credentials issued by the Administrator to register pupils in your assigned class, record attendance and section grades, and export printable PDF report cards.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Right Authentication Column */}
      <div className="lg:col-span-5 flex items-center justify-center p-8 lg:p-14 bg-white">
        <div className="w-full max-w-md">
          <div className="mb-8">
            <p className="text-xs font-medium text-slate-500 mb-2">
              {SCHOOL_NAME} · Secure Access
            </p>
            <h2 className="font-display text-2xl font-bold text-slate-900 tracking-tight mb-2">
              Sign in to the School Portal
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Sign in with your username and password. Teachers cannot self-register; only the School Administrator registers teaching staff.
            </p>
          </div>

          {unregisteredUsername && (
            <div className="mb-6 p-4 border border-amber-300 bg-amber-50 rounded-lg">
              <div className="flex items-start gap-3">
                <AlertCircle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                <div className="text-sm">
                  <p className="font-semibold text-slate-900 mb-1">
                    Staff Registration Required
                  </p>
                  <p className="text-slate-700 leading-relaxed mb-3">
                    Signed in as <span className="font-mono text-xs font-semibold">@{unregisteredUsername}</span>. This username is not yet listed in the Excel Children School staff directory. Please ask the School Administrator to register your account and assign your class.
                  </p>
                  <button
                    type="button"
                    onClick={() => void signOutUser()}
                    className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Sign out &amp; switch account
                  </button>
                </div>
              </div>
            </div>
          )}

          {inactiveMessage && (
            <div className="mb-6 p-4 border border-red-300 bg-red-50 rounded-lg">
              <div className="flex items-start gap-3">
                <AlertCircle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
                <div className="text-sm">
                  <p className="font-semibold text-slate-900 mb-1">
                    Staff Account Suspended
                  </p>
                  <p className="text-slate-700 leading-relaxed mb-3">
                    {inactiveMessage}
                  </p>
                  <button
                    type="button"
                    onClick={() => void signOutUser()}
                    className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Sign out
                  </button>
                </div>
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="mb-5 p-3.5 border border-red-200 bg-red-50 rounded-lg flex items-start gap-2.5 text-sm text-red-800">
              <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {!unregisteredUsername && !inactiveMessage && (
            <div className="space-y-4">
              <form onSubmit={(e) => void handleSignIn(e)} className="space-y-4">
                <div>
                  <label
                    htmlFor="login-username"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Username
                  </label>
                  <input
                    id="login-username"
                    type="text"
                    required
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="e.g. grace.okafor"
                    className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
                  />
                </div>

                <div>
                  <label
                    htmlFor="login-password"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full pl-3.5 pr-10 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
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

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                >
                  <LogIn className="w-4 h-4 shrink-0" />
                  <span>{submitting ? 'Signing in...' : 'Sign In to Portal'}</span>
                </button>
              </form>

              {onOpenAdminSignup && (
                <button
                  type="button"
                  onClick={onOpenAdminSignup}
                  className="w-full flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
                >
                  <ShieldCheck className="w-4 h-4 text-slate-600 shrink-0" />
                  <span>Administrator Sign-Up (Single Admin Only)</span>
                </button>
              )}
            </div>
          )}

          <div className="mt-8 pt-6 border-t border-slate-200 space-y-3 text-xs text-slate-500">
            <div className="flex items-center justify-between gap-4">
              <span>Administrator Sign-Up</span>
              <span className="text-slate-700">Strictly One Sole Admin</span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span>Teacher Accounts</span>
              <span className="text-slate-700">Registered Only by Administrator</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
