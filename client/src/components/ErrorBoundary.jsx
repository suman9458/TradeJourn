import React from 'react';
import { AlertTriangle, Home, RefreshCw } from 'lucide-react';

export class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    if (process.env.NODE_ENV !== 'production') {
      console.error('ErrorBoundary caught a component error:', error, errorInfo);
    } else {
      console.error('ErrorBoundary caught a component error:', error?.name || 'RenderError');
    }
  }

  handleRetry = () => {
    this.setState({ hasError: false, error: null });
    if (typeof this.props.onReset === 'function') {
      this.props.onReset();
    }
  };

  handleReload = () => {
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  render() {
    if (this.state.hasError) {
      const containerStyle = this.props.fullScreen
        ? {
            minHeight: '100vh',
            display: 'grid',
            placeItems: 'center',
            padding: '24px',
            background: 'var(--bg-core)',
            color: 'var(--text-primary)'
          }
        : {
            margin: '28px auto',
            maxWidth: '640px',
            textAlign: 'center'
          };

      return (
        <div style={containerStyle}>
          <div className="tj-error-state" role="alert">
            <div className="tj-error-state-icon" aria-hidden="true">
              <AlertTriangle size={26} />
            </div>
            <h3 style={{ fontSize: '1.2rem', fontWeight: 800, marginBottom: '8px', color: 'var(--text-white)' }}>
              {this.props.title || 'Something went wrong'}
            </h3>
            <p
              style={{
                color: 'var(--text-secondary)',
                fontSize: '0.88rem',
                maxWidth: '460px',
                margin: '0 auto 20px',
                lineHeight: 1.55
              }}
            >
              {this.props.fallbackMessage || 'We hit a temporary display problem in this section. Your saved data is safe.'}
            </p>
            <div style={{ display: 'flex', gap: '10px', justifyContent: 'center', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={this.handleRetry}
                className="btn-primary"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '10px 18px',
                  borderRadius: '8px',
                  fontWeight: 700,
                  cursor: 'pointer'
                }}
              >
                <RefreshCw size={15} />
                <span>Try Again</span>
              </button>
              <button
                type="button"
                onClick={this.handleReload}
                className="tj-data-banner-retry"
                style={{ padding: '10px 16px', fontSize: '0.84rem' }}
              >
                <Home size={15} />
                <span>Reload Page</span>
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
