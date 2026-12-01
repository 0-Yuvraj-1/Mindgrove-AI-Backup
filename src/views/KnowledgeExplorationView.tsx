import React, { useState } from 'react';
import {
  AlertCircle,
  Compass,
  FileText,
  GitBranch,
  Loader2,
  Search,
  Sparkles,
} from 'lucide-react';
import { useMindgrove } from '../context/MindgroveContext';
import { formatShortDate } from '../lib/api';

export const KnowledgeExplorationView: React.FC = () => {
  const {
    workspace,
    lastSearchResult,
    runSearch,
    setViewingMemoryId,
    focusMemoryOnTree,
  } = useMindgrove();

  const [query, setQuery] = useState(lastSearchResult?.query || '');
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    setError(null);
    setSearching(true);
    try {
      await runSearch(query.trim());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Semantic search failed.');
    } finally {
      setSearching(false);
    }
  };

  const suggestedPrompts = [
    'What deadlines or milestones did Dr. Maya Lin mention?',
    'Summarize how Mindgrove handles semantic memory and citations',
    'What tasks or project deliverables are currently open?',
  ];

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6 lg:p-8">
      <div>
        <h1 className="text-2xl font-bold text-[#F7F2FF] sm:text-3xl">
          Knowledge Exploration
        </h1>
        <p className="mt-1 text-sm text-[#C4B8D8]">
          Ask natural-language questions across your personal memories. Mindgrove retrieves
          semantic matches via vector embeddings and cites exact stored sources without guessing.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="mg-glass-cyan rounded-3xl p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-[#45DDF5]" />
            <input
              type="text"
              required
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Ask anything about your documents, notes, people, or past ideas..."
              className="w-full rounded-2xl border border-[#755B91]/40 bg-[#090611]/90 py-3 pr-4 pl-11 text-sm text-[#F7F2FF] placeholder-[#9185A5] outline-none focus:border-[#45DDF5]"
            />
          </div>
          <button
            type="submit"
            disabled={searching}
            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#7C3AED] to-[#A855F7] px-6 py-3 text-sm font-semibold text-[#F7F2FF] shadow-[0_0_24px_rgba(168,85,247,0.3)] transition hover:brightness-110 disabled:opacity-60"
          >
            {searching ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Sparkles className="h-4 w-4" />
            )}
            <span>{searching ? 'Retrieving...' : 'Ask Mindgrove'}</span>
          </button>
        </div>

        {(workspace?.memories.length || 0) > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-[11px] text-[#9185A5]">Try:</span>
            {suggestedPrompts.map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => setQuery(prompt)}
                className="rounded-lg border border-[#755B91]/30 bg-[#100B1C] px-2.5 py-1 text-[11px] text-[#C4B8D8] transition hover:border-[#45DDF5]/45 hover:text-[#45DDF5]"
              >
                {prompt}
              </button>
            ))}
          </div>
        )}
      </form>

      {error && (
        <div className="rounded-2xl border border-[#FF5C7A]/40 bg-[#FF5C7A]/12 p-4 text-sm text-[#FF5C7A]">
          {error}
        </div>
      )}

      {lastSearchResult && (
        <div className="space-y-6">
          {/* Grounded AI Synthesis */}
          <div
            className={`mg-glass rounded-3xl border p-6 ${
              lastSearchResult.found
                ? 'border-[#45DDF5]/35'
                : 'border-[#FFC66D]/35'
            }`}
          >
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider">
              {lastSearchResult.found ? (
                <>
                  <Compass className="h-4 w-4 text-[#45DDF5]" />
                  <span className="text-[#45DDF5]">Grounded Synthesis</span>
                </>
              ) : (
                <>
                  <AlertCircle className="h-4 w-4 text-[#FFC66D]" />
                  <span className="text-[#FFC66D]">Not Found in Stored Memories</span>
                </>
              )}
            </div>
            <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-[#F7F2FF]">
              {lastSearchResult.answer}
            </p>

            {lastSearchResult.citations.length > 0 && (
              <div className="mt-5 border-t border-[#755B91]/25 pt-4">
                <div className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-[#9185A5]">
                  Exact Source Citations ({lastSearchResult.citations.length})
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  {lastSearchResult.citations.map((cite) => (
                    <div
                      key={cite.memoryId}
                      className="rounded-2xl border border-[#755B91]/30 bg-[#100B1C]/85 p-3.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-bold text-[#F7F2FF]">
                          {cite.title}
                        </span>
                        <span className="shrink-0 rounded-md bg-[#45DDF5]/12 px-2 py-0.5 text-[11px] font-semibold text-[#45DDF5]">
                          {cite.relevanceScore}% match
                        </span>
                      </div>
                      <p className="mt-1.5 line-clamp-2 text-xs text-[#C4B8D8]">
                        "{cite.excerpt}"
                      </p>
                      <div className="mt-2.5 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setViewingMemoryId(cite.memoryId)}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-[#C084FC] hover:underline"
                        >
                          <FileText className="h-3 w-3" />
                          Open Source
                        </button>
                        <button
                          type="button"
                          onClick={() => focusMemoryOnTree(cite.memoryId)}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-[#45DDF5] hover:underline"
                        >
                          <GitBranch className="h-3 w-3" />
                          View on Tree
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Ranked Vector Similarity Matches */}
          {lastSearchResult.matches.length > 0 && (
            <div className="space-y-3">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#9185A5]">
                Ranked Semantic Matches ({lastSearchResult.matches.length})
              </h2>
              <div className="space-y-2.5">
                {lastSearchResult.matches.map(({ memory, score }) => (
                  <div
                    key={memory.id}
                    className="mg-glass flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 text-[11px] text-[#9185A5]">
                        <span className="text-[#C084FC]">{memory.category}</span>
                        <span>·</span>
                        <span>{formatShortDate(memory.createdAt)}</span>
                        <span>·</span>
                        <span className="text-[#45DDF5]">{Math.round(score * 100)}% relevance</span>
                      </div>
                      <div className="mt-1 text-sm font-bold text-[#F7F2FF]">{memory.title}</div>
                      <p className="mt-0.5 line-clamp-2 text-xs text-[#C4B8D8]">{memory.summary}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setViewingMemoryId(memory.id)}
                        className="rounded-xl border border-[#755B91]/35 bg-[#100B1C] px-3 py-1.5 text-xs font-medium text-[#F7F2FF]"
                      >
                        Open
                      </button>
                      <button
                        type="button"
                        onClick={() => focusMemoryOnTree(memory.id)}
                        className="rounded-xl border border-[#45DDF5]/35 bg-[#45DDF5]/10 px-3 py-1.5 text-xs font-medium text-[#45DDF5]"
                      >
                        Tree
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
