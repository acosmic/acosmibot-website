export interface Change {
  label?: string;
  path: string;
  before: unknown;
  after: unknown;
}

export interface Review {
  changes: Change[];
  conflicts: Change[];
  keepDraft: () => void;
  saved?: () => void;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

export const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

export function changesBetween(before: unknown, after: unknown, path = ''): Change[] {
  if (same(before, after)) return [];
  if (isRecord(before) && isRecord(after)) {
    const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
    return [...keys].flatMap(key => changesBetween(before[key], after[key], path ? path + '.' + key : key));
  }
  return [{path, before, after}];
}

// Reconcile against the last server snapshot, not the newly arrived data.
// Arrays are one edit unit. Index-based merging could associate a role with a different label.
export function reconcile<T>(base: T, draft: T, latest: T, previous: string[] = []) {
  const conflicts = new Set(previous);
  function merge(old: unknown, mine: unknown, remote: unknown, path: string): unknown {
    if (same(old, mine) || same(remote, mine)) return remote;
    if (same(old, remote)) return mine;
    if (isRecord(old) && isRecord(mine) && isRecord(remote)) {
      const result: Record<string, unknown> = {};
      const keys = new Set([...Object.keys(old), ...Object.keys(mine), ...Object.keys(remote)]);
      for (const key of keys) {
        const value = merge(old[key], mine[key], remote[key], path ? path + '.' + key : key);
        if (value !== undefined) result[key] = value;
      }
      return result;
    }
    conflicts.add(path);
    return mine;
  }
  const form = merge(base, draft, latest, '') as T;
  return {form, base: latest, conflicts: [...conflicts]};
}

// The server can normalize the submitted values. Only edits made after
// submission belong on top of its response, even if the refetch arrived first.
export function acknowledgeSave<T>(submitted: T, current: T, latest: T) {
  const { form } = reconcile(submitted, current, latest);
  return { form, base: latest, conflicts: [] as string[] };
}

export function combineReviews(...reviews: Review[]): Review {
  return {
    changes: reviews.flatMap(r => r.changes),
    conflicts: reviews.flatMap(r => r.conflicts),
    saved: () => reviews.forEach(r => r.saved?.()),
    keepDraft: () => reviews.forEach(r => r.keepDraft()),
  };
}
