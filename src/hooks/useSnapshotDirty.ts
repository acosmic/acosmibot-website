import { useState } from 'react';
import { useUnsavedChanges } from '@/store/unsavedChanges';

/** Reset the baseline only when a new record has been hydrated into the editor. */
export function useSnapshotDirty(snapshot: string, ready: boolean, revision: string) {
  const [baseline, setBaseline] = useState<{ revision: string; snapshot: string }>();
  if (!ready && baseline) setBaseline(undefined);
  if (ready && revision !== baseline?.revision) setBaseline({ revision, snapshot });
  const isDirty = ready && baseline?.revision === revision && snapshot !== baseline.snapshot;
  useUnsavedChanges(isDirty);
  return isDirty;
}
