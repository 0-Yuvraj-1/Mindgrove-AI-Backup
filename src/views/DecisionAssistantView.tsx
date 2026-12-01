import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Plus,
  Scale,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useMindgrove } from '../context/MindgroveContext';
import { formatShortDate } from '../lib/api';

export const DecisionAssistantView: React.FC = () => {
  const { workspace, analyzeDecision, deleteDecision, requestConfirm } = useMindgrove();

  const [title, setTitle] = useState('');
  const [context, setContext] = useState('');
  const [prioritiesText, setPrioritiesText] = useState('Speed to execute, Long-term reliability, Low cost');
  const [options, setOptions] = useState(['', '']);
  const [useMemories, setUseMemories] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const decisions = workspace?.decisions || [];

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleanOptions = options.map((o) => o.trim()).filter(Boolean);
    if (cleanOptions.length < 2) {
      setError('Please enter at least two options to compare.');
      return;
    }
    const priorities = prioritiesText
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);

    setBusy(true);
    try {
      await analyzeDecision({
        title: title.trim(),
        context: context.trim(),
        priorities,
        options: cleanOptions,
        useMemories,
      });
      setTitle('');
      setContext('');
      setOptions(['', '']);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Decision analysis failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6 lg:p-8">
      <div>
        <h1 className="text-2xl font-bold text-[#F7F2FF] sm:text-3xl">Decision Assistant</h1>
        <p className="mt-1 text-sm text-[#C4B8D8]">
          Compare competing choices against your personal priorities and stored Mindgrove memories
          with transparent pros, cons, rationale, and uncertainty notes.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <form onSubmit={handleAnalyze} className="mg-glass space-y-4 rounded-3xl p-6 lg:col-span-5">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#45DDF5]">
            <Scale className="h-4 w-4" />
            New Decision Matrix
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#C4B8D8]">
              Decision Question
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Which research direction should I prioritize this semester?"
              className="w-full rounded-xl border border-[#755B91]/40 bg-[#100B1C] px-3.5 py-2 text-sm text-[#F7F2FF] placeholder-[#9185A5]/60 outline-none focus:border-[#45DDF5]"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#C4B8D8]">
              Context & Constraints
            </label>
            <textarea
              rows={3}
              value={context}
              onChange={(e) => setContext(e.target.value)}
              placeholder="Share timeline, budget, team skills, or constraints..."
              className="w-full rounded-xl border border-[#755B91]/40 bg-[#100B1C] p-3 text-sm text-[#F7F2FF] placeholder-[#9185A5]/60 outline-none focus:border-[#45DDF5]"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#C4B8D8]">
              Your Priorities (comma-separated)
            </label>
            <input
              type="text"
              value={prioritiesText}
              onChange={(e) => setPrioritiesText(e.target.value)}
              className="w-full rounded-xl border border-[#755B91]/40 bg-[#100B1C] px-3.5 py-2 text-sm text-[#F7F2FF] outline-none focus:border-[#45DDF5]"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-[#C4B8D8]">Options (2–6)</label>
              {options.length < 6 && (
                <button
                  type="button"
                  onClick={() => setOptions((prev) => [...prev, ''])}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#45DDF5] hover:underline"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Option
                </button>
              )}
            </div>
            {options.map((opt, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <input
                  type="text"
                  required={idx < 2}
                  value={opt}
                  onChange={(e) =>
                    setOptions((prev) => prev.map((item, i) => (i === idx ? e.target.value : item)))
                  }
                  placeholder={`Option ${idx + 1}`}
                  className="flex-1 rounded-xl border border-[#755B91]/40 bg-[#100B1C] px-3.5 py-2 text-sm text-[#F7F2FF] placeholder-[#9185A5]/60 outline-none focus:border-[#45DDF5]"
                />
                {options.length > 2 && (
                  <button
                    type="button"
                    onClick={() => setOptions((prev) => prev.filter((_, i) => i !== idx))}
                    className="rounded-lg p-1.5 text-[#9185A5] hover:text-[#FF5C7A]"
                    aria-label="Remove option"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-[#755B91]/30 bg-[#100B1C]/70 p-3 text-xs text-[#C4B8D8]">
            <input
              type="checkbox"
              checked={useMemories}
              onChange={(e) => setUseMemories(e.target.checked)}
              className="h-4 w-4 accent-[#A855F7]"
            />
            <span>Retrieve relevant Mindgrove memories as extra context</span>
          </label>

          {error && (
            <div className="rounded-xl border border-[#FF5C7A]/40 bg-[#FF5C7A]/12 px-3.5 py-2.5 text-xs text-[#FF5C7A]">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#7C3AED] to-[#A855F7] px-4 py-3 text-sm font-semibold text-[#F7F2FF] transition hover:brightness-110 disabled:opacity-60"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            <span>{busy ? 'Evaluating Trade-offs...' : 'Analyze Options with Gemini'}</span>
          </button>
        </form>

        {/* Saved Decision Analyses */}
        <div className="space-y-4 lg:col-span-7">
          {decisions.length === 0 ? (
            <div className="mg-glass rounded-3xl p-10 text-center text-sm text-[#9185A5]">
              No evaluated decisions yet. Describe a choice on the left to compare pros, cons,
              alignment scores, and uncertainties.
            </div>
          ) : (
            decisions.map((decision) => (
              <article key={decision.id} className="mg-glass space-y-4 rounded-3xl p-6">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span className="text-[11px] text-[#9185A5]">
                      {formatShortDate(decision.createdAt)}
                    </span>
                    <h2 className="mt-0.5 text-lg font-bold text-[#F7F2FF]">{decision.title}</h2>
                    {decision.usedMemoryTitles.length > 0 && (
                      <p className="mt-1 text-xs text-[#45DDF5]">
                        Grounded in memories: {decision.usedMemoryTitles.join(', ')}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      requestConfirm({
                        title: 'Delete decision record?',
                        description: `Delete the evaluation for "${decision.title}"?`,
                        confirmLabel: 'Delete',
                        danger: true,
                        onConfirm: () => deleteDecision(decision.id),
                      })
                    }
                    className="rounded-lg p-1.5 text-[#9185A5] hover:text-[#FF5C7A]"
                    aria-label={`Delete ${decision.title}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>

                <div className="rounded-2xl border border-[#55D6A5]/35 bg-[#55D6A5]/10 p-4">
                  <div className="text-xs font-semibold uppercase tracking-wider text-[#55D6A5]">
                    Recommended Option: {decision.recommendedOption}
                  </div>
                  <p className="mt-1.5 text-sm leading-relaxed text-[#F7F2FF]">
                    {decision.rationale}
                  </p>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  {decision.optionBreakdown.map((item) => (
                    <div
                      key={item.option}
                      className="rounded-2xl border border-[#755B91]/30 bg-[#100B1C]/80 p-4"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-sm font-bold text-[#F7F2FF]">{item.option}</h3>
                        <span className="rounded-md bg-[#211831] px-2 py-0.5 text-xs font-semibold tabular-nums text-[#45DDF5]">
                          {Math.round(item.score)}/100
                        </span>
                      </div>
                      <ul className="mt-2.5 space-y-1 text-xs text-[#55D6A5]">
                        {item.pros.map((pro, i) => (
                          <li key={i} className="flex items-start gap-1.5">
                            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                            <span>{pro}</span>
                          </li>
                        ))}
                      </ul>
                      <ul className="mt-2 space-y-1 text-xs text-[#FF5C7A]">
                        {item.cons.map((con, i) => (
                          <li key={i} className="flex items-start gap-1.5">
                            <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                            <span>{con}</span>
                          </li>
                        ))}
                      </ul>
                      <p className="mt-2 text-[11px] text-[#9185A5]">Risk: {item.riskNote}</p>
                    </div>
                  ))}
                </div>

                {decision.uncertaintiesAndTradeoffs.length > 0 && (
                  <div className="rounded-2xl border border-[#FFC66D]/30 bg-[#FFC66D]/8 p-3.5">
                    <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-[#FFC66D]">
                      <AlertCircle className="h-3.5 w-3.5" />
                      Uncertainties & Key Trade-offs
                    </div>
                    <ul className="list-disc space-y-1 pl-5 text-xs text-[#C4B8D8]">
                      {decision.uncertaintiesAndTradeoffs.map((note, idx) => (
                        <li key={idx}>{note}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </article>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
