import { lazy, type ComponentType } from 'react';

// Rejected imports and hung ones share one per-tab safety guard. Do not
// reload from a global vite:preloadError listener: a late preload can belong
// to a page the user has already left.
export const reloadForNewDeploy = () => window.pageLoad.recover();

/** Vite/browser wording differs per engine; match all the known phrasings. */
export const isChunkLoadError = (error: unknown): boolean => {
  const message = error instanceof Error ? error.message : String(error ?? '');
  return /unable to preload css|failed to fetch dynamically imported module|error loading dynamically imported module|importing a module script failed|expected a javascript(?:-or-wasm)? module script|is not a valid javascript mime type/i
    .test(message);
};

export const recoverChunk = <T>(factory: () => Promise<T>) => () => {
  const page = window.location.href;
  return factory().catch((error: unknown) => {
    if (page === window.location.href && isChunkLoadError(error) && reloadForNewDeploy()) {
      return new Promise<T>(() => {}); // Wait for the replacement document.
    }
    throw error;
  });
};

/** React.lazy for route chunks: a stale-deploy failure reloads instead of
 * leaving a blank screen. */
export const lazyRoute = <T extends ComponentType<any>>(
  factory: () => Promise<{ default: T }>,
) => lazy(recoverChunk(factory));
