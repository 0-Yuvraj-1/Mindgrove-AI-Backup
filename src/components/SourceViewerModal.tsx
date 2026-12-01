import React from 'react';
import {
  Calendar,
  Cloud,
  ExternalLink,
  FileText,
  GitBranch,
  Tag,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { useMindgrove } from '../context/MindgroveContext';
import { formatShortDate } from '../lib/api';

export const SourceViewerModal: React.FC = () => {
  const {
    workspace,
    viewingMemoryId,
    setViewingMemoryId,
    focusMemoryOnTree,
    requestConfirm,
    deleteMemory,
  } = useMindgrove();

  if (!viewingMemoryId || !workspace) return null;

  const memory = workspace.memories.find((m) => m.id === viewingMemoryId);
  if (!memory) return null;

  const linkedTasks = workspace.tasks.filter((t) => t.sourceMemoryId === memory.id);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#090611]/80 p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="source-viewer-title"
    >
      <div className="mg-glass-elevated flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-[#755B91]/30 px-6 py-5">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#C4B8D8]">
              <span className="rounded-md border border-[#C084FC]/30 bg-[#A855F7]/15 px-2 py-0.5 font-medium text-[#C084FC]">
                {memory.category}
              </span>
              <span className="uppercase tracking-wider text-[#9185A5]">
                {memory.sourceType}
              </span>
              <span>·</span>
              <span>{formatShortDate(memory.createdAt)}</span>
              {memory.isSeededExample && (
                <span className="rounded-md border border-[#45DDF5]/30 bg-[#45DDF5]/10 px-2 py-0.5 text-[#45DDF5]">
                  Starter Example
                </span>
              )}
            </div>
            <h2 id="source-viewer-title" className="mt-2 text-xl font-bold text-[#F7F2FF]">
              {memory.title}
            </h2>
            <p className="mt-1 text-xs text-[#9185A5]">Source: {memory.sourceLabel}</p>
          </div>
          <button
            type="button"
            onClick={() => setViewingMemoryId(null)}
            className="rounded-lg p-2 text-[#9185A5] transition hover:bg-white/5 hover:text-[#F7F2FF]"
            aria-label="Close original source viewer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="scrollbar-thin flex-1 space-y-5 overflow-y-auto px-6 py-5">
          <div className="rounded-xl border border-[#C084FC]/20 bg-[#100B1C]/75 p-4">
            <div className="mb-1.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#45DDF5]">
              <FileText className="h-3.5 w-3.5" />
              AI Summary
            </div>
            <p className="text-sm leading-relaxed text-[#F7F2FF]">{memory.summary}</p>
          </div>

          {memory.downloadUrl && (
            <div className="flex flex-col gap-3 rounded-xl border border-[#45DDF5]/25 bg-[#100B1C]/80 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#45DDF5]">
                  <Cloud className="h-4 w-4" />
                  <span>
                    {memory.storagePath?.startsWith('server://')
                      ? 'Stored in Mindgrove Attachment Vault'
                      : 'Stored in Firebase Storage'}
                    {memory.fileSize ? ` · ${(memory.fileSize / 1024).toFixed(1)} KB` : ''}
                  </span>
                </div>
                <a
                  href={memory.downloadUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#45DDF5]/35 bg-[#45DDF5]/10 px-3 py-1 text-xs font-medium text-[#45DDF5] hover:bg-[#45DDF5]/20"
                >
                  Open Uploaded File
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
              {memory.sourceType === 'image' && (
                <img
                  src={memory.downloadUrl}
                  alt={memory.title}
                  className="max-h-64 w-full rounded-lg border border-[#755B91]/25 object-contain bg-[#090611]"
                />
              )}
            </div>
          )}

          {(memory.topics.length > 0 || memory.people.length > 0 || memory.dates.length > 0) && (
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-[#755B91]/30 bg-[#171126]/70 p-3">
                <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-[#9185A5]">
                  <Tag className="h-3.5 w-3.5 text-[#C084FC]" />
                  Topics
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {memory.topics.length ? (
                    memory.topics.map((t) => (
                      <span
                        key={t}
                        className="rounded-md bg-[#211831] px-2 py-0.5 text-xs text-[#C4B8D8]"
                      >
                        {t}
                      </span>
                    ))
                  ) : (
                    <span className="text-xs text-[#9185A5]">None detected</span>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-[#755B91]/30 bg-[#171126]/70 p-3">
                <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-[#9185A5]">
                  <User className="h-3.5 w-3.5 text-[#E879F9]" />
                  People
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {memory.people.length ? (
                    memory.people.map((p) => (
                      <span
                        key={p}
                        className="rounded-md bg-[#211831] px-2 py-0.5 text-xs text-[#C4B8D8]"
                      >
                        {p}
                      </span>
                    ))
                  ) : (
                    <span className="text-xs text-[#9185A5]">None detected</span>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-[#755B91]/30 bg-[#171126]/70 p-3">
                <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-[#9185A5]">
                  <Calendar className="h-3.5 w-3.5 text-[#FFC66D]" />
                  Dates Mentioned
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {memory.dates.length ? (
                    memory.dates.map((d) => (
                      <span
                        key={d}
                        className="rounded-md bg-[#211831] px-2 py-0.5 text-xs text-[#C4B8D8]"
                      >
                        {d}
                      </span>
                    ))
                  ) : (
                    <span className="text-xs text-[#9185A5]">None detected</span>
                  )}
                </div>
              </div>
            </div>
          )}

          <div>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#9185A5]">
                Stored Original / Extracted Content
              </h3>
              {memory.sourceUrl && (
                <a
                  href={memory.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#45DDF5] hover:underline"
                >
                  Open original URL
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
            <div className="max-h-72 overflow-y-auto whitespace-pre-wrap rounded-xl border border-[#755B91]/30 bg-[#090611]/90 p-4 text-sm leading-relaxed text-[#C4B8D8]">
              {memory.rawContent}
            </div>
          </div>

          {memory.connections.length > 0 && (
            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#9185A5]">
                Evidence-Backed Connections ({memory.connections.length})
              </h3>
              <div className="space-y-2">
                {memory.connections.map((conn) => {
                  const target =
                    workspace.memories.find((m) => m.id === conn.targetMemoryId) ||
                    workspace.nodes.find((n) => n.id === conn.targetMemoryId);
                  if (!target) return null;
                  return (
                    <button
                      key={conn.targetMemoryId}
                      type="button"
                      onClick={() => {
                        setViewingMemoryId(null);
                        focusMemoryOnTree(target.id);
                      }}
                      className="flex w-full items-center justify-between rounded-xl border border-[#755B91]/25 bg-[#171126]/70 px-3.5 py-2.5 text-left transition hover:border-[#45DDF5]/40"
                    >
                      <div>
                        <div className="text-sm font-medium text-[#F7F2FF]">{target.title}</div>
                        <div className="text-xs text-[#9185A5]">{conn.reason}</div>
                      </div>
                      <span className="text-xs font-medium text-[#45DDF5]">
                        {Math.round(conn.score * 100)}%
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {linkedTasks.length > 0 && (
            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#9185A5]">
                Associated Tasks ({linkedTasks.length})
              </h3>
              <div className="space-y-2">
                {linkedTasks.map((task) => (
                  <div
                    key={task.id}
                    className="flex items-center justify-between rounded-xl border border-[#755B91]/25 bg-[#171126]/70 px-3.5 py-2 text-sm"
                  >
                    <span className={task.completed ? 'text-[#9185A5] line-through' : 'text-[#F7F2FF]'}>
                      {task.title}
                    </span>
                    <span className="text-xs text-[#9185A5]">{formatShortDate(task.dueDate)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#755B91]/30 px-6 py-4">
          <button
            type="button"
            onClick={() => {
              requestConfirm({
                title: 'Delete memory from Mindgrove?',
                description: `This will permanently remove "${memory.title}" and unlink its connections from your Mangrove Knowledge Tree.`,
                confirmLabel: 'Delete Memory',
                danger: true,
                onConfirm: () => deleteMemory(memory.id),
              });
            }}
            className="inline-flex items-center gap-2 rounded-xl border border-[#FF5C7A]/30 bg-[#FF5C7A]/10 px-3.5 py-2 text-xs font-semibold text-[#FF5C7A] transition hover:bg-[#FF5C7A]/20"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete Memory
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setViewingMemoryId(null);
                focusMemoryOnTree(memory.id);
              }}
              className="inline-flex items-center gap-2 rounded-xl border border-[#45DDF5]/35 bg-[#45DDF5]/10 px-4 py-2 text-xs font-semibold text-[#45DDF5] transition hover:bg-[#45DDF5]/20"
            >
              <GitBranch className="h-3.5 w-3.5" />
              Focus in Knowledge Tree
            </button>
            <button
              type="button"
              onClick={() => setViewingMemoryId(null)}
              className="rounded-xl bg-[#7C3AED] px-4 py-2 text-xs font-semibold text-[#F7F2FF] transition hover:bg-[#A855F7]"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
