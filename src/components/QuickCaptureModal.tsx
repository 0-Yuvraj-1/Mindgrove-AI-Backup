import React, { useRef, useState } from 'react';
import {
  CheckCircle2,
  FileText,
  Globe,
  Loader2,
  PlayCircle,
  RotateCcw,
  StickyNote,
  Upload,
  X,
} from 'lucide-react';
import { useMindgrove } from '../context/MindgroveContext';
import { MAX_UPLOAD_SIZE_BYTES, resolveSupportedFileContentType } from '../lib/firestoreStore';
import {
  KNOWLEDGE_CATEGORIES,
  type KnowledgeCategory,
  type RelationshipType,
  type UploadProgressState,
} from '../types/mindgrove';
import { parseTagsInput, RootAttachmentFields } from './RootAttachmentFields';

type CaptureTab = 'note' | 'file' | 'url' | 'youtube';

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getFileFormatBadge(file: File): string {
  const name = (file.name || '').toLowerCase();
  if (name.endsWith('.pdf')) return 'PDF';
  if (name.endsWith('.docx')) return 'DOCX';
  if (name.endsWith('.md')) return 'Markdown';
  if (name.endsWith('.txt')) return 'TXT';
  if (name.endsWith('.png') || name.endsWith('.jpg') || name.endsWith('.jpeg') || name.endsWith('.webp')) {
    return 'Image';
  }
  return 'File';
}

export const QuickCaptureModal: React.FC = () => {
  const {
    workspace,
    quickCaptureOpen,
    setQuickCaptureOpen,
    ingestText,
    ingestFile,
    ingestUrl,
    setRoute,
  } = useMindgrove();

  const [tab, setTab] = useState<CaptureTab>('note');
  const [title, setTitle] = useState('');
  const [noteBody, setNoteBody] = useState('');
  const [category, setCategory] = useState<KnowledgeCategory | ''>('');
  const [urlValue, setUrlValue] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [tagsInput, setTagsInput] = useState('');
  const [attachedRootIds, setAttachedRootIds] = useState<string[]>([]);
  const [relationshipType, setRelationshipType] = useState<RelationshipType>('Related to');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<UploadProgressState | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const submittingRef = useRef(false);

  const toggleRootId = (id: string) => {
    setAttachedRootIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  if (!quickCaptureOpen) return null;

  const resetAndClose = () => {
    if (busy) return;
    setError(null);
    setUploadProgress(null);
    setQuickCaptureOpen(false);
  };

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
      setError(err instanceof Error ? err.message : 'Unsupported file selected.');
    }
  };

  const runSubmission = async () => {
    if (submittingRef.current || busy) return;
    submittingRef.current = true;
    setError(null);
    setBusy(true);
    const rootOptions = {
      title: title.trim() || undefined,
      category: category || undefined,
      tags: parseTagsInput(tagsInput),
      attachedRootIds,
      relationshipType,
    };
    try {
      if (tab === 'note') {
        await ingestText({
          ...rootOptions,
          content: noteBody,
        });
        setNoteBody('');
      } else if (tab === 'file') {
        if (!selectedFile) {
          throw new Error('Please choose a PDF, DOCX, image screenshot, TXT, or Markdown file.');
        }
        await ingestFile(
          selectedFile,
          (state) => {
            setUploadProgress(state);
          },
          rootOptions
        );
        setSelectedFile(null);
        if (fileInputRef.current) fileInputRef.current.value = '';
      } else if (tab === 'url') {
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
      setUploadProgress(null);
      setQuickCaptureOpen(false);
      setRoute('knowledge-tree');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not ingest this source.');
    } finally {
      submittingRef.current = false;
      setBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await runSubmission();
  };

  const tabs: Array<{ id: CaptureTab; label: string; icon: React.ReactNode }> = [
    { id: 'note', label: 'Note / Message', icon: <StickyNote className="h-4 w-4" /> },
    { id: 'file', label: 'PDF / DOCX / Img', icon: <Upload className="h-4 w-4" /> },
    { id: 'url', label: 'Website Link', icon: <Globe className="h-4 w-4" /> },
    { id: 'youtube', label: 'YouTube Video', icon: <PlayCircle className="h-4 w-4" /> },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#090611]/80 p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-capture-title"
    >
      <div className="mg-glass-elevated scrollbar-thin max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-3xl p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="quick-capture-title" className="text-xl font-bold text-[#F7F2FF]">
              Feed Mindgrove
            </h2>
            <p className="mt-1 text-xs text-[#C4B8D8]">
              Extract meaning, dates, people, and attach roots directly into your Knowledge Tree.
            </p>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            disabled={busy}
            className="rounded-lg p-1.5 text-[#9185A5] transition hover:bg-white/5 hover:text-[#F7F2FF] disabled:opacity-40"
            aria-label="Close capture modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              disabled={busy}
              onClick={() => {
                setTab(item.id);
                setError(null);
                setUploadProgress(null);
              }}
              className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition ${
                tab === item.id
                  ? 'border-[#45DDF5]/45 bg-[#45DDF5]/12 text-[#45DDF5]'
                  : 'border-[#755B91]/30 bg-[#100B1C] text-[#C4B8D8] hover:border-[#C084FC]/40'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {tab === 'note' && (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#C4B8D8]">
                    Title (optional)
                  </label>
                  <input
                    type="text"
                    disabled={busy}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Auto-titled by AI if blank"
                    className="w-full rounded-xl border border-[#755B91]/40 bg-[#100B1C] px-3.5 py-2 text-sm text-[#F7F2FF] placeholder-[#9185A5]/60 outline-none focus:border-[#45DDF5]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#C4B8D8]">
                    Category (optional)
                  </label>
                  <select
                    disabled={busy}
                    value={category}
                    onChange={(e) => setCategory(e.target.value as KnowledgeCategory | '')}
                    className="w-full rounded-xl border border-[#755B91]/40 bg-[#100B1C] px-3.5 py-2 text-sm text-[#F7F2FF] outline-none focus:border-[#45DDF5]"
                  >
                    <option value="">Auto-classify with Gemini</option>
                    {KNOWLEDGE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#C4B8D8]">
                  Note, Idea, or Copied Message
                </label>
                <textarea
                  rows={6}
                  required
                  disabled={busy}
                  value={noteBody}
                  onChange={(e) => setNoteBody(e.target.value)}
                  placeholder="Paste meeting notes, research thoughts, messages, or anything you want Mindgrove to remember and connect..."
                  className="w-full rounded-xl border border-[#755B91]/40 bg-[#100B1C] p-3.5 text-sm text-[#F7F2FF] placeholder-[#9185A5]/60 outline-none focus:border-[#45DDF5]"
                />
              </div>
            </>
          )}

          {tab === 'file' && (
            <div className="space-y-3">
              <label
                className={`flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#C084FC]/40 bg-[#100B1C]/80 px-6 py-9 text-center transition ${
                  busy
                    ? 'cursor-not-allowed opacity-75'
                    : 'cursor-pointer hover:border-[#45DDF5]/60'
                }`}
              >
                <FileText className="h-9 w-9 text-[#C084FC]" />
                <span className="mt-3 text-sm font-medium text-[#F7F2FF]">
                  {selectedFile
                    ? selectedFile.name
                    : 'Choose PDF, DOCX, PNG/JPG/WEBP Screenshot, TXT, or MD'}
                </span>
                <span className="mt-1 text-xs text-[#9185A5]">
                  {selectedFile
                    ? `${getFileFormatBadge(selectedFile)} · ${formatFileSize(selectedFile.size)} · Ready to upload & root`
                    : 'Maximum 10 MB · PDF, DOCX, TXT, MD, PNG, JPG, WEBP'}
                </span>
                <input
                  ref={fileInputRef}
                  type="file"
                  disabled={busy}
                  accept=".pdf,.docx,.txt,.md,.png,.jpg,.jpeg,.webp,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown,image/png,image/jpeg,image/webp"
                  className="sr-only"
                  onChange={(e) => handleSelectFile(e.target.files?.[0] || null)}
                />
              </label>

              {selectedFile && !busy && (
                <div className="flex items-center justify-between rounded-xl border border-[#755B91]/30 bg-[#100B1C]/80 px-3.5 py-2 text-xs text-[#C4B8D8]">
                  <span>
                    Selected: <strong className="text-[#F7F2FF]">{selectedFile.name}</strong> (
                    {formatFileSize(selectedFile.size)})
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      handleSelectFile(null);
                      if (fileInputRef.current) fileInputRef.current.value = '';
                    }}
                    className="font-medium text-[#9185A5] hover:text-[#FF5C7A]"
                  >
                    Clear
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

          {(tab === 'url' || tab === 'youtube') && (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#C4B8D8]">
                {tab === 'youtube' ? 'YouTube Video URL' : 'Website Article URL'}
              </label>
              <input
                type="url"
                required
                disabled={busy}
                value={urlValue}
                onChange={(e) => setUrlValue(e.target.value)}
                placeholder={
                  tab === 'youtube'
                    ? 'https://www.youtube.com/watch?v=...'
                    : 'https://example.com/article'
                }
                className="w-full rounded-xl border border-[#755B91]/40 bg-[#100B1C] px-4 py-2.5 text-sm text-[#F7F2FF] placeholder-[#9185A5]/60 outline-none focus:border-[#45DDF5]"
              />
              <p className="mt-2 text-xs text-[#9185A5]">
                {tab === 'youtube'
                  ? 'Mindgrove extracts available captions/transcripts from the video. If captions are disabled, you will see a clear explanation.'
                  : 'Mindgrove securely fetches public page text, summarizes it, and embeds it into your knowledge network.'}
              </p>
            </div>
          )}

          <RootAttachmentFields
            memories={workspace?.memories || []}
            nodes={workspace?.nodes || []}
            tagsInput={tagsInput}
            onTagsInputChange={setTagsInput}
            attachedRootIds={attachedRootIds}
            onToggleRootId={toggleRootId}
            relationshipType={relationshipType}
            onRelationshipTypeChange={setRelationshipType}
            showTitleAndCategory={tab !== 'note'}
            title={title}
            onTitleChange={setTitle}
            category={category}
            onCategoryChange={setCategory}
            disabled={busy}
            compact
          />

          {error && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#FF5C7A]/40 bg-[#FF5C7A]/12 px-3.5 py-2.5 text-xs text-[#FF5C7A]"
            >
              <span className="flex-1">{error}</span>
              {selectedFile && tab === 'file' && !busy && (
                <button
                  type="button"
                  onClick={() => void runSubmission()}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#FF5C7A]/40 bg-[#FF5C7A]/15 px-2.5 py-1 text-[11px] font-semibold text-[#F7F2FF] transition hover:bg-[#FF5C7A]/30"
                >
                  <RotateCcw className="h-3 w-3" />
                  Retry
                </button>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={resetAndClose}
              disabled={busy}
              className="rounded-xl border border-[#755B91]/40 bg-[#171126] px-4 py-2 text-sm font-medium text-[#C4B8D8] transition hover:text-[#F7F2FF] disabled:opacity-40"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#7C3AED] to-[#A855F7] px-5 py-2 text-sm font-semibold text-[#F7F2FF] shadow-[0_0_24px_rgba(168,85,247,0.3)] transition hover:brightness-110 disabled:opacity-60"
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>
                {busy
                  ? uploadProgress?.label || 'Analyzing & Rooting...'
                  : 'Root into Mindgrove'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
