import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckSquare,
  Compass,
  FileText,
  GitBranch,
  Loader2,
  MessageSquarePlus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useMindgrove } from '../context/MindgroveContext';
import { formatShortDate } from '../lib/api';
import type { SearchAnswerSource } from '../types/mindgrove';

function getAnswerBadgeConfig(
  answerSource: SearchAnswerSource | undefined,
  found: boolean
): {
  label: string;
  borderClass: string;
  textClass: string;
  icon: React.ReactNode;
} {
  const effectiveSource: SearchAnswerSource =
    answerSource || (found ? 'personal' : 'not_found');

  switch (effectiveSource) {
    case 'personal':
      return {
        label: 'Grounded in Your Mindgrove Knowledge',
        borderClass: 'border-[#45DDF5]/35',
        textClass: 'text-[#45DDF5]',
        icon: <Compass className="h-4 w-4 text-[#45DDF5]" />,
      };
    case 'hybrid':
      return {
        label: 'Personal Knowledge + General AI',
        borderClass: 'border-[#C084FC]/40',
        textClass: 'text-[#C084FC]',
        icon: <Sparkles className="h-4 w-4 text-[#C084FC]" />,
      };
    case 'general':
      return {
        label: 'General AI Knowledge (No Matching Stored Sources)',
        borderClass: 'border-[#A855F7]/35',
        textClass: 'text-[#C084FC]',
        icon: <BookOpen className="h-4 w-4 text-[#C084FC]" />,
      };
    default:
      return {
        label: 'Not Found in Stored Memories',
        borderClass: 'border-[#FFC66D]/35',
        textClass: 'text-[#FFC66D]',
        icon: <AlertCircle className="h-4 w-4 text-[#FFC66D]" />,
      };
  }
}

export const KnowledgeExplorationView: React.FC = () => {
  const {
    workspace,
    lastSearchResult,
    runSearch,
    exploreConversations,
    activeExploreConversation,
    exploreSearching,
    exploreError,
    clearExploreError,
    startNewExploreConversation,
    selectExploreConversation,
    clearExploreHistory,
    setViewingMemoryId,
    focusMemoryOnTree,
  } = useMindgrove();

  const [query, setQuery] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [lastAttemptedQuery, setLastAttemptedQuery] = useState<string | null>(null);
  const [showAllMatches, setShowAllMatches] = useState(false);

  const threadEndRef = useRef<HTMLDivElement | null>(null);
  const messages = activeExploreConversation?.messages || [];

  useEffect(() => {
    if (messages.length > 0 || exploreSearching) {
      threadEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [messages.length, exploreSearching]);

  const submitQuestion = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed) {
      setLocalError('Please enter a question before submitting.');
      return;
    }
    if (trimmed.length < 2) {
      setLocalError('Please enter at least 2 characters.');
      return;
    }
    if (exploreSearching) return;

    setLocalError(null);
    clearExploreError();
    setLastAttemptedQuery(trimmed);

    try {
      await runSearch(trimmed);
      setQuery('');
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Semantic search failed.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitQuestion(query);
  };

  const handleRetry = async () => {
    const targetQuery =
      lastAttemptedQuery ||
      [...messages].reverse().find((m) => m.role === 'user')?.content ||
      query;
    if (!targetQuery.trim()) return;
    await submitQuestion(targetQuery);
  };

  const handlePromptClick = (prompt: string) => {
    setQuery(prompt);
    setLocalError(null);
  };

  const displayedError = localError || exploreError;
  const activeLatestResult =
    [...messages]
      .reverse()
      .find((m) => m.role === 'assistant' && m.searchResult)?.searchResult ||
    lastSearchResult;

  const suggestedPrompts = [
    'What deadlines or milestones did Dr. Maya Lin mention?',
    'Summarize how Mindgrove handles semantic memory and citations',
    'What tasks or project deliverables are currently open?',
  ];

  const searchForm = (
    <form onSubmit={handleSubmit} noValidate className="mg-glass-cyan rounded-3xl p-4 sm:p-5">
      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-[#45DDF5]" />
          <input
            type="text"
            value={query}
            disabled={exploreSearching}
            onChange={(e) => {
              setQuery(e.target.value);
              if (localError) setLocalError(null);
            }}
            placeholder={
              messages.length > 0
                ? 'Ask a follow-up question or explore another topic...'
                : 'Ask anything about your documents, notes, people, or past ideas...'
            }
            className="w-full rounded-2xl border border-[#755B91]/40 bg-[#090611]/90 py-3 pr-4 pl-11 text-sm text-[#F7F2FF] placeholder-[#9185A5] outline-none focus:border-[#45DDF5] disabled:opacity-60"
          />
        </div>
        <button
          type="submit"
          disabled={exploreSearching}
          className="inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#7C3AED] to-[#A855F7] px-6 py-3 text-sm font-semibold text-[#F7F2FF] shadow-[0_0_24px_rgba(168,85,247,0.3)] transition hover:brightness-110 disabled:opacity-60"
        >
          {exploreSearching ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Sparkles className="h-4 w-4" />
          )}
          <span>{exploreSearching ? 'Thinking...' : 'Ask Mindgrove'}</span>
        </button>
      </div>

      {(workspace?.memories.length || 0) > 0 && messages.length === 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-[11px] text-[#9185A5]">Try:</span>
          {suggestedPrompts.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => handlePromptClick(prompt)}
              className="rounded-lg border border-[#755B91]/30 bg-[#100B1C] px-2.5 py-1 text-[11px] text-[#C4B8D8] transition hover:border-[#45DDF5]/45 hover:text-[#45DDF5]"
            >
              {prompt}
            </button>
          ))}
        </div>
      )}
    </form>
  );

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6 lg:p-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#F7F2FF] sm:text-3xl">
            Knowledge Exploration
          </h1>
          <p className="mt-1 text-sm text-[#C4B8D8]">
            Ask natural-language questions across your personal memories, documents, and knowledge
            nodes. Mindgrove retrieves semantic matches and cites exact stored sources without
            guessing.
          </p>
        </div>

        {(messages.length > 0 || exploreConversations.length > 0) && (
          <div className="flex flex-wrap items-center gap-2">
            {messages.length > 0 && (
              <button
                type="button"
                disabled={exploreSearching}
                onClick={() => {
                  startNewExploreConversation();
                  setLocalError(null);
                  setQuery('');
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#45DDF5]/35 bg-[#45DDF5]/10 px-3 py-1.5 text-xs font-medium text-[#45DDF5] transition hover:bg-[#45DDF5]/20 disabled:opacity-50"
              >
                <MessageSquarePlus className="h-3.5 w-3.5" />
                New Conversation
              </button>
            )}
            {exploreConversations.length > 0 && (
              <button
                type="button"
                disabled={exploreSearching}
                onClick={() => {
                  clearExploreHistory();
                  setLocalError(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#755B91]/35 bg-[#100B1C] px-3 py-1.5 text-xs font-medium text-[#C4B8D8] transition hover:border-[#FF5C7A]/45 hover:text-[#FF5C7A] disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear History
              </button>
            )}
          </div>
        )}
      </div>

      {exploreConversations.length > 1 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-medium uppercase tracking-wider text-[#9185A5]">
            Threads:
          </span>
          {exploreConversations.slice(0, 6).map((conv) => {
            const isActive = conv.id === activeExploreConversation?.id;
            return (
              <button
                key={conv.id}
                type="button"
                disabled={exploreSearching}
                onClick={() => selectExploreConversation(conv.id)}
                className={`max-w-[220px] truncate rounded-xl border px-2.5 py-1 text-xs transition ${
                  isActive
                    ? 'border-[#45DDF5]/50 bg-[#45DDF5]/12 font-semibold text-[#45DDF5]'
                    : 'border-[#755B91]/30 bg-[#100B1C] text-[#C4B8D8] hover:border-[#C084FC]/40 hover:text-[#F7F2FF]'
                }`}
              >
                {conv.title}
              </button>
            );
          })}
        </div>
      )}

      {messages.length === 0 && searchForm}

      {displayedError && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#FF5C7A]/40 bg-[#FF5C7A]/12 p-4 text-sm text-[#FF5C7A]">
          <span>{displayedError}</span>
          {(lastAttemptedQuery || messages.some((m) => m.role === 'user')) && (
            <button
              type="button"
              disabled={exploreSearching}
              onClick={handleRetry}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#FF5C7A]/50 bg-[#100B1C]/80 px-3 py-1.5 text-xs font-semibold text-[#F7F2FF] transition hover:bg-[#FF5C7A]/25 disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Retry
            </button>
          )}
        </div>
      )}

      {messages.length > 0 && (
        <div className="space-y-4">
          {messages.map((msg) => {
            if (msg.role === 'user') {
              return (
                <div key={msg.id} className="flex justify-end">
                  <div className="max-w-3xl rounded-2xl border border-[#C084FC]/35 bg-[#211831]/90 px-4 py-3 text-sm text-[#F7F2FF]">
                    <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-[#C084FC]">
                      You
                    </div>
                    <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                  </div>
                </div>
              );
            }

            if (msg.error) {
              return (
                <div
                  key={msg.id}
                  className="rounded-2xl border border-[#FF5C7A]/40 bg-[#FF5C7A]/10 p-4 text-sm text-[#FF5C7A]"
                >
                  <div className="font-semibold">Unable to answer</div>
                  <p className="mt-1 text-xs text-[#F7F2FF]/90">{msg.error}</p>
                </div>
              );
            }

            const result = msg.searchResult;
            const badge = getAnswerBadgeConfig(
              result?.answerSource,
              Boolean(result?.found)
            );
            const citations = result?.citations || [];
            const relatedNodes = result?.relatedNodes || [];
            const relatedTasks = result?.relatedTasks || [];

            return (
              <div
                key={msg.id}
                className={`mg-glass rounded-3xl border p-5 sm:p-6 ${badge.borderClass}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider">
                    {badge.icon}
                    <span className={badge.textClass}>{badge.label}</span>
                  </div>
                  {result?.usedGemini === false && result?.answerSource === 'personal' && (
                    <span className="rounded-lg border border-[#755B91]/35 bg-[#100B1C] px-2 py-0.5 text-[11px] text-[#9185A5]">
                      Local Retrieval
                    </span>
                  )}
                </div>

                {result?.generalKnowledgeNote && (
                  <p className="mt-2 rounded-xl border border-[#755B91]/30 bg-[#100B1C]/70 px-3 py-2 text-xs text-[#C4B8D8]">
                    {result.generalKnowledgeNote}
                  </p>
                )}

                <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-[#F7F2FF]">
                  {result?.answer || msg.content}
                </p>

                {citations.length > 0 && (
                  <div className="mt-5 border-t border-[#755B91]/25 pt-4">
                    <div className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-[#9185A5]">
                      Exact Source Citations ({citations.length})
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      {citations.map((cite) => {
                        const isNode = cite.sourceKind === 'node';
                        const locationMeta = [
                          cite.sourceFilename || cite.sourceLabel,
                          cite.pageNumber ? `Page ${cite.pageNumber}` : null,
                          cite.sectionHeading ? cite.sectionHeading : null,
                        ]
                          .filter(Boolean)
                          .join(' · ');

                        return (
                          <div
                            key={`${msg.id}_${cite.memoryId}`}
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
                            {locationMeta && (
                              <div className="mt-1 truncate text-[11px] text-[#9185A5]">
                                {locationMeta}
                              </div>
                            )}
                            <p className="mt-1.5 line-clamp-2 text-xs text-[#C4B8D8]">
                              "{cite.excerpt}"
                            </p>
                            <div className="mt-2.5 flex items-center gap-3">
                              {!isNode && (
                                <button
                                  type="button"
                                  onClick={() => setViewingMemoryId(cite.memoryId)}
                                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#C084FC] hover:underline"
                                >
                                  <FileText className="h-3 w-3" />
                                  Open Source
                                </button>
                              )}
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
                        );
                      })}
                    </div>
                  </div>
                )}

                {relatedNodes.length > 0 && citations.every((c) => c.sourceKind !== 'node') && (
                  <div className="mt-4 border-t border-[#755B91]/20 pt-3">
                    <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#9185A5]">
                      Connected Knowledge Nodes
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {relatedNodes.map(({ node }) => (
                        <button
                          key={`${msg.id}_node_${node.id}`}
                          type="button"
                          onClick={() => focusMemoryOnTree(node.id)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-[#C084FC]/30 bg-[#100B1C] px-3 py-1.5 text-xs text-[#F7F2FF] transition hover:border-[#45DDF5]/45 hover:text-[#45DDF5]"
                        >
                          <GitBranch className="h-3 w-3 text-[#C084FC]" />
                          <span>{node.title}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {relatedTasks.length > 0 && (
                  <div className="mt-4 border-t border-[#755B91]/20 pt-3">
                    <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#9185A5]">
                      Related Tasks ({relatedTasks.length})
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {relatedTasks.map(({ task }) => (
                        <span
                          key={`${msg.id}_task_${task.id}`}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-[#755B91]/30 bg-[#100B1C] px-3 py-1.5 text-xs text-[#C4B8D8]"
                        >
                          <CheckSquare className="h-3 w-3 text-[#45DDF5]" />
                          <span>{task.title}</span>
                          {task.dueDate && (
                            <span className="text-[11px] text-[#9185A5]">
                              · {formatShortDate(task.dueDate)}
                            </span>
                          )}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}

          {exploreSearching && (
            <div className="mg-glass flex items-center gap-3 rounded-2xl border border-[#45DDF5]/30 p-4 text-sm text-[#C4B8D8]">
              <Loader2 className="h-4 w-4 animate-spin text-[#45DDF5]" />
              <span>Searching your Mindgrove memories, chunks, nodes, and reasoning...</span>
            </div>
          )}

          <div ref={threadEndRef} />
        </div>
      )}

      {messages.length > 0 && searchForm}

      {activeLatestResult && activeLatestResult.matches.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#9185A5]">
              Ranked Semantic Matches ({activeLatestResult.matches.length})
            </h2>
            {activeLatestResult.matches.length > 3 && (
              <button
                type="button"
                onClick={() => setShowAllMatches((v) => !v)}
                className="text-xs font-medium text-[#45DDF5] hover:underline"
              >
                {showAllMatches ? 'Show top 3' : `Show all ${activeLatestResult.matches.length}`}
              </button>
            )}
          </div>
          <div className="space-y-2.5">
            {(showAllMatches
              ? activeLatestResult.matches
              : activeLatestResult.matches.slice(0, 3)
            ).map(({ memory, score, matchedPageNumber, matchedSectionHeading }) => (
              <div
                key={memory.id}
                className="mg-glass flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#9185A5]">
                    <span className="text-[#C084FC]">{memory.category}</span>
                    <span>·</span>
                    <span>{formatShortDate(memory.createdAt)}</span>
                    {matchedPageNumber && (
                      <>
                        <span>·</span>
                        <span>Page {matchedPageNumber}</span>
                      </>
                    )}
                    {matchedSectionHeading && (
                      <>
                        <span>·</span>
                        <span className="truncate">{matchedSectionHeading}</span>
                      </>
                    )}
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
  );
};
