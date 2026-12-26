import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false, errorMessage: '' };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error instanceof Error ? error.message : 'Unexpected display error',
    };
  }

  private handleExportLocal = () => {
    try {
      const raw =
        window.localStorage.getItem('expend_ledger_state_v2') ||
        window.localStorage.getItem('expend_ledger_state_v1') ||
        '{}';
      const blob = new Blob([raw], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `expend-recovery-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      // Ignore fallback export failure
    }
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }
    return (
      <main
        style={{
          minHeight: '100dvh',
          display: 'grid',
          placeItems: 'center',
          padding: 24,
          background: '#0b0b0d',
          color: '#f5f5f8',
          fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
          textAlign: 'center',
        }}
      >
        <div
          style={{
            width: '100%',
            maxWidth: 380,
            background: '#141418',
            borderRadius: 28,
            padding: '28px 24px',
            border: '1px solid rgba(255,255,255,0.08)',
          }}
        >
          <h1 style={{ margin: 0, fontSize: 21, fontWeight: 800, letterSpacing: '-0.02em' }}>
            Something tripped up
          </h1>
          <p style={{ margin: '10px 0 0', fontSize: 13.5, color: 'rgba(245,245,248,0.62)', lineHeight: 1.5 }}>
            Your ledger data is safe on device. Reload to recover, or save a local backup copy first.
          </p>
          {this.state.errorMessage && (
            <p
              style={{
                margin: '12px 0 0',
                padding: '8px 12px',
                borderRadius: 12,
                background: '#1d1d23',
                fontSize: 11.5,
                color: 'rgba(245,245,248,0.5)',
                wordBreak: 'break-word',
              }}
            >
              {this.state.errorMessage.slice(0, 160)}
            </p>
          )}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 20 }}>
            <button
              type="button"
              onClick={() => window.location.reload()}
              style={{
                minHeight: 48,
                borderRadius: 999,
                border: 0,
                background: '#f4f4f6',
                color: '#0b0b0d',
                fontWeight: 700,
                fontSize: 14.5,
                cursor: 'pointer',
              }}
            >
              Reload expend
            </button>
            <button
              type="button"
              onClick={this.handleExportLocal}
              style={{
                minHeight: 44,
                borderRadius: 999,
                border: 0,
                background: '#1d1d23',
                color: '#f5f5f8',
                fontWeight: 600,
                fontSize: 13.5,
                cursor: 'pointer',
              }}
            >
              Save backup JSON
            </button>
          </div>
        </div>
      </main>
    );
  }
}
