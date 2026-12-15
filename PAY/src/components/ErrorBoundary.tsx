import React from 'react';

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
    return {
      hasError: true,
      message: error.message || 'An unexpected application error occurred.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('PayFlow ErrorBoundary caught error:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#F5F7FA] p-6">
          <div className="w-full max-w-lg border border-[#E2E8F0] bg-white p-8">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#DC2626]">
              Session Error
            </p>
            <h1 className="mt-2 font-display text-2xl font-bold text-[#0F172A]">
              Unable to complete your request
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-[#475569]">
              A data synchronization or permissions error interrupted this view. Reloading the workspace will restore your session.
            </p>
            <pre className="mt-4 max-h-36 overflow-auto border border-[#E2E8F0] bg-[#F8FAFC] p-3 font-mono text-xs text-[#334155]">
              {this.state.message}
            </pre>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-6 min-h-[42px] bg-[#003087] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#0070BA]"
            >
              Reload Workspace
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
