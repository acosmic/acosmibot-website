import React, { Component, ErrorInfo, ReactNode } from 'react';

import { reportSettingsError } from '@/lib/settingsDiagnostics';

interface Props {
  children?: ReactNode;
}

interface State {
  hasError: boolean;
  error?: Error;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    reportSettingsError('render', error);
    console.error('Uncaught error:', error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="card text-center p-5 mt-5 bg-error-dim">
          <h2 className="text-error mb-3">Something went wrong.</h2>
          <p className="text-white mb-4">
            {this.state.error?.message ?? 'An unexpected error occurred while rendering this feature.'}
          </p>
          <button
            className="btn primary"
            onClick={() => this.setState({ hasError: false })}
          >
            Try again
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
