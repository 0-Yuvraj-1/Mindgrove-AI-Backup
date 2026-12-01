import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let displayMessage = error.message || 'An unexpected error occurred in Mindgrove.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string; operationType?: string; path?: string };
      if (parsed && typeof parsed.error === 'string') {
        displayMessage = `${parsed.error}${parsed.path ? ` (${parsed.operationType || 'op'} at ${parsed.path})` : ''}`;
      }
    } catch {
      // Plain error message
    }
    return { hasError: true, message: displayMessage };
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="flex min-h-screen items-center justify-center bg-[#090611] p-6 text-[#F7F2FF]">
        <div className="mg-glass-elevated w-full max-w-md rounded-3xl p-7 text-center">
          <AlertTriangle className="mx-auto h-10 w-10 text-[#FF5C7A]" />
          <h1 className="mt-4 font-['Space_Grotesk'] text-xl font-bold">
            Mindgrove Workspace Error
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-[#C4B8D8]">{this.state.message}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-6 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#7C3AED] to-[#A855F7] px-5 py-2.5 text-xs font-semibold text-[#F7F2FF] transition hover:brightness-110"
          >
            <RotateCcw className="h-4 w-4" />
            Reload Workspace
          </button>
        </div>
      </div>
    );
  }
}
