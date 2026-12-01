import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { streamAlertsApi, StreamAlertCopyDesignResult, StreamAlertDesign, StreamAlertType, StreamAlertVariation } from '@/api/streamAlerts';
import { plainError } from '@/utils/streamAlertAccounts';
import { alertsQueryKey, kindsFor, templateVariables } from '@/utils/streamAlertBox';
import { KIND_LABELS, mapDesignToKind } from '@/utils/streamAlertDesigns';
import { SettingsCard } from './LookForm';

/** "New sub", "New sub and Raid", "New sub, Raid and Bits". */
function listKinds(kinds: readonly StreamAlertType[]): string {
  const labels = kinds.map((kind) => KIND_LABELS[kind] ?? kind);
  return labels.length <= 1 ? labels.join('') : `${labels.slice(0, -1).join(', ')} and ${labels[labels.length - 1]}`;
}

/**
 * "Copy this design to…": puts the saved custom design into other alerts' own looks, with the
 * name placeholder changed to theirs. Alerts that lack a placeholder the design uses are skipped
 * (and greyed out here beforehand). Runs only after a confirm step that lists the alerts.
 */
export const CopyDesignCard: React.FC<{
  accountId: number;
  kind: StreamAlertType;
  legacy: boolean;
  /** The variation on screen, or null for the alert's own look. */
  variation: StreamAlertVariation | null;
  design: StreamAlertDesign;
  /** Unsaved changes: the server copies the saved design, so they have to be saved first. */
  dirty: boolean;
  allowed?: Partial<Record<StreamAlertType, string[]>>;
}> = ({ accountId, kind, legacy, variation, design, dirty, allowed }) => {
  const queryClient = useQueryClient();
  const [ticked, setTicked] = useState<StreamAlertType[]>([]);
  const [confirming, setConfirming] = useState(false);
  const [result, setResult] = useState<StreamAlertCopyDesignResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const targets = kindsFor(legacy).filter((item) => item !== kind).map((target) => ({
    kind: target,
    reason: mapDesignToKind(design, kind, target, templateVariables(target, allowed?.[target])).reason,
  }));
  const chosen = ticked.filter((item) => targets.some((target) => target.kind === item && !target.reason));

  const copy = useMutation({
    mutationFn: () => streamAlertsApi.copyDesign(accountId, kind, chosen, variation?.id ?? null),
    onMutate: () => { setError(null); setResult(null); },
    onSuccess: (answer) => {
      setConfirming(false);
      setTicked([]);
      setResult(answer);
      queryClient.invalidateQueries({ queryKey: alertsQueryKey(accountId) });
    },
    onError: (failure) => { setConfirming(false); setError(`Nothing was copied: ${plainError(failure)}`); },
  });

  return (
    <SettingsCard
      title="Copy this design to…"
      id={`stream-${kind}-copy-title`}
      about="Puts this design into the own look of other alerts. The name placeholder becomes theirs, so {follower} turns into {subscriber}. Their variations do not change."
    >
      <fieldset className="stream-box__ticks" aria-labelledby={`stream-${kind}-copy-title`}>
        {targets.map((target) => (
          <label key={target.kind} className="stream-props__check">
            <input
              type="checkbox"
              checked={ticked.includes(target.kind) && !target.reason}
              disabled={Boolean(target.reason) || copy.isPending}
              onChange={(event) => setTicked((list) => (event.target.checked ? [...list, target.kind] : list.filter((item) => item !== target.kind)))}
            />
            <span>
              {KIND_LABELS[target.kind]}
              {target.reason && <small className="stream-props__hint"> Not possible: {target.reason}</small>}
            </span>
          </label>
        ))}
      </fieldset>
      {dirty && <p className="stream-props__hint">Save your changes first: the saved design is the one that gets copied.</p>}
      {!confirming && (
        <div className="stream-accounts__buttons">
          <button type="button" disabled={dirty || chosen.length === 0 || copy.isPending} onClick={() => { setResult(null); setError(null); setConfirming(true); }}>
            {chosen.length === 0 ? 'Copy to the ticked alerts' : `Copy to ${chosen.length} ${chosen.length === 1 ? 'alert' : 'alerts'}`}
          </button>
        </div>
      )}
      {confirming && (
        <div className="stream-accounts__confirm" role="group" aria-label="Confirm copying the design">
          <strong>Copy this design to {listKinds(chosen)}?</strong>
          <p>Their own look becomes this custom design, replacing what they show now. Their variations do not change.</p>
          <div className="stream-accounts__buttons">
            <button type="button" className="is-primary" disabled={copy.isPending} onClick={() => copy.mutate()}>
              {copy.isPending ? 'Copying…' : 'Yes, copy it'}
            </button>
            <button type="button" autoFocus disabled={copy.isPending} onClick={() => setConfirming(false)}>Cancel</button>
          </div>
        </div>
      )}
      {result && (
        <div role="status">
          {result.copied.length > 0 && <p className="stream-accounts__notice is-ok">Copied to {listKinds(result.copied)}. OBS uses it now.</p>}
          {result.copied.length === 0 && <p className="stream-accounts__notice is-error">Nothing was copied.</p>}
          {result.skipped.map((item) => (
            <p key={item.kind} className="stream-accounts__notice is-error">{KIND_LABELS[item.kind] ?? item.kind} was skipped. {item.reason}</p>
          ))}
        </div>
      )}
      {error && <p className="stream-accounts__notice is-error" role="alert">{error}</p>}
    </SettingsCard>
  );
};
