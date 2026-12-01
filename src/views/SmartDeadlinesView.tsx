import React, { useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  Check,
  FileText,
  Quote,
  X,
} from 'lucide-react';
import { useMindgrove } from '../context/MindgroveContext';
import { formatShortDate } from '../lib/api';
import type { DeadlineSuggestion, TaskPriority } from '../types/mindgrove';

const SuggestionCard: React.FC<{
  suggestion: DeadlineSuggestion;
  onViewSource: (memoryId: string) => void;
  onResolve: (
    id: string,
    payload: {
      action: 'approve' | 'dismiss';
      title?: string;
      dueDate?: string | null;
      priority?: TaskPriority;
    }
  ) => Promise<void>;
}> = ({ suggestion, onViewSource, onResolve }) => {
  const initialDate = suggestion.dueDate
    ? new Date(suggestion.dueDate).toISOString().slice(0, 16)
    : '';
  const [title, setTitle] = useState(suggestion.title);
  const [dueLocal, setDueLocal] = useState(initialDate);
  const [priority, setPriority] = useState<TaskPriority>('High');
  const [busy, setBusy] = useState(false);

  const handleAction = async (action: 'approve' | 'dismiss') => {
    setBusy(true);
    try {
      const isoDate = dueLocal ? new Date(dueLocal).toISOString() : null;
      await onResolve(suggestion.id, {
        action,
        title,
        dueDate: isoDate,
        priority,
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mg-glass rounded-3xl p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-md border border-[#45DDF5]/35 bg-[#45DDF5]/12 px-2 py-0.5 font-semibold text-[#45DDF5]">
            {suggestion.confidence.toUpperCase()} CONFIDENCE
          </span>
          {suggestion.isAmbiguous && (
            <span className="inline-flex items-center gap-1 rounded-md border border-[#FFC66D]/40 bg-[#FFC66D]/12 px-2 py-0.5 font-medium text-[#FFC66D]">
              <AlertTriangle className="h-3 w-3" />
              Needs Confirmation
            </span>
          )}
          <span className="text-[#9185A5]">Detected phrase: "{suggestion.rawDateText}"</span>
        </div>
        <button
          type="button"
          onClick={() => onViewSource(suggestion.sourceMemoryId)}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#C084FC] hover:underline"
        >
          <FileText className="h-3.5 w-3.5" />
          {suggestion.sourceTitle}
        </button>
      </div>

      <div className="mt-3 flex items-start gap-2 rounded-xl border border-[#755B91]/25 bg-[#100B1C]/80 p-3 text-xs italic text-[#C4B8D8]">
        <Quote className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#C084FC]" />
        <span>"{suggestion.contextQuote}"</span>
      </div>

      {suggestion.ambiguityNote && (
        <p className="mt-2.5 text-xs text-[#FFC66D]">{suggestion.ambiguityNote}</p>
      )}

      <div className="mt-4 grid gap-3 sm:grid-cols-12">
        <div className="sm:col-span-6">
          <label className="mb-1 block text-[11px] font-medium text-[#9185A5]">
            Task / Event Title
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full rounded-xl border border-[#755B91]/40 bg-[#100B1C] px-3 py-2 text-xs text-[#F7F2FF] outline-none focus:border-[#45DDF5]"
          />
        </div>
        <div className="sm:col-span-4">
          <label className="mb-1 block text-[11px] font-medium text-[#9185A5]">
            Confirm Date & Time
          </label>
          <input
            type="datetime-local"
            value={dueLocal}
            onChange={(e) => setDueLocal(e.target.value)}
            className="w-full rounded-xl border border-[#755B91]/40 bg-[#100B1C] px-3 py-2 text-xs text-[#F7F2FF] outline-none focus:border-[#45DDF5]"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="mb-1 block text-[11px] font-medium text-[#9185A5]">
            Priority
          </label>
          <select
            value={priority}
            onChange={(e) => setPriority(e.target.value as TaskPriority)}
            className="w-full rounded-xl border border-[#755B91]/40 bg-[#100B1C] px-2.5 py-2 text-xs text-[#F7F2FF] outline-none focus:border-[#45DDF5]"
          >
            <option value="Critical">Critical</option>
            <option value="High">High</option>
            <option value="Medium">Medium</option>
            <option value="Low">Low</option>
          </select>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => handleAction('dismiss')}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#755B91]/40 bg-[#100B1C] px-3.5 py-2 text-xs font-medium text-[#C4B8D8] transition hover:border-[#FF5C7A]/45 hover:text-[#FF5C7A]"
        >
          <X className="h-3.5 w-3.5" />
          Dismiss
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => handleAction('approve')}
          className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#55D6A5] to-[#45DDF5] px-4 py-2 text-xs font-bold text-[#090611] transition hover:brightness-110 disabled:opacity-60"
        >
          <Check className="h-3.5 w-3.5" />
          Confirm & Add Task
        </button>
      </div>
    </div>
  );
};

export const SmartDeadlinesView: React.FC = () => {
  const { workspace, resolveDeadline, setViewingMemoryId, setRoute } = useMindgrove();
  const suggestions = workspace?.deadlineSuggestions || [];
  const pending = suggestions.filter((s) => s.status === 'pending');
  const resolved = suggestions.filter((s) => s.status !== 'pending');

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6 lg:p-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#F7F2FF] sm:text-3xl">
            Smart Deadline Detection
          </h1>
          <p className="mt-1 text-sm text-[#C4B8D8]">
            Review dates, submissions, and time-sensitive commitments detected inside your
            ingested memories before adding them to your Task Manager.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setRoute('task-manager')}
          className="rounded-xl border border-[#C084FC]/35 bg-[#211831] px-4 py-2 text-xs font-semibold text-[#C084FC] transition hover:border-[#45DDF5]/45 hover:text-[#45DDF5]"
        >
          Open Task Manager
        </button>
      </div>

      <section className="space-y-4">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#FFC66D]">
          <CalendarClock className="h-4 w-4" />
          Awaiting Your Confirmation ({pending.length})
        </div>

        {pending.length === 0 ? (
          <div className="mg-glass rounded-3xl p-8 text-center text-sm text-[#9185A5]">
            No pending deadline suggestions right now. When you upload PDFs, notes, or links
            containing dates, they will appear here for confirmation.
          </div>
        ) : (
          pending.map((item) => (
            <SuggestionCard
              key={item.id}
              suggestion={item}
              onViewSource={(id) => setViewingMemoryId(id)}
              onResolve={resolveDeadline}
            />
          ))
        )}
      </section>

      {resolved.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#9185A5]">
            Previously Reviewed ({resolved.length})
          </h2>
          <div className="space-y-2">
            {resolved.map((item) => (
              <div
                key={item.id}
                className="mg-glass flex flex-wrap items-center justify-between gap-2 rounded-2xl px-4 py-3 text-xs"
              >
                <div>
                  <span className="font-semibold text-[#F7F2FF]">{item.title}</span>
                  <span className="ml-2 text-[#9185A5]">· {item.sourceTitle}</span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-[#9185A5]">{formatShortDate(item.dueDate)}</span>
                  <span
                    className={`rounded-md px-2 py-0.5 font-semibold ${
                      item.status === 'approved'
                        ? 'bg-[#55D6A5]/15 text-[#55D6A5]'
                        : 'bg-[#755B91]/20 text-[#9185A5]'
                    }`}
                  >
                    {item.status === 'approved' ? 'Added to Tasks' : 'Dismissed'}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
