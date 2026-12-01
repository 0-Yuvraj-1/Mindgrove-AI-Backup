import React, { useState } from 'react';
import { ArrowRight, Info, Lock, Mail, Sparkles, User } from 'lucide-react';
import { MindgroveLogoHero } from '../components/MindgroveLogoHero';
import { useMindgrove } from '../context/MindgroveContext';

export const WelcomeView: React.FC = () => {
  const { login, register, geminiConfigured } = useMindgrove();
  const [mode, setMode] = useState<'register' | 'login'>('register');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [seedStarter, setSeedStarter] = useState(true);
  const [googleNotice, setGoogleNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login(email, password);
      } else {
        await register(name, email, password, seedStarter);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to authenticate.');
    } finally {
      setSubmitting(false);
    }
  };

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
            connected by real evidence, and searchable whenever you need it.
          </p>

          <div className="mt-6 w-full max-w-md lg:mx-0">
            <MindgroveLogoHero size="lg" showTaglineBadge />
          </div>
        </div>

        {/* Right Card — Sign In & Account Creation */}
        <div className="lg:col-span-6">
          <div className="mg-glass-elevated mx-auto w-full max-w-md rounded-3xl p-6 sm:p-8">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-xl font-bold text-[#F7F2FF]">
                  {mode === 'register' ? 'Plant Your Knowledge Grove' : 'Welcome Back'}
                </h2>
                <p className="mt-1 text-xs text-[#9185A5]">
                  {mode === 'register'
                    ? 'Create an isolated personal workspace for your memories & tasks.'
                    : 'Sign in to explore your living Mangrove Knowledge Tree.'}
                </p>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-1.5 rounded-xl border border-[#755B91]/30 bg-[#100B1C] p-1">
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError(null);
                }}
                className={`rounded-lg py-2 text-xs font-semibold transition ${
                  mode === 'register'
                    ? 'bg-[#7C3AED] text-[#F7F2FF] shadow-sm'
                    : 'text-[#9185A5] hover:text-[#F7F2FF]'
                }`}
              >
                Create Account
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className={`rounded-lg py-2 text-xs font-semibold transition ${
                  mode === 'login'
                    ? 'bg-[#7C3AED] text-[#F7F2FF] shadow-sm'
                    : 'text-[#9185A5] hover:text-[#F7F2FF]'
                }`}
              >
                Sign In
              </button>
            </div>

            {/* Google Sign-In button with honest status */}
            <div className="mt-5">
              <button
                type="button"
                onClick={() => setGoogleNotice((prev) => !prev)}
                className="flex w-full items-center justify-center gap-3 rounded-xl border border-[#755B91]/45 bg-[#171126] px-4 py-2.5 text-sm font-medium text-[#F7F2FF] transition hover:border-[#45DDF5]/45 hover:bg-[#211831]"
              >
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
                <span>Sign in with Google</span>
              </button>

              {googleNotice && (
                <div className="mt-2.5 flex items-start gap-2 rounded-xl border border-[#FFC66D]/35 bg-[#FFC66D]/10 p-3 text-xs leading-relaxed text-[#FFC66D]">
                  <Info className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    Google Sign-In requires Firebase Authentication, which was declined during setup.
                    Use your personal Mindgrove account below to enter your workspace securely.
                  </span>
                </div>
              )}
            </div>

            <div className="my-5 flex items-center gap-3">
              <div className="h-px flex-1 bg-[#755B91]/30" />
              <span className="text-[11px] uppercase tracking-wider text-[#9185A5]">
                Or with email
              </span>
              <div className="h-px flex-1 bg-[#755B91]/30" />
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'register' && (
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#C4B8D8]">
                    Full Name
                  </label>
                  <div className="relative">
                    <User className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#9185A5]" />
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Aarav Sharma"
                      className="w-full rounded-xl border border-[#755B91]/40 bg-[#100B1C] py-2.5 pr-4 pl-10 text-sm text-[#F7F2FF] placeholder-[#9185A5]/60 outline-none transition focus:border-[#45DDF5]"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#C4B8D8]">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#9185A5]" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@domain.com"
                    className="w-full rounded-xl border border-[#755B91]/40 bg-[#100B1C] py-2.5 pr-4 pl-10 text-sm text-[#F7F2FF] placeholder-[#9185A5]/60 outline-none transition focus:border-[#45DDF5]"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#C4B8D8]">
                  Password
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#9185A5]" />
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 8 characters"
                    className="w-full rounded-xl border border-[#755B91]/40 bg-[#100B1C] py-2.5 pr-4 pl-10 text-sm text-[#F7F2FF] placeholder-[#9185A5]/60 outline-none transition focus:border-[#45DDF5]"
                  />
                </div>
              </div>

              {mode === 'register' && (
                <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[#755B91]/25 bg-[#100B1C]/70 p-3 text-xs text-[#C4B8D8]">
                  <input
                    type="checkbox"
                    checked={seedStarter}
                    onChange={(e) => setSeedStarter(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-[#755B91] accent-[#A855F7]"
                  />
                  <span>
                    Pre-seed 4 interconnected starter memories so you can explore the Living
                    Mangrove Tree immediately (you can delete them anytime).
                  </span>
                </label>
              )}

              {error && (
                <div className="rounded-xl border border-[#FF5C7A]/40 bg-[#FF5C7A]/12 px-3.5 py-2.5 text-xs text-[#FF5C7A]">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#7C3AED] to-[#A855F7] px-4 py-3 text-sm font-semibold text-[#F7F2FF] shadow-[0_0_24px_rgba(168,85,247,0.35)] transition hover:brightness-110 disabled:opacity-60"
              >
                <span>
                  {submitting
                    ? mode === 'register'
                      ? 'Initializing Knowledge Grove...'
                      : 'Signing In...'
                    : mode === 'register'
                      ? 'Create Mindgrove Account'
                      : 'Enter Knowledge Workspace'}
                </span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>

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
