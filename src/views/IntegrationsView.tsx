import React from 'react';
import { Calendar, Info, Lock, Mail, ShieldCheck } from 'lucide-react';

export const IntegrationsView: React.FC = () => {
  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6 lg:p-8">
      <div>
        <h1 className="text-2xl font-bold text-[#F7F2FF] sm:text-3xl">Google Connections</h1>
        <p className="mt-1 text-sm text-[#C4B8D8]">
          Connect Google services separately with least-privilege permissions and explicit approval
          before saving or modifying anything.
        </p>
      </div>

      <div className="mg-glass-elevated flex items-start gap-3 rounded-2xl border border-[#FFC66D]/35 bg-[#FFC66D]/8 p-4">
        <Info className="mt-0.5 h-5 w-5 shrink-0 text-[#FFC66D]" />
        <div className="text-xs leading-relaxed text-[#C4B8D8]">
          <strong className="text-[#F7F2FF]">Firebase &amp; Google OAuth setup was declined.</strong>{' '}
          Because Google project provisioning was skipped, Google Sign-In, Gmail, and Google
          Calendar are currently <strong className="text-[#FFC66D]">Not Connected</strong>. Mindgrove
          never simulates external connections or displays fake inbox/calendar data. All core AI
          Memory, Mangrove Knowledge Tree, Semantic RAG Search, Smart Deadlines, Task Manager, and
          Decision Assistant features remain fully active locally.
        </div>
      </div>

      <div className="grid gap-5 md:grid-cols-3">
        {/* Google Sign-In Identity */}
        <div className="mg-glass flex flex-col justify-between rounded-3xl p-6">
          <div>
            <div className="flex items-center justify-between">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-[#755B91]/35 bg-[#100B1C]">
                <ShieldCheck className="h-5 w-5 text-[#45DDF5]" />
              </div>
              <span className="rounded-full border border-[#755B91]/40 bg-[#100B1C] px-2.5 py-1 text-[11px] font-medium text-[#9185A5]">
                Not Connected
              </span>
            </div>
            <h2 className="mt-4 text-lg font-bold text-[#F7F2FF]">Google Sign-In</h2>
            <p className="mt-1.5 text-xs leading-relaxed text-[#C4B8D8]">
              Identity authentication via Firebase Auth for cross-device cloud access.
            </p>
          </div>
          <div className="mt-5 rounded-xl border border-[#755B91]/25 bg-[#100B1C]/80 p-3 text-[11px] text-[#9185A5]">
            Active session uses local account authentication instead.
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
            <span>Requires Google Workspace OAuth authorization. Never sends or deletes mail automatically.</span>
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
            <span>Requires Google Workspace OAuth authorization. Event edits always require confirmation.</span>
          </div>
        </div>
      </div>
    </div>
  );
};
