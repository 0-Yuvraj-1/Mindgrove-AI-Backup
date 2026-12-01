import React, { useState } from 'react';
import {
  FileText,
  Globe,
  Loader2,
  PlayCircle,
  StickyNote,
  Upload,
  X,
} from 'lucide-react';
import { useMindgrove } from '../context/MindgroveContext';
import { KNOWLEDGE_CATEGORIES, type KnowledgeCategory } from '../types/mindgrove';

type CaptureTab = 'note' | 'file' | 'url' | 'youtube';

export const QuickCaptureModal: React.FC = () => {
  const {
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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!quickCaptureOpen) return null;

  const resetAndClose = () => {
    if (busy) return;
    setError(null);
    setQuickCaptureOpen(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (tab === 'note') {
        await ingestText({
          title: title.trim() || undefined,
          content: noteBody,
          category: category || undefined,
        });
        setTitle('');
        setNoteBody('');
      } else if (tab === 'file') {
        if (!selectedFile) {
          throw new Error('Please choose a PDF, image screenshot, TXT, or Markdown file.');
        }
        await ingestFile(selectedFile);
        setSelectedFile(null);
      } else if (tab === 'url') {
        await ingestUrl({ url: urlValue, mode: 'web' });
        setUrlValue('');
      } else {
        await ingestUrl({ url: urlValue, mode: 'youtube' });
        setUrlValue('');
      }
      setQuickCaptureOpen(false);
      setRoute('knowledge-tree');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not ingest this source.');
    } finally {
      setBusy(false);
    }
  };

  const tabs: Array<{ id: CaptureTab; label: string; icon: React.ReactNode }> = [
    { id: 'note', label: 'Note / Message', icon: <StickyNote className="h-4 w-4" /> },
    { id: 'file', label: 'PDF / Image / TXT', icon: <Upload className="h-4 w-4" /> },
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
      <div className="mg-glass-elevated w-full max-w-xl rounded-3xl p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="quick-capture-title" className="text-xl font-bold text-[#F7F2FF]">
              Feed Mindgrove
            </h2>
            <p className="mt-1 text-xs text-[#C4B8D8]">
              Gemini extracts meaning, dates, people, embeddings, and grounded tree links.
            </p>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            disabled={busy}
            className="rounded-lg p-1.5 text-[#9185A5] transition hover:bg-white/5 hover:text-[#F7F2FF]"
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
                  value={noteBody}
                  onChange={(e) => setNoteBody(e.target.value)}
                  placeholder="Paste meeting notes, research thoughts, messages, or anything you want Mindgrove to remember and connect..."
                  className="w-full rounded-xl border border-[#755B91]/40 bg-[#100B1C] p-3.5 text-sm text-[#F7F2FF] placeholder-[#9185A5]/60 outline-none focus:border-[#45DDF5]"
                />
              </div>
            </>
          )}

          {tab === 'file' && (
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-[#C084FC]/40 bg-[#100B1C]/80 px-6 py-10 text-center transition hover:border-[#45DDF5]/60">
              <FileText className="h-9 w-9 text-[#C084FC]" />
              <span className="mt-3 text-sm font-medium text-[#F7F2FF]">
                {selectedFile ? selectedFile.name : 'Choose PDF, PNG/JPG/WEBP Screenshot, TXT, or MD'}
              </span>
              <span className="mt-1 text-xs text-[#9185A5]">
                {selectedFile
                  ? `${(selectedFile.size / 1024).toFixed(1)} KB · Ready for OCR & semantic embedding`
                  : 'Maximum 10 MB · Images and PDFs are read with Gemini multimodal OCR'}
              </span>
              <input
                type="file"
                accept=".pdf,.txt,.md,.png,.jpg,.jpeg,.webp,application/pdf,text/plain,text/markdown,image/png,image/jpeg,image/webp"
                className="sr-only"
                onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
              />
            </label>
          )}

          {(tab === 'url' || tab === 'youtube') && (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#C4B8D8]">
                {tab === 'youtube' ? 'YouTube Video URL' : 'Website Article URL'}
              </label>
              <input
                type="url"
                required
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

          {error && (
            <div className="rounded-xl border border-[#FF5C7A]/40 bg-[#FF5C7A]/12 px-3.5 py-2.5 text-xs text-[#FF5C7A]">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={resetAndClose}
              disabled={busy}
              className="rounded-xl border border-[#755B91]/40 bg-[#171126] px-4 py-2 text-sm font-medium text-[#C4B8D8] transition hover:text-[#F7F2FF]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#7C3AED] to-[#A855F7] px-5 py-2 text-sm font-semibold text-[#F7F2FF] shadow-[0_0_24px_rgba(168,85,247,0.3)] transition hover:brightness-110 disabled:opacity-60"
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{busy ? 'Analyzing & Rooting...' : 'Root into Mindgrove'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
