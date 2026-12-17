import { useCallback, useMemo, useState } from 'react';
import { useUnsavedChanges } from '@/store/unsavedChanges';
import { acknowledgeSave, changesBetween, reconcile, same, type Review } from './formChanges';

export function useDirtyState<T>(initialState: T | undefined, section = '') {
  const [draft, setDraft] = useState({
    base: initialState,
    form: initialState,
    conflicts: [] as string[],
  });

  if (initialState !== undefined && !same(draft.base, initialState)) {
    setDraft(reconcile(draft.base, draft.form, initialState, draft.conflicts));
  }

  const changes = useMemo(() => changesBetween(draft.base, draft.form), [draft.base, draft.form]);
  const isDirty = changes.length > 0;
  useUnsavedChanges(isDirty);

  const setForm = useCallback((updates: Partial<T>) => {
    setDraft(current => {
      const form = current.form ? { ...current.form, ...updates } : current.form;
      const pending = changesBetween(current.base, form);
      return { ...current, form, conflicts: current.conflicts.filter(path => pending.some(c => c.path === path)) };
    });
  }, []);

  const resetForm = useCallback(() => {
    setDraft(current => ({ ...current, form: current.base, conflicts: [] }));
  }, []);

  const review: Review = {
    changes: changes.map(c => section ? {...c, path: section + '.' + c.path} : c),
    conflicts: changes.filter(c => draft.conflicts.includes(c.path)),
    saved: () => setDraft(current => acknowledgeSave(draft.form, current.form, current.base)),
    keepDraft: () => setDraft(current => ({...current, conflicts: []})),
  };

  return { form: draft.form, setForm, isDirty, resetForm, review };
}
