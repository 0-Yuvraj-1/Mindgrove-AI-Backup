import React, { useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { useMindgrove } from '../context/MindgroveContext';

export const ConfirmModal: React.FC = () => {
  const { confirmRequest, closeConfirm } = useMindgrove();
  const [busy, setBusy] = useState(false);

  if (!confirmRequest) return null;

  const handleConfirm = async () => {
    setBusy(true);
    try {
      await confirmRequest.onConfirm();
      closeConfirm();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#090611]/75 p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
    >
      <div className="mg-glass-elevated w-full max-w-md rounded-2xl p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-10 w-10 items-center justify-center rounded-xl border ${
                confirmRequest.danger
                  ? 'border-[#FF5C7A]/35 bg-[#FF5C7A]/15 text-[#FF5C7A]'
                  : 'border-[#C084FC]/30 bg-[#A855F7]/15 text-[#C084FC]'
              }`}
            >
              <AlertTriangle className="h-5 w-5" />
            </div>
            <h3 id="confirm-modal-title" className="text-lg font-semibold text-[#F7F2FF]">
              {confirmRequest.title}
            </h3>
          </div>
          <button
            type="button"
            onClick={closeConfirm}
            disabled={busy}
            className="rounded-lg p-1.5 text-[#9185A5] transition hover:bg-white/5 hover:text-[#F7F2FF]"
            aria-label="Close confirmation dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 text-sm leading-relaxed text-[#C4B8D8]">
          {confirmRequest.description}
        </p>

        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={closeConfirm}
            disabled={busy}
            className="rounded-xl border border-[#755B91]/40 bg-[#171126] px-4 py-2 text-sm font-medium text-[#C4B8D8] transition hover:border-[#C084FC]/40 hover:text-[#F7F2FF]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={busy}
            className={`rounded-xl px-4 py-2 text-sm font-semibold text-[#F7F2FF] transition disabled:opacity-50 ${
              confirmRequest.danger
                ? 'bg-[#FF5C7A] text-[#090611] hover:bg-[#ff738d]'
                : 'bg-[#7C3AED] hover:bg-[#A855F7]'
            }`}
          >
            {busy ? 'Working...' : confirmRequest.confirmLabel || 'Confirm'}
          </button>
        </div>
      </div>
    </div>
  );
};
