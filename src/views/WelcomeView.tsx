import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Cloud,
  Database,
  Eye,
  EyeOff,
  Loader2,
  Mail,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { MindgroveLogoHero } from '../components/MindgroveLogoHero';
import { useMindgrove } from '../context/MindgroveContext';

type AuthMode = 'signin' | 'register' | 'forgot';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const WelcomeView: React.FC = () => {
  const {
    loginWithGoogle,
    loginWithEmail,
    registerWithEmail,
    resetPassword,
    authError,
    geminiConfigured,
  } = useMindgrove();

  const [authMode, setAuthMode] = useState<AuthMode>('signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [emailSubmitting, setEmailSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [resetNotice, setResetNotice] = useState<string | null>(null);

  const anySubmitting = googleSubmitting || emailSubmitting;

  const switchMode = (nextMode: AuthMode) => {
    if (anySubmitting) return;
    setAuthMode(nextMode);
    setLocalError(null);
    setResetNotice(null);
  };

  const handleGoogleSignIn = async () => {
    setLocalError(null);
    setResetNotice(null);
    setGoogleSubmitting(true);
    try {
      await loginWithGoogle();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to sign in with Google.');
    } finally {
      setGoogleSubmitting(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setResetNotice(null);

    const trimmedEmail = email.trim();
    if (!EMAIL_REGEX.test(trimmedEmail)) {
      setLocalError('Please enter a valid email address.');
      return;
    }

    if (authMode === 'forgot') {
      setEmailSubmitting(true);
      try {
        await resetPassword(trimmedEmail);
        setResetNotice(
          `Password reset email sent to ${trimmedEmail}. Check your inbox (and spam folder) to set a new password.`
        );
      } catch (err) {
        setLocalError(
          err instanceof Error ? err.message : 'Unable to send password reset email.'
        );
      } finally {
        setEmailSubmitting(false);
      }
      return;
    }

    if (authMode === 'register') {
      if (fullName.trim().length < 2) {
        setLocalError('Please enter your full name (at least 2 characters).');
        return;
      }
      if (password.length < 8) {
        setLocalError('Password must be at least 8 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setLocalError('Passwords do not match.');
        return;
      }

      setEmailSubmitting(true);
      try {
        await registerWithEmail(fullName.trim(), trimmedEmail, password);
      } catch (err) {
        setLocalError(err instanceof Error ? err.message : 'Unable to create your account.');
      } finally {
        setEmailSubmitting(false);
      }
      return;
    }

    if (!password) {
      setLocalError('Please enter your password.');
      return;
    }

    setEmailSubmitting(true);
    try {
      await loginWithEmail(trimmedEmail, password);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setEmailSubmitting(false);
    }
  };

  const displayError = localError || authError;

  return (
    <div className="relative flex min-h-screen w-full items-center justify-center overflow-hidden bg-[#090611] px-4 py-10 sm:px-8">
      {/* Controlled atmospheric violet & cyan glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-40 left-1/4 h-[480px] w-[480px] rounded-full opacity-35 blur-[130px]"
        style={{ background: 'radial-gradient(circle, #7C3AED 0%, transparent 70%)' }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-36 right-1/5 h-[420px] w-[420px] rounded-full opacity-25 blur-[130px]"
        style={{ background: 'radial-gradient(circle, #45DDF5 0%, transparent 70%)' }}
      />

      <div className="relative z-10 grid w-full max-w-6xl items-center gap-10 lg:grid-cols-12">
        {/* Left Hero — Official Animated Mindgrove Brain-Tree Logo */}
        <div className="flex flex-col items-center text-center lg:col-span-6 lg:items-start lg:text-left">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#C084FC]/25 bg-[#211831]/70 px-3.5 py-1.5 text-xs font-medium text-[#C4B8D8]">
            <Sparkles className="h-3.5 w-3.5 text-[#45DDF5]" />
            Personal Second Brain & Living Knowledge Network
          </div>

          <h1 className="mt-5 font-['Space_Grotesk'] text-4xl font-bold tracking-tight text-[#F7F2FF] sm:text-5xl">
            Mindgrove
          </h1>
          <p className="mt-2 text-lg font-medium text-[#C084FC]">
            Where thoughts take root and knowledge grows.
          </p>
          <p className="mt-4 max-w-xl text-sm leading-relaxed text-[#C4B8D8]">
            Feed Mindgrove documents, screenshots, notes, web articles, and lectures. Every piece
            of information roots itself inside your living mangrove tree—automatically summarized,
            connected by real evidence, and synced privately in your cloud workspace.
          </p>

          <div className="mt-6 w-full max-w-md lg:mx-0">
            <MindgroveLogoHero size="lg" showTaglineBadge />
          </div>
        </div>

        {/* Right Card — Google & Email/Password Sign-In */}
        <div className="lg:col-span-6">
          <div className="mg-glass-elevated mx-auto w-full max-w-md rounded-3xl p-6 sm:p-8">
            <div>
              <h2 className="text-xl font-bold text-[#F7F2FF]">Enter Your Knowledge Grove</h2>
              <p className="mt-1 text-xs leading-relaxed text-[#9185A5]">
                Continue with Google or sign in with any email address and password to access your
                private Knowledge Tree, Memories, Tasks, and Cloud Storage.
              </p>
            </div>

            <div className="mt-5 space-y-4">
              {/* Option A: Continue with Google */}
              <button
                type="button"
                disabled={anySubmitting}
                onClick={handleGoogleSignIn}
                className="flex w-full items-center justify-center gap-3 rounded-xl bg-gradient-to-r from-[#7C3AED] to-[#A855F7] px-4 py-3 text-sm font-semibold text-[#F7F2FF] shadow-[0_0_24px_rgba(168,85,247,0.35)] transition hover:brightness-110 disabled:opacity-60"
              >
                {googleSubmitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <svg viewBox="0 0 48 48" className="h-4 w-4 shrink-0" aria-hidden="true">
                    <path
                      fill="#EA4335"
                      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                    />
                    <path
                      fill="#34A853"
                      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                    />
                  </svg>
                )}
                <span>{googleSubmitting ? 'Connecting with Google...' : 'Continue with Google'}</span>
                {!googleSubmitting && <ArrowRight className="h-4 w-4" />}
              </button>

              {/* Divider */}
              <div className="relative flex items-center py-0.5">
                <div className="flex-grow border-t border-[#755B91]/30" />
                <span className="mx-3 text-[11px] font-medium uppercase tracking-wider text-[#9185A5]">
                  or with email &amp; password
                </span>
                <div className="flex-grow border-t border-[#755B91]/30" />
              </div>

              {/* Option B: Email & Password Auth Tabs / Forgot Password */}
              {authMode !== 'forgot' ? (
                <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-[#755B91]/30 bg-[#100B1C] p-1">
                  <button
                    type="button"
                    disabled={anySubmitting}
                    onClick={() => switchMode('signin')}
                    className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                      authMode === 'signin'
                        ? 'bg-[#211831] text-[#F7F2FF] shadow-sm'
                        : 'text-[#9185A5] hover:text-[#C4B8D8]'
                    }`}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    disabled={anySubmitting}
                    onClick={() => switchMode('register')}
                    className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                      authMode === 'register'
                        ? 'bg-[#211831] text-[#F7F2FF] shadow-sm'
                        : 'text-[#9185A5] hover:text-[#C4B8D8]'
                    }`}
                  >
                    Create Account
                  </button>
                </div>
              ) : (
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#F7F2FF]">Reset your password</span>
                  <button
                    type="button"
                    disabled={anySubmitting}
                    onClick={() => switchMode('signin')}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#45DDF5] hover:underline"
                  >
                    <ArrowLeft className="h-3 w-3" />
                    Back to Sign In
                  </button>
                </div>
              )}

              <form onSubmit={handleEmailSubmit} noValidate className="space-y-3">
                {authMode === 'register' && (
                  <div>
                    <label
                      htmlFor="mg-auth-name"
                      className="mb-1 block text-xs font-medium text-[#C4B8D8]"
                    >
                      Full Name
                    </label>
                    <input
                      id="mg-auth-name"
                      type="text"
                      autoComplete="name"
                      disabled={anySubmitting}
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Alex Rivera"
                      className="w-full rounded-xl border border-[#755B91]/40 bg-[#100B1C] px-3.5 py-2.5 text-sm text-[#F7F2FF] placeholder-[#9185A5]/60 outline-none transition focus:border-[#45DDF5]"
                    />
                  </div>
                )}

                <div>
                  <label
                    htmlFor="mg-auth-email"
                    className="mb-1 block text-xs font-medium text-[#C4B8D8]"
                  >
                    Email Address
                  </label>
                  <input
                    id="mg-auth-email"
                    type="email"
                    autoComplete="email"
                    disabled={anySubmitting}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@domain.com"
                    className="w-full rounded-xl border border-[#755B91]/40 bg-[#100B1C] px-3.5 py-2.5 text-sm text-[#F7F2FF] placeholder-[#9185A5]/60 outline-none transition focus:border-[#45DDF5]"
                  />
                </div>

                {authMode !== 'forgot' && (
                  <div>
                    <div className="mb-1 flex items-center justify-between">
                      <label
                        htmlFor="mg-auth-password"
                        className="text-xs font-medium text-[#C4B8D8]"
                      >
                        Password
                      </label>
                      {authMode === 'signin' && (
                        <button
                          type="button"
                          disabled={anySubmitting}
                          onClick={() => switchMode('forgot')}
                          className="text-[11px] font-medium text-[#45DDF5] hover:underline"
                        >
                          Forgot password?
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <input
                        id="mg-auth-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete={authMode === 'register' ? 'new-password' : 'current-password'}
                        disabled={anySubmitting}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={
                          authMode === 'register' ? 'At least 8 characters' : 'Enter your password'
                        }
                        className="w-full rounded-xl border border-[#755B91]/40 bg-[#100B1C] py-2.5 pr-10 pl-3.5 text-sm text-[#F7F2FF] placeholder-[#9185A5]/60 outline-none transition focus:border-[#45DDF5]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-1 text-[#9185A5] transition hover:text-[#F7F2FF]"
                      >
                        {showPassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>
                )}

                {authMode === 'register' && (
                  <div>
                    <label
                      htmlFor="mg-auth-confirm-password"
                      className="mb-1 block text-xs font-medium text-[#C4B8D8]"
                    >
                      Confirm Password
                    </label>
                    <div className="relative">
                      <input
                        id="mg-auth-confirm-password"
                        type={showConfirmPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        disabled={anySubmitting}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Re-enter your password"
                        className="w-full rounded-xl border border-[#755B91]/40 bg-[#100B1C] py-2.5 pr-10 pl-3.5 text-sm text-[#F7F2FF] placeholder-[#9185A5]/60 outline-none transition focus:border-[#45DDF5]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPassword((prev) => !prev)}
                        aria-label={
                          showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'
                        }
                        className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-1 text-[#9185A5] transition hover:text-[#F7F2FF]"
                      >
                        {showConfirmPassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>
                )}

                {displayError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-[#FF5C7A]/40 bg-[#FF5C7A]/12 px-3.5 py-2.5 text-xs text-[#FF5C7A]"
                  >
                    {displayError}
                  </div>
                )}

                {resetNotice && (
                  <div
                    role="status"
                    className="flex items-start gap-2 rounded-xl border border-[#55D6A5]/40 bg-[#55D6A5]/12 px-3.5 py-2.5 text-xs text-[#55D6A5]"
                  >
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{resetNotice}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={anySubmitting}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#45DDF5]/40 bg-[#171126] px-4 py-2.5 text-sm font-semibold text-[#F7F2FF] transition hover:border-[#45DDF5] hover:bg-[#211831] disabled:opacity-60"
                >
                  {emailSubmitting ? (
                    <Loader2 className="h-4 w-4 animate-spin text-[#45DDF5]" />
                  ) : (
                    <Mail className="h-4 w-4 text-[#45DDF5]" />
                  )}
                  <span>
                    {emailSubmitting
                      ? authMode === 'register'
                        ? 'Creating account...'
                        : authMode === 'forgot'
                          ? 'Sending reset email...'
                          : 'Signing in...'
                      : authMode === 'register'
                        ? 'Create Account'
                        : authMode === 'forgot'
                          ? 'Send Reset Link'
                          : 'Sign In with Email'}
                  </span>
                </button>
              </form>
            </div>

            <div className="mt-6 space-y-2.5 border-t border-[#755B91]/25 pt-5 text-xs text-[#C4B8D8]">
              <div className="flex items-start gap-2.5 rounded-xl border border-[#755B91]/25 bg-[#100B1C]/75 p-3">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#55D6A5]" />
                <span>
                  <strong className="text-[#F7F2FF]">Private identity only:</strong> Sign in with
                  Google or any email address—Mindgrove never requests Gmail, Calendar, or Drive
                  permissions during sign-in.
                </span>
              </div>
              <div className="flex items-start gap-2.5 rounded-xl border border-[#755B91]/25 bg-[#100B1C]/75 p-3">
                <Database className="mt-0.5 h-4 w-4 shrink-0 text-[#45DDF5]" />
                <span>
                  <strong className="text-[#F7F2FF]">Cloud Firestore & Storage:</strong> Nodes,
                  relationships, tasks, and uploaded files sync securely to your isolated account.
                </span>
              </div>
              <div className="flex items-start gap-2.5 rounded-xl border border-[#755B91]/25 bg-[#100B1C]/75 p-3">
                <Cloud className="mt-0.5 h-4 w-4 shrink-0 text-[#C084FC]" />
                <span>
                  Previously used a local Mindgrove account? You can import your local data safely in{' '}
                  <strong>Settings &gt; Legacy Migration</strong> after signing in.
                </span>
              </div>
            </div>

            {!geminiConfigured && (
              <div className="mt-4 rounded-xl border border-[#FFC66D]/30 bg-[#FFC66D]/10 px-3 py-2 text-[11px] text-[#FFC66D]">
                Note: Server-side <code className="font-mono">GEMINI_API_KEY</code> is not set in{' '}
                <strong>Settings &gt; Secrets</strong> yet; AI ingestion &amp; semantic Q&amp;A will
                prompt for it until configured.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
