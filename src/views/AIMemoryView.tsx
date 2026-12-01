import React, { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  FileImage,
  FileText,
  GitBranch,
  Globe,
  Loader2,
  PlayCircle,
  RotateCcw,
  Search,
  Sparkles,
  StickyNote,
  Trash2,
  Upload,
} from 'lucide-react';
import { useMindgrove } from '../context/MindgroveContext';
import { formatShortDate } from '../lib/api';
import { MAX_UPLOAD_SIZE_BYTES, resolveSupportedFileContentType } from '../lib/firestoreStore';
import {
  KNOWLEDGE_CATEGORIES,
  type KnowledgeCategory,
  type MemorySourceType,
  type RelationshipType,
  type UploadProgressState,
} from '../types/mindgrove';
import { parseTagsInput, RootAttachmentFields } from '../components/RootAttachmentFields';

type IngestMode = 'note' | 'file' | 'url' | 'youtube';

const SOURCE_BADGE: Record<MemorySourceType, string> = {
  pdf: 'PDF',
  txt: 'TXT / MD',
  docx: 'DOCX',
  note: 'Note',
  image: 'Image OCR',
  url: 'Web Link',
  youtube: 'YouTube',
};

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const AIMemoryView: React.FC = () => {
  const {
    workspace,
    ingestText,
    ingestFile,
    ingestUrl,
    deleteMemory,
    setViewingMemoryId,
    focusMemoryOnTree,
    requestConfirm,
  } = useMindgrove();

  const [mode, setMode] = useState<IngestMode>('note');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [category, setCategory] = useState<KnowledgeCategory | ''>('');
  const [urlValue, setUrlValue] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [tagsInput, setTagsInput] = useState('');
  const [attachedRootIds, setAttachedRootIds] = useState<string[]>([]);
  const [relationshipType, setRelationshipType] = useState<RelationshipType>('Related to');
  const [dragActive, setDragActive] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<UploadProgressState | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const submittingRef = useRef(false);

  const [libraryQuery, setLibraryQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<KnowledgeCategory | 'All'>('All');

  const memories = workspace?.memories || [];
  const nodes = workspace?.nodes || [];

  const toggleRootId = (id: string) => {
    setAttachedRootIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const filteredMemories = useMemo(() => {
    const q = libraryQuery.trim().toLowerCase();
    return memories.filter((m) => {
      if (categoryFilter !== 'All' && m.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        m.title.toLowerCase().includes(q) ||
        m.summary.toLowerCase().includes(q) ||
        m.sourceLabel.toLowerCase().includes(q) ||
        m.topics.some((t) => t.toLowerCase().includes(q)) ||
        m.people.some((p) => p.toLowerCase().includes(q))
      );
    });
  }, [memories, libraryQuery, categoryFilter]);

  const handleSelectFile = (file: File | null) => {
    setError(null);
    setUploadProgress(null);
    if (!file) {
      setSelectedFile(null);
      return;
    }
    try {
      resolveSupportedFileContentType(file);
      if (file.size <= 0) {
        throw new Error('The selected file is empty (0 bytes).');
      }
      if (file.size > MAX_UPLOAD_SIZE_BYTES) {
        throw new Error('File exceeds the 10 MB maximum upload limit.');
      }
      setSelectedFile(file);
    } catch (err) {
      setSelectedFile(null);
      setError(err instanceof Error ? err.message : 'Unsupported file format.');
    }
  };

  const runIngest = async () => {
    if (submittingRef.current || submitting) return;
    submittingRef.current = true;
    setError(null);
    setSubmitting(true);
    const rootOptions = {
      title: title.trim() || undefined,
      category: category || undefined,
      tags: parseTagsInput(tagsInput),
      attachedRootIds,
      relationshipType,
    };
    try {
      if (mode === 'note') {
        await ingestText({
          ...rootOptions,
          content,
        });
        setContent('');
      } else if (mode === 'file') {
        if (!selectedFile) {
          throw new Error('Select or drop a PDF, DOCX, image, TXT, or Markdown file first.');
        }
        await ingestFile(
          selectedFile,
          (state) => {
            setUploadProgress(state);
          },
          rootOptions
        );
        setSelectedFile(null);
        setUploadProgress(null);
        if (fileInputRef.current) fileInputRef.current.value = '';
      } else if (mode === 'url') {
        await ingestUrl({ ...rootOptions, url: urlValue, mode: 'web' });
        setUrlValue('');
      } else {
        await ingestUrl({ ...rootOptions, url: urlValue, mode: 'youtube' });
        setUrlValue('');
      }
      setTitle('');
      setCategory('');
      setTagsInput('');
      setAttachedRootIds([]);
      setRelationshipType('Related to');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Memory ingestion failed.');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleIngest = async (e: React.FormEvent) => {
    e.preventDefault();
    await runIngest();
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    if (submitting) return;
    const file = e.dataTransfer.files?.[0];
    if (file) {
      setMode('file');
      handleSelectFile(file);
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6 lg:p-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#F7F2FF] sm:text-3xl">AI Memory Ingestion</h1>
          <p className="mt-1 text-sm text-[#C4B8D8]">
            Feed PDFs, screenshots, notes, messages, webpages, and YouTube links. Gemini
            extracts entities, builds vector embeddings, detects deadlines, and grows new branches.
          </p>
        </div>
        <div className="mg-glass rounded-2xl px-4 py-2 text-xs text-[#C4B8D8]">
          <span className="font-semibold text-[#45DDF5]">{memories.length}</span> stored memories
          ·{' '}
          <span className="font-semibold text-[#C084FC]">
            {memories.filter((m) => m.hasEmbedding).length}
          </span>{' '}
          vector-indexed
        </div>
      </div>

      {/* Ingestion Workbench */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="mg-glass rounded-3xl p-5 sm:p-6 lg:col-span-5">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#45DDF5]">
            <Sparkles className="h-4 w-4" />
            Feed New Knowledge
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-2">
            {(
              [
                { id: 'note', label: 'Note / Message', icon: <StickyNote className="h-4 w-4" /> },
                { id: 'file', label: 'PDF / DOCX / Img', icon: <FileImage className="h-4 w-4" /> },
                { id: 'url', label: 'Website Link', icon: <Globe className="h-4 w-4" /> },
                { id: 'youtube', label: 'YouTube Link', icon: <PlayCircle className="h-4 w-4" /> },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                disabled={submitting}
                onClick={() => {
                  setMode(item.id);
                  setError(null);
                  setUploadProgress(null);
                }}
                className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-medium transition ${
                  mode === item.id
                    ? 'border-[#45DDF5]/50 bg-[#45DDF5]/12 text-[#45DDF5]'
                    : 'border-[#755B91]/30 bg-[#100B1C] text-[#C4B8D8] hover:border-[#C084FC]/40'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            ))}
          </div>

          <form onSubmit={handleIngest} className="mt-4 space-y-4">
            {mode === 'note' && (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Title (optional)"
                    className="rounded-xl border border-[#755B91]/40 bg-[#100B1C] px-3.5 py-2 text-sm text-[#F7F2FF] placeholder-[#9185A5]/60 outline-none focus:border-[#45DDF5]"
                  />
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as KnowledgeCategory | '')}
                    className="rounded-xl border border-[#755B91]/40 bg-[#100B1C] px-3.5 py-2 text-sm text-[#F7F2FF] outline-none focus:border-[#45DDF5]"
                  >
                    <option value="">Auto-categorize with Gemini</option>
                    {KNOWLEDGE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <textarea
                  rows={7}
                  required
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="Paste meeting transcripts, copied messages, lecture takeaways, or project ideas..."
                  className="w-full rounded-xl border border-[#755B91]/40 bg-[#100B1C] p-3.5 text-sm text-[#F7F2FF] placeholder-[#9185A5]/60 outline-none focus:border-[#45DDF5]"
                />
              </>
            )}

            {mode === 'file' && (
              <div className="space-y-3">
                <label
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (!submitting) setDragActive(true);
                  }}
                  onDragLeave={() => setDragActive(false)}
                  onDrop={handleDrop}
                  className={`flex flex-col items-center justify-center rounded-2xl border border-dashed px-6 py-10 text-center transition ${
                    submitting
                      ? 'cursor-not-allowed border-[#755B91]/30 bg-[#100B1C]/60 opacity-75'
                      : dragActive
                        ? 'cursor-pointer border-[#45DDF5] bg-[#45DDF5]/10'
                        : 'cursor-pointer border-[#C084FC]/40 bg-[#100B1C]/80 hover:border-[#45DDF5]/60'
                  }`}
                >
                  <Upload className="h-9 w-9 text-[#C084FC]" />
                  <span className="mt-3 text-sm font-medium text-[#F7F2FF]">
                    {selectedFile
                      ? selectedFile.name
                      : 'Drop PDF, DOCX, Screenshot (PNG/JPG/WEBP), TXT, or MD'}
                  </span>
                  <span className="mt-1 text-xs text-[#9185A5]">
                    {selectedFile
                      ? `${formatFileSize(selectedFile.size)} · Ready to upload & extract`
                      : 'Max 10 MB · PDF, DOCX, TXT, MD & Image OCR'}
                  </span>
                  <input
                    ref={fileInputRef}
                    type="file"
                    disabled={submitting}
                    accept=".pdf,.docx,.txt,.md,.png,.jpg,.jpeg,.webp,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown,image/png,image/jpeg,image/webp"
                    className="sr-only"
                    onChange={(e) => handleSelectFile(e.target.files?.[0] || null)}
                  />
                </label>

                {selectedFile && !submitting && (
                  <div className="flex items-center justify-between rounded-xl border border-[#755B91]/30 bg-[#100B1C]/80 px-3.5 py-2 text-xs text-[#C4B8D8]">
                    <span className="truncate">
                      Selected: <strong className="text-[#F7F2FF]">{selectedFile.name}</strong> (
                      {formatFileSize(selectedFile.size)})
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        handleSelectFile(null);
                        if (fileInputRef.current) fileInputRef.current.value = '';
                      }}
                      className="ml-2 shrink-0 font-medium text-[#9185A5] hover:text-[#FF5C7A]"
                    >
                      Remove
                    </button>
                  </div>
                )}

                {uploadProgress && uploadProgress.stage !== 'error' && (
                  <div className="rounded-xl border border-[#45DDF5]/35 bg-[#100B1C]/90 p-3.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="flex items-center gap-2 font-semibold text-[#F7F2FF]">
                        {uploadProgress.stage === 'completed' ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-[#55D6A5]" />
                        ) : (
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#45DDF5]" />
                        )}
                        {uploadProgress.label}
                      </span>
                      <span className="font-mono text-[11px] text-[#45DDF5]">
                        {uploadProgress.progress}%
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#211831]">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#7C3AED] to-[#45DDF5] transition-all duration-300"
                        style={{ width: `${uploadProgress.progress}%` }}
                      />
                    </div>
                    {uploadProgress.detail && (
                      <p className="mt-1.5 text-[11px] text-[#9185A5]">{uploadProgress.detail}</p>
                    )}
                  </div>
                )}
              </div>
            )}

            {(mode === 'url' || mode === 'youtube') && (
              <div>
                <input
                  type="url"
                  required
                  value={urlValue}
                  onChange={(e) => setUrlValue(e.target.value)}
                  placeholder={
                    mode === 'youtube'
                      ? 'https://www.youtube.com/watch?v=...'
                      : 'https://example.com/research-article'
                  }
                  className="w-full rounded-xl border border-[#755B91]/40 bg-[#100B1C] px-4 py-2.5 text-sm text-[#F7F2FF] placeholder-[#9185A5]/60 outline-none focus:border-[#45DDF5]"
                />
                <p className="mt-2 text-xs leading-relaxed text-[#9185A5]">
                  {mode === 'youtube'
                    ? 'Extracts official captions/transcript tracks when available. If transcripts are unavailable on YouTube, Mindgrove reports it clearly.'
                    : 'Fetches readable public webpage text, summarizes key points, and links related concepts.'}
                </p>
              </div>
            )}

            <RootAttachmentFields
              memories={memories}
              nodes={nodes}
              tagsInput={tagsInput}
              onTagsInputChange={setTagsInput}
              attachedRootIds={attachedRootIds}
              onToggleRootId={toggleRootId}
              relationshipType={relationshipType}
              onRelationshipTypeChange={setRelationshipType}
              showTitleAndCategory={mode !== 'note'}
              title={title}
              onTitleChange={setTitle}
              category={category}
              onCategoryChange={setCategory}
              disabled={submitting}
              compact
            />

            {error && (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#FF5C7A]/40 bg-[#FF5C7A]/12 px-3.5 py-2.5 text-xs text-[#FF5C7A]"
              >
                <span className="flex-1">{error}</span>
                {selectedFile && mode === 'file' && !submitting && (
                  <button
                    type="button"
                    onClick={() => void runIngest()}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#FF5C7A]/40 bg-[#FF5C7A]/15 px-2.5 py-1 text-[11px] font-semibold text-[#F7F2FF] transition hover:bg-[#FF5C7A]/30"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Retry
                  </button>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#7C3AED] to-[#A855F7] px-4 py-3 text-sm font-semibold text-[#F7F2FF] shadow-[0_0_24px_rgba(168,85,247,0.3)] transition hover:brightness-110 disabled:opacity-60"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>
                {submitting
                  ? uploadProgress?.label || 'Extracting & Embedding...'
                  : 'Process & Root Memory'}
              </span>
            </button>
          </form>
        </div>

        {/* Stored Memory Library */}
        <div className="space-y-4 lg:col-span-7">
          <div className="mg-glass flex flex-col gap-3 rounded-2xl p-4 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#9185A5]" />
              <input
                type="text"
                value={libraryQuery}
                onChange={(e) => setLibraryQuery(e.target.value)}
                placeholder="Filter memories by title, topic, person, or source..."
                className="w-full rounded-xl border border-[#755B91]/35 bg-[#100B1C] py-2 pr-3 pl-9 text-xs text-[#F7F2FF] placeholder-[#9185A5] outline-none focus:border-[#45DDF5]"
              />
            </div>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as KnowledgeCategory | 'All')}
              className="rounded-xl border border-[#755B91]/35 bg-[#100B1C] px-3 py-2 text-xs text-[#F7F2FF] outline-none focus:border-[#45DDF5]"
            >
              <option value="All">All Categories ({memories.length})</option>
              {KNOWLEDGE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          {filteredMemories.length === 0 ? (
            <div className="mg-glass rounded-3xl p-10 text-center text-sm text-[#9185A5]">
              {memories.length === 0
                ? 'No memories stored yet. Use the form on the left to ingest your first document, note, image, or link.'
                : 'No memories matched your current filter.'}
            </div>
          ) : (
            <div className="space-y-3">
              {filteredMemories.map((memory) => (
                <article
                  key={memory.id}
                  className="mg-glass rounded-2xl p-4 transition hover:border-[#C084FC]/40"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span className="rounded-md border border-[#C084FC]/30 bg-[#A855F7]/15 px-2 py-0.5 font-medium text-[#C084FC]">
                          {memory.category}
                        </span>
                        <span className="rounded-md bg-[#100B1C] px-2 py-0.5 text-[#9185A5]">
                          {SOURCE_BADGE[memory.sourceType]}
                        </span>
                        <span className="text-[#9185A5]">{formatShortDate(memory.createdAt)}</span>
                        {memory.isSeededExample && (
                          <span className="rounded-md border border-[#45DDF5]/30 bg-[#45DDF5]/10 px-1.5 py-0.5 text-[#45DDF5]">
                            Starter Example
                          </span>
                        )}
                      </div>
                      <h2 className="mt-2 text-base font-bold text-[#F7F2FF]">{memory.title}</h2>
                      <p className="mt-1 text-xs leading-relaxed text-[#C4B8D8]">
                        {memory.summary}
                      </p>
                    </div>
                  </div>

                  {(memory.topics.length > 0 || memory.people.length > 0) && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {memory.topics.map((topic) => (
                        <span
                          key={topic}
                          className="rounded-md border border-[#755B91]/30 bg-[#100B1C] px-2 py-0.5 text-[11px] text-[#C4B8D8]"
                        >
                          #{topic}
                        </span>
                      ))}
                      {memory.people.map((person) => (
                        <span
                          key={person}
                          className="rounded-md border border-[#E879F9]/30 bg-[#E879F9]/10 px-2 py-0.5 text-[11px] text-[#E879F9]"
                        >
                          @{person}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#755B91]/20 pt-3">
                    <span className="text-xs text-[#9185A5]">
                      {memory.connections.length} grounded link
                      {memory.connections.length === 1 ? '' : 's'} · {memory.sourceLabel}
                    </span>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setViewingMemoryId(memory.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#755B91]/35 bg-[#100B1C] px-2.5 py-1.5 text-xs font-medium text-[#F7F2FF] transition hover:border-[#C084FC]/50"
                      >
                        <FileText className="h-3.5 w-3.5" />
                        Open Source
                      </button>
                      <button
                        type="button"
                        onClick={() => focusMemoryOnTree(memory.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#45DDF5]/35 bg-[#45DDF5]/10 px-2.5 py-1.5 text-xs font-medium text-[#45DDF5] transition hover:bg-[#45DDF5]/20"
                      >
                        <GitBranch className="h-3.5 w-3.5" />
                        Tree Node
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          requestConfirm({
                            title: 'Delete memory?',
                            description: `Permanently remove "${memory.title}" from your Mindgrove network?`,
                            confirmLabel: 'Delete',
                            danger: true,
                            onConfirm: () => deleteMemory(memory.id),
                          })
                        }
                        className="rounded-lg p-1.5 text-[#9185A5] transition hover:bg-[#FF5C7A]/12 hover:text-[#FF5C7A]"
                        aria-label={`Delete ${memory.title}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
