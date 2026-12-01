import React, { useMemo, useState } from 'react';
import {
  Calendar,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileText,
  GitBranch,
  Layers,
  Plus,
  Sparkles,
  Tag,
  User,
  X,
} from 'lucide-react';
import { MangroveTreeCanvas } from '../components/MangroveTreeCanvas';
import { useMindgrove } from '../context/MindgroveContext';
import { formatShortDate } from '../lib/api';
import { buildMangroveGraph, type GraphNode } from '../lib/treeGraph';
import { KNOWLEDGE_CATEGORIES, type KnowledgeCategory } from '../types/mindgrove';

export const KnowledgeTreeView: React.FC = () => {
  const {
    workspace,
    selectedNodeId,
    setSelectedNodeId,
    recentNodeId,
    setViewingMemoryId,
    setQuickCaptureOpen,
    setRoute,
  } = useMindgrove();

  const [activeFilter, setActiveFilter] = useState<KnowledgeCategory | 'All'>('All');
  const [collapsedCategories, setCollapsedCategories] = useState<Set<KnowledgeCategory>>(
    new Set()
  );

  const memories = workspace?.memories || [];
  const tasks = workspace?.tasks || [];

  const graph = useMemo(
    () =>
      buildMangroveGraph(memories, tasks, {
        collapsedCategories,
        activeCategoryFilter: activeFilter,
      }),
    [memories, tasks, collapsedCategories, activeFilter]
  );

  const selectedNode: GraphNode | null = useMemo(() => {
    if (!selectedNodeId) return null;
    return graph.nodeMap.get(selectedNodeId) || null;
  }, [graph, selectedNodeId]);

  const toggleCategoryCollapse = (cat: string) => {
    const match = KNOWLEDGE_CATEGORIES.find((c) => c === cat);
    if (!match) return;
    setCollapsedCategories((prev) => {
      const next = new Set(prev);
      if (next.has(match)) next.delete(match);
      else next.add(match);
      return next;
    });
  };

  const selectedMemory = selectedNode?.memory;
  const selectedCategoryMemories = useMemo(() => {
    if (!selectedNode || selectedNode.kind !== 'category') return [];
    return memories.filter((m) => m.category === selectedNode.category);
  }, [selectedNode, memories]);

  const linkedTasks = useMemo(() => {
    if (!selectedMemory) return [];
    return tasks.filter((t) => t.sourceMemoryId === selectedMemory.id);
  }, [selectedMemory, tasks]);

  const totalEdgesCount = useMemo(
    () => graph.edges.filter((e) => e.kind === 'root-link').length,
    [graph]
  );

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden">
      {/* Top Floating Filter & Status Bar */}
      <div className="pointer-events-none absolute top-4 right-4 left-4 z-20 flex flex-wrap items-center justify-between gap-2">
        <div className="mg-glass pointer-events-auto flex max-w-full items-center gap-1.5 overflow-x-auto rounded-2xl p-1.5">
          <button
            type="button"
            onClick={() => setActiveFilter('All')}
            className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-medium transition ${
              activeFilter === 'All'
                ? 'bg-[#7C3AED] text-[#F7F2FF]'
                : 'text-[#C4B8D8] hover:bg-white/5'
            }`}
          >
            All Branches ({memories.length})
          </button>
          {KNOWLEDGE_CATEGORIES.filter((cat) =>
            memories.some((m) => m.category === cat)
          ).map((cat) => {
            const count = memories.filter((m) => m.category === cat).length;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveFilter(cat)}
                className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-medium transition ${
                  activeFilter === cat
                    ? 'bg-[#45DDF5]/20 text-[#45DDF5]'
                    : 'text-[#C4B8D8] hover:bg-white/5'
                }`}
              >
                {cat} ({count})
              </button>
            );
          })}
        </div>

        <div className="mg-glass pointer-events-auto hidden items-center gap-3 rounded-2xl px-3.5 py-2 text-xs text-[#C4B8D8] md:flex">
          <span className="inline-flex items-center gap-1.5">
            <GitBranch className="h-3.5 w-3.5 text-[#45DDF5]" />
            <strong className="text-[#F7F2FF]">{totalEdgesCount}</strong> cross-root links
          </span>
          <span className="text-[#755B91]">·</span>
          <span>Click any branch or node to inspect</span>
        </div>
      </div>

      {/* Empty Grove Onboarding Overlay if 0 memories */}
      {memories.length === 0 && (
        <div className="pointer-events-none absolute inset-x-0 bottom-20 z-20 flex justify-center px-4">
          <div className="mg-glass-elevated pointer-events-auto max-w-md rounded-2xl p-5 text-center">
            <Sparkles className="mx-auto h-7 w-7 text-[#45DDF5]" />
            <h2 className="mt-2 text-base font-bold text-[#F7F2FF]">
              Your Mangrove Tree is ready to grow
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#C4B8D8]">
              Feed Mindgrove a note, PDF, screenshot, website article, or YouTube lecture to grow
              your first knowledge branch.
            </p>
            <button
              type="button"
              onClick={() => setQuickCaptureOpen(true)}
              className="mt-4 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#7C3AED] to-[#A855F7] px-4 py-2 text-xs font-semibold text-[#F7F2FF]"
            >
              <Plus className="h-4 w-4" />
              Add First Memory
            </button>
          </div>
        </div>
      )}

      {/* Living Mangrove Canvas */}
      <div className="flex-1">
        <MangroveTreeCanvas
          graph={graph}
          selectedNodeId={selectedNodeId}
          recentNodeId={recentNodeId}
          onSelectNode={(node) => setSelectedNodeId(node ? node.id : null)}
          onToggleCategoryCollapse={toggleCategoryCollapse}
        />
      </div>

      {/* Contextual Tree Information Panel (Dark-Purple Glass) */}
      {selectedNode && (
        <aside
          className="mg-glass-elevated absolute right-4 bottom-16 z-30 flex max-h-[75vh] w-[calc(100%-2rem)] flex-col overflow-hidden rounded-3xl sm:top-20 sm:bottom-20 sm:w-[390px]"
          aria-label="Tree information panel"
        >
          <div className="flex items-start justify-between gap-3 border-b border-[#755B91]/30 px-5 py-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-[#45DDF5]">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: selectedNode.accentColor }}
                />
                <span>{selectedNode.category}</span>
              </div>
              <h2 className="mt-1 truncate text-lg font-bold text-[#F7F2FF]">
                {selectedNode.label}
              </h2>
              <p className="truncate text-xs text-[#9185A5]">{selectedNode.subtitle}</p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedNodeId(null)}
              className="rounded-lg p-1.5 text-[#9185A5] transition hover:bg-white/5 hover:text-[#F7F2FF]"
              aria-label="Close information panel"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="scrollbar-thin flex-1 space-y-4 overflow-y-auto px-5 py-4 text-sm">
            {selectedNode.kind === 'core' && (
              <div className="space-y-4">
                <p className="text-xs leading-relaxed text-[#C4B8D8]">
                  The central AI chip powers your living Mangrove network—extracting themes,
                  computing semantic embeddings, detecting deadlines, and linking related ideas
                  across your memories.
                </p>
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="rounded-xl border border-[#755B91]/30 bg-[#100B1C]/80 p-3">
                    <div className="text-[11px] text-[#9185A5]">Total Memories</div>
                    <div className="mt-0.5 text-xl font-bold text-[#F7F2FF]">
                      {memories.length}
                    </div>
                  </div>
                  <div className="rounded-xl border border-[#755B91]/30 bg-[#100B1C]/80 p-3">
                    <div className="text-[11px] text-[#9185A5]">Active Tasks</div>
                    <div className="mt-0.5 text-xl font-bold text-[#45DDF5]">
                      {tasks.filter((t) => !t.completed).length}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setRoute('explore')}
                  className="w-full rounded-xl bg-[#7C3AED] px-4 py-2.5 text-xs font-semibold text-[#F7F2FF] transition hover:bg-[#A855F7]"
                >
                  Search Across All Memories
                </button>
              </div>
            )}

            {selectedNode.kind === 'category' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#C4B8D8]">
                    Branch Visibility
                  </span>
                  <button
                    type="button"
                    onClick={() => toggleCategoryCollapse(selectedNode.category)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#755B91]/40 bg-[#100B1C] px-2.5 py-1 text-xs text-[#F7F2FF]"
                  >
                    {collapsedCategories.has(selectedNode.category as KnowledgeCategory) ? (
                      <>
                        <ChevronDown className="h-3.5 w-3.5" />
                        Expand Branch
                      </>
                    ) : (
                      <>
                        <ChevronUp className="h-3.5 w-3.5" />
                        Collapse Branch
                      </>
                    )}
                  </button>
                </div>

                {selectedCategoryMemories.length === 0 ? (
                  <div className="rounded-xl border border-[#755B91]/25 bg-[#100B1C]/70 p-4 text-xs text-[#9185A5]">
                    No memories rooted in {selectedNode.category} yet. Feed Mindgrove any note,
                    document, or link and Gemini will grow this branch automatically.
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="text-xs font-semibold uppercase tracking-wider text-[#9185A5]">
                      Memories on this branch ({selectedCategoryMemories.length})
                    </div>
                    {selectedCategoryMemories.map((mem) => (
                      <button
                        key={mem.id}
                        type="button"
                        onClick={() => setSelectedNodeId(mem.id)}
                        className="w-full rounded-xl border border-[#755B91]/25 bg-[#100B1C]/75 p-3 text-left transition hover:border-[#45DDF5]/45"
                      >
                        <div className="text-sm font-semibold text-[#F7F2FF]">{mem.title}</div>
                        <p className="mt-1 line-clamp-2 text-xs text-[#C4B8D8]">{mem.summary}</p>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {selectedMemory && (
              <>
                <div className="rounded-xl border border-[#C084FC]/20 bg-[#100B1C]/80 p-3.5">
                  <div className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#45DDF5]">
                    <Layers className="h-3.5 w-3.5" />
                    Summary
                  </div>
                  <p className="text-xs leading-relaxed text-[#F7F2FF]">
                    {selectedMemory.summary}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-xl border border-[#755B91]/25 bg-[#100B1C]/65 p-2.5">
                    <div className="text-[10px] uppercase tracking-wider text-[#9185A5]">
                      Source
                    </div>
                    <div className="mt-0.5 truncate font-medium text-[#C4B8D8]">
                      {selectedMemory.sourceLabel}
                    </div>
                  </div>
                  <div className="rounded-xl border border-[#755B91]/25 bg-[#100B1C]/65 p-2.5">
                    <div className="text-[10px] uppercase tracking-wider text-[#9185A5]">
                      Date Added
                    </div>
                    <div className="mt-0.5 font-medium text-[#C4B8D8]">
                      {formatShortDate(selectedMemory.createdAt)}
                    </div>
                  </div>
                </div>

                {(selectedMemory.topics.length > 0 || selectedMemory.people.length > 0) && (
                  <div className="space-y-2">
                    {selectedMemory.topics.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Tag className="h-3.5 w-3.5 text-[#C084FC]" />
                        {selectedMemory.topics.map((topic) => (
                          <span
                            key={topic}
                            className="rounded-md bg-[#211831] px-2 py-0.5 text-[11px] text-[#C4B8D8]"
                          >
                            {topic}
                          </span>
                        ))}
                      </div>
                    )}
                    {selectedMemory.people.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <User className="h-3.5 w-3.5 text-[#E879F9]" />
                        {selectedMemory.people.map((person) => (
                          <span
                            key={person}
                            className="rounded-md bg-[#211831] px-2 py-0.5 text-[11px] text-[#E879F9]"
                          >
                            {person}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <div>
                  <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#9185A5]">
                    Connected Memories ({selectedMemory.connections.length})
                  </div>
                  {selectedMemory.connections.length === 0 ? (
                    <p className="text-xs text-[#9185A5]">
                      No cross-links established yet. Ingest related materials to grow connecting
                      roots.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {selectedMemory.connections.map((conn) => {
                        const target = memories.find((m) => m.id === conn.targetMemoryId);
                        if (!target) return null;
                        return (
                          <button
                            key={conn.targetMemoryId}
                            type="button"
                            onClick={() => setSelectedNodeId(target.id)}
                            className="w-full rounded-xl border border-[#755B91]/25 bg-[#100B1C]/75 p-2.5 text-left transition hover:border-[#45DDF5]/45"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate text-xs font-semibold text-[#F7F2FF]">
                                {target.title}
                              </span>
                              <span className="shrink-0 text-[11px] font-medium text-[#45DDF5]">
                                {Math.round(conn.score * 100)}%
                              </span>
                            </div>
                            <p className="mt-0.5 text-[11px] text-[#9185A5]">{conn.reason}</p>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {linkedTasks.length > 0 && (
                  <div>
                    <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#9185A5]">
                      <Calendar className="h-3.5 w-3.5 text-[#FFC66D]" />
                      Associated Tasks ({linkedTasks.length})
                    </div>
                    <div className="space-y-1.5">
                      {linkedTasks.map((task) => (
                        <button
                          key={task.id}
                          type="button"
                          onClick={() => setRoute('task-manager')}
                          className="flex w-full items-center justify-between rounded-xl border border-[#755B91]/25 bg-[#100B1C]/70 px-3 py-2 text-left text-xs transition hover:border-[#FFC66D]/45"
                        >
                          <span
                            className={
                              task.completed ? 'text-[#9185A5] line-through' : 'text-[#F7F2FF]'
                            }
                          >
                            {task.title}
                          </span>
                          <span className="ml-2 shrink-0 text-[11px] text-[#FFC66D]">
                            {formatShortDate(task.dueDate)}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          {selectedMemory && (
            <div className="flex items-center gap-2 border-t border-[#755B91]/30 px-5 py-3.5">
              <button
                type="button"
                onClick={() => setViewingMemoryId(selectedMemory.id)}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#7C3AED] to-[#A855F7] px-4 py-2 text-xs font-semibold text-[#F7F2FF] transition hover:brightness-110"
              >
                <FileText className="h-3.5 w-3.5" />
                Open Original Source
              </button>
              {selectedMemory.sourceUrl && (
                <a
                  href={selectedMemory.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-xl border border-[#755B91]/40 bg-[#100B1C] p-2 text-[#45DDF5] transition hover:border-[#45DDF5]"
                  title="Open source URL"
                >
                  <ExternalLink className="h-4 w-4" />
                </a>
              )}
            </div>
          )}
        </aside>
      )}
    </div>
  );
};
