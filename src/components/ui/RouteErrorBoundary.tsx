import { Component, type ErrorInfo, type ReactNode } from 'react';
import { RefreshCw, TriangleAlert } from 'lucide-react';
import { CenteredMessage } from './CenteredMessage';
import { isChunkLoadError } from '../../lib/versionSkew';

import { reportSettingsError } from '@/lib/settingsDiagnostics';

interface Props {
  children?: ReactNode;
}

interface State {
  error?: Error;
}

/** Catches route-chunk failures that survived the automatic reload in
 * versionSkew, so a stale tab shows a reload prompt instead of a blank page. */
export class RouteErrorBoundary extends Component<Props, State> {
  public state: State = {};

  public static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    window.pageLoad.finish(true);
    reportSettingsError(isChunkLoadError(error) ? 'chunk' : 'render', error);
    console.error('Route failed to render:', error, errorInfo);
  }

  public render() {
    const { error } = this.state;
    if (!error) return this.props.children;

    const stale = isChunkLoadError(error);
    return (
      <div className="container" style={{ paddingTop: '40px' }}>
        <CenteredMessage
          icon={stale ? <RefreshCw aria-hidden="true" size={32} /> : <TriangleAlert aria-hidden="true" size={32} />}
          title={stale ? 'This page couldn’t load' : 'Something went wrong'}
          subtitle={stale
            ? 'Check your connection and try again.'
            : error.message}
        />
        <div style={{ textAlign: 'center' }}>
          <button className="btn primary" onClick={() => window.location.reload()}>
            Retry
          </button>
          <a className="btn" href="/status" target="_blank" rel="noopener">System status</a>
        </div>
      </div>
    );
  }
}
