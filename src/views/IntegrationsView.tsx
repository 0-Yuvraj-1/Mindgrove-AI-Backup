import React from 'react';
import { Calendar, CheckCircle2, Info, Lock, Mail, ShieldCheck } from 'lucide-react';
import { useMindgrove } from '../context/MindgroveContext';

export const IntegrationsView: React.FC = () => {
  const { user, firebaseUser } = useMindgrove();
  const isSignedIn = Boolean(firebaseUser && user);
  const isGoogleSignedIn = Boolean(
    firebaseUser?.providerData?.some((p) => p.providerId === 'google.com')
  );

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6 lg:p-8">
      <div>
        <h1 className="text-2xl font-bold text-[#F7F2FF] sm:text-3xl">Google Connections</h1>
        <p className="mt-1 text-sm text-[#C4B8D8]">
          Connect Google services separately with least-privilege permissions and explicit approval
          before saving or modifying anything.
        </p>
      </div>

      <div className="mg-glass-elevated flex items-start gap-3 rounded-2xl border border-[#45DDF5]/30 bg-[#45DDF5]/8 p-4">
        <Info className="mt-0.5 h-5 w-5 shrink-0 text-[#45DDF5]" />
        <div className="text-xs leading-relaxed text-[#C4B8D8]">
          <strong className="text-[#F7F2FF]">
            Firebase Authentication is separate from Google Workspace APIs.
          </strong>{' '}
          Signing in with Google or Email &amp; Password authenticates your Mindgrove Cloud identity
          and isolates your Firestore &amp; Storage workspace—it does{' '}
          <strong className="text-[#F7F2FF]">not</strong> grant Gmail or Google Calendar permissions.
          Workspace integrations remain <strong className="text-[#FFC66D]">Not Connected</strong>{' '}
          until explicitly authorized.
        </div>
      </div>

      <div className="grid gap-5 md:grid-cols-3">
        {/* Account Identity */}
        <div className="mg-glass flex flex-col justify-between rounded-3xl p-6">
          <div>
            <div className="flex items-center justify-between">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-[#755B91]/35 bg-[#100B1C]">
                <ShieldCheck className="h-5 w-5 text-[#45DDF5]" />
              </div>
              {isSignedIn ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-[#55D6A5]/40 bg-[#55D6A5]/15 px-2.5 py-1 text-[11px] font-medium text-[#55D6A5]">
                  <CheckCircle2 className="h-3 w-3" />
                  Connected
                </span>
              ) : (
                <span className="rounded-full border border-[#755B91]/40 bg-[#100B1C] px-2.5 py-1 text-[11px] font-medium text-[#9185A5]">
                  Not Connected
                </span>
              )}
            </div>
            <h2 className="mt-4 text-lg font-bold text-[#F7F2FF]">
              {isGoogleSignedIn ? 'Google Sign-In' : 'Mindgrove Account'}
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-[#C4B8D8]">
              Identity authentication via Firebase Auth (
              {isGoogleSignedIn ? 'Google provider' : 'Email & Password'}) for cross-device Cloud
              Firestore &amp; Storage sync.
            </p>
          </div>
          <div className="mt-5 rounded-xl border border-[#755B91]/25 bg-[#100B1C]/80 p-3 text-[11px] text-[#C4B8D8]">
            {isSignedIn ? (
              <span>
                Signed in as <strong className="text-[#F7F2FF]">{user?.email}</strong>
              </span>
            ) : (
              <span className="text-[#9185A5]">Sign in on the Welcome screen.</span>
            )}
          </div>
        </div>

        {/* Gmail — Separate Integration */}
        <div className="mg-glass flex flex-col justify-between rounded-3xl p-6">
          <div>
            <div className="flex items-center justify-between">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-[#755B91]/35 bg-[#100B1C]">
                <Mail className="h-5 w-5 text-[#E879F9]" />
              </div>
              <span className="rounded-full border border-[#755B91]/40 bg-[#100B1C] px-2.5 py-1 text-[11px] font-medium text-[#9185A5]">
                Not Connected
              </span>
            </div>
            <h2 className="mt-4 text-lg font-bold text-[#F7F2FF]">Gmail</h2>
            <p className="mt-1.5 text-xs leading-relaxed text-[#C4B8D8]">
              Separate read-only permission (<code className="text-[#C084FC]">gmail.readonly</code>)
              to analyze selected threads for summaries and deadline suggestions.
            </p>
          </div>
          <div className="mt-5 flex items-center gap-2 rounded-xl border border-[#755B91]/25 bg-[#100B1C]/80 p-3 text-[11px] text-[#9185A5]">
            <Lock className="h-3.5 w-3.5 shrink-0 text-[#9185A5]" />
            <span>
              Requires separate Google Workspace OAuth authorization. Never requested during basic
              Google Sign-In.
            </span>
          </div>
        </div>

        {/* Google Calendar — Separate Integration */}
        <div className="mg-glass flex flex-col justify-between rounded-3xl p-6">
          <div>
            <div className="flex items-center justify-between">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-[#755B91]/35 bg-[#100B1C]">
                <Calendar className="h-5 w-5 text-[#4F8CFF]" />
              </div>
              <span className="rounded-full border border-[#755B91]/40 bg-[#100B1C] px-2.5 py-1 text-[11px] font-medium text-[#9185A5]">
                Not Connected
              </span>
            </div>
            <h2 className="mt-4 text-lg font-bold text-[#F7F2FF]">Google Calendar</h2>
            <p className="mt-1.5 text-xs leading-relaxed text-[#C4B8D8]">
              Separate read-only permission (<code className="text-[#C084FC]">calendar.readonly</code>)
              to bring schedule context into your Mangrove Tree and Smart Deadlines.
            </p>
          </div>
          <div className="mt-5 flex items-center gap-2 rounded-xl border border-[#755B91]/25 bg-[#100B1C]/80 p-3 text-[11px] text-[#9185A5]">
            <Lock className="h-3.5 w-3.5 shrink-0 text-[#9185A5]" />
            <span>
              Requires separate Google Workspace OAuth authorization. Event edits always require
              confirmation.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
