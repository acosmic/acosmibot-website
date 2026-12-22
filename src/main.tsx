import React from 'react';
import { getApiBase } from './api/client';
import { installSettingsDiagnostics, reportRouteTimeout } from './lib/settingsDiagnostics';
import ReactDOM from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import App from './App';
import 'bootstrap/dist/css/bootstrap.min.css';
import './styles/globals.css';
import { AuthSessionBootstrap } from './lib/auth';
import { AnalyticsProvider } from './components/analytics/AnalyticsProvider';
import { SeoHead } from './components/seo/SeoHead';
import { EnvironmentBanner } from './components/EnvironmentBanner';
import { hasUnsavedChanges } from './store/unsavedChanges';
import { trackEvent } from './lib/analytics';
import { NavigationGuard } from './components/NavigationGuard';

installSettingsDiagnostics(getApiBase);
window.pageLoad.connect(hasUnsavedChanges, (outcome, phase) => {
  if (outcome === 'stalled') reportRouteTimeout();
  trackEvent('page_load_recovery', { outcome, phase });
});

const queryClient = new QueryClient();

const Root = () => (
  <>
    <EnvironmentBanner />
    <AuthSessionBootstrap />
    <SeoHead />
    <NavigationGuard />
    <AnalyticsProvider>
      <App />
    </AnalyticsProvider>
  </>
);

// A data router is required for useBlocker (NavigationGuard). App keeps its
// descendant <Routes>, mounted under a single splat route.
const router = createBrowserRouter([{ path: '*', element: <Root /> }]);

// React can keep the previous page visible throughout a transition, never
// mounting a Suspense fallback. Watch committed history changes too. A blocked
// navigation keeps its key, so a dirty form's confirmation is left alone.
let key = router.state.location.key;
router.subscribe(({ location }) => {
  if (key === location.key) return;
  key = location.key;
  window.pageLoad.start(true);
});

function mount() {
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} future={{ v7_startTransition: true }} />
      </QueryClientProvider>
    </React.StrictMode>
  );
}

// The shell remains usable if the entry stylesheet is late or missing.
const style = document.querySelector<HTMLLinkElement>('link[data-app-style]');
if (style && style.media !== 'all') {
  style.addEventListener('load', mount, { once: true });
} else {
  mount();
}
