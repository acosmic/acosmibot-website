/** Helpers for combining TanStack Query states into one page state. */

export interface QueryState {
  isPending: boolean;
  isError: boolean;
  /** Failed without ever having loaded. A failed background refresh keeps the data that is there. */
  isLoadingError?: boolean;
  error: unknown;
  refetch: () => Promise<unknown>;
}

/**
 * One state for several queries a page needs before it can render:
 * pending while any is pending, failed when any failed (first error wins),
 * and one retry that refetches the failed ones.
 *
 *   <SectionPage title="Store" query={combineQueries(items, settings.query)}>
 */
export function combineQueries(...queries: QueryState[]): QueryState {
  const failed = queries.filter((query) => query.isError);
  const neverLoaded = failed.filter((query) => query.isLoadingError ?? true);
  return {
    isPending: queries.some((query) => query.isPending && !query.isError),
    isError: failed.length > 0,
    isLoadingError: neverLoaded.length > 0,
    error: (neverLoaded[0] ?? failed[0])?.error ?? null,
    refetch: () => Promise.all((failed.length ? failed : queries).map((query) => query.refetch())),
  };
}
