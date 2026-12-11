import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string | null;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: null };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const raw = error instanceof Error ? error.message : String(error);
    return {
      hasError: true,
      errorMessage: raw || 'Something went wrong while rendering the page.',
    };
  }

  override componentDidCatch(error: unknown, info: React.ErrorInfo): void {
    console.error('ORBIA ErrorBoundary caught:', error, info.componentStack);
  }

  override render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen bg-[var(--nv-paper)] text-[var(--nv-ink)] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-3xl bg-[var(--nv-surface)] border border-[var(--nv-border-strong)] p-7 space-y-4 text-center">
          <h1 className="font-serif-editorial text-3xl font-normal">
            We hit an unexpected pause
          </h1>
          <p className="text-sm text-[var(--nv-muted)] leading-relaxed">
            Your bag and workspace remain safe. Refresh the view or return to the storefront.
          </p>
          {this.state.errorMessage && (
            <p className="text-xs font-mono text-[var(--nv-muted)] bg-[var(--nv-paper)] border border-[var(--nv-border)] rounded-xl p-3 break-words">
              {this.state.errorMessage}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-[44px] px-5 rounded-full bg-[var(--nv-accent)] text-[var(--nv-accent-ink)] text-sm font-medium cursor-pointer"
            >
              Reload page
            </button>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, errorMessage: null })}
              className="min-h-[44px] px-5 rounded-full border border-[var(--nv-border-strong)] text-sm font-medium cursor-pointer"
            >
              Try again
            </button>
          </div>
        </div>
      </div>
    );
  }
}
