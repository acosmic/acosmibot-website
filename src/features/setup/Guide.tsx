import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import { ArrowRight, Check, Pencil, ArrowLeft, X } from 'lucide-react';
import { useGuildStore } from '@/store/guild';
import { useGuildChannels } from '@/hooks/useGuildChannels';
import { useGuildRoles } from '@/hooks/useGuildRoles';
import { RoleName } from '@/components/ui/RoleName';
import { ChannelSelect } from '@/components/ui/ChannelSelect';
import type { Review } from '@/hooks/formChanges';
import { Changes } from './Changes';
import { reportSetupIssue } from '@/lib/settingsDiagnostics';
import './setup.css';

export function step(title: string, hint: string, answer: ReactNode, field: ReactNode, issue?: string) {
  return { title, hint, answer, field, issue };
}
export function choice<T extends string>(value: T, change: (v: T) => void, items: ReadonlyArray<[T, string]>) {
  return (
    <div className="guide-choices">
      {items.map(([id, label]) => (
        <button key={id} type="button" aria-pressed={id === value} onClick={() => change(id)}>
          {label}
          {id === value && <Check size={18} />}
        </button>
      ))}
    </div>
  );
}
export function toggle(
  title: string,
  hint: string,
  value: boolean,
  change: (v: boolean) => void,
  yes = 'Enabled',
  no = 'Paused',
) {
  return step(
    title,
    hint,
    value ? yes : no,
    choice(value ? 'on' : 'off', (v) => change(v === 'on'), [
      ['on', yes],
      ['off', no],
    ]),
  );
}
export function useDestination(guildId: string, enabled = true) {
  const query = useGuildChannels(guildId);
  function channelIssue(value: string | null, required = true) {
    if (!enabled) return undefined;
    if (!value) return required ? 'Choose a destination to continue.' : undefined;
    if (query.isLoading) return 'Checking channel access…';
    if (query.isError) return 'Channel lookup failed. Retry or pause delivery.';
    if (!query.data?.some((c) => c.id === value))
      return 'Channel unavailable. Choose another destination or pause delivery.';
  }
  function destination(
    value: string | null,
    change: (id: string | null) => void,
    title = 'Where should it post?',
    empty = 'Choose a channel',
    required = true,
    hint = 'Allow Acosmibot to read, send and embed links here.',
  ) {
    const channel = query.data?.find((c) => c.id === value);
    return step(
      title,
      hint,
      channel ? '#' + channel.name : empty,
      <>
        <ChannelSelect
          required={enabled && required}
          invalid={!!channelIssue(value, required)}
          guildId={guildId}
          value={value}
          onChange={change}
          placeholder={empty}
          label="Discord channel"
        />
        {query.isError && (
          <button type="button" onClick={() => void query.refetch()}>
            Retry channel lookup
          </button>
        )}
        {!required && value && (
          <button type="button" onClick={() => change(null)}>
            Clear channel
          </button>
        )}
      </>,
      channelIssue(value, required),
    );
  }
  return { destination, channelIssue };
}
export function postingChannel(
  channels: { id: string; name: string }[],
  value: string,
  change: (id: string) => void,
  required = true,
) {
  const selected = channels.find((c) => c.id === value);
  return step(
    'Where should it go?',
    'Allow Acosmibot to read, send and embed links here.' +
      (required ? '' : ' Leave blank for a draft.'),
    selected ? '#' + selected.name : 'Draft only',
    <label>
      <span className={required ? 'required-label' : 'field-caption'}>Text channel</span>
      <select required={required} data-problem={!!((required || value) && !selected)} value={value} onChange={(e) => change(e.target.value)}>
        <option value="">Choose a channel</option>
        {channels.map((c) => (
          <option value={c.id} key={c.id}>
            #{c.name}
          </option>
        ))}
      </select>
    </label>,
    (required || value) && !selected ? 'Pick an available text channel.' : undefined,
  );
}
export function RoleNames({ ids }: { ids: string[] }) {
  const { guildId = '' } = useParams();
  const { data = [] } = useGuildRoles(guildId);
  return ids.length ? <>{ids.map((id, index) => (
    <span key={id}>{index > 0 && ', '}<RoleName role={data.find((r) => r.id === id)} /></span>
  ))}</> : <>None</>;
}

const JumpContext = createContext<((index: number, trigger: HTMLButtonElement) => void) | null>(null);

/** Open one step in the same editor used by setup and review. */
export function EditStep({ index, label }: { index: number; label: string }) {
  const jump = useContext(JumpContext);
  return (
    <button type="button" className="guide-edit-step" disabled={!jump} aria-label={label}
      onClick={(event) => jump?.(index, event.currentTarget)}>
      <Pencil size={15} aria-hidden /> Edit
    </button>
  );
}

type Submit = () => unknown;
interface Props {
  name: string;
  steps: ReturnType<typeof step>[];
  action?: string;
  state?: string;
  summary?: ReactNode;
  overview?: ReactNode;
  review?: Review;
  finish: string;
  onApply: Submit;
  onDraft?: Submit;
  onDiscard?: () => void;
  preview?: ReactNode;
  livePreview?: boolean;
  accessory?: ReactNode;
  dirty?: boolean;
  issue?: ReactNode;
  note?: string;
  busy?: boolean;
  unchanged?: boolean;
  auto?: boolean;
  startOpen?: boolean;
  onClose?: () => void;
  wide?: boolean;
  // Libraries already confirm each operation. The final step just closes the library.
  library?: boolean;
}

/** New and saved configurations use the same fields. Only the review submits. */
export function Guide({
  name,
  steps,
  action = 'Edit settings',
  state,
  summary,
  overview,
  review,
  finish,
  onApply,
  onDraft,
  onDiscard,
  preview,
  livePreview,
  accessory,
  dirty: hasDraft,
  issue,
  note,
  busy,
  unchanged,
  auto = true,
  startOpen = false,
  onClose,
  wide,
  library = false,
}: Props) {
  const guild = useGuildStore((s) => s.currentGuild);
  const location = useLocation();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef<HTMLButtonElement | null>(null);
  const label = useId();
  const [open, setOpen] = useState(startOpen);
  const [index, setIndex] = useState(0);
  const [returnToReview, setReturnToReview] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [fieldError, setFieldError] = useState('');
  const [failure, setFailure] = useState('');
  const [saved, setSaved] = useState(false);
  const pending = submitting || busy;
  const dirty = hasDraft ?? (unchanged === false || !!review?.changes.length);
  const position = reviewing ? steps.length : Math.min(index, steps.length - 1);
  const item = steps[position];
  const invalid = steps.find((s) => s.issue);
  const conflicts = review?.conflicts.length;
  const blocked = !!(pending || issue || invalid || conflicts);
  const request = new URLSearchParams(location.search).get('setup') === '1';
  const openedKey = useRef<string>();

  useEffect(() => {
    if (auto && request && openedKey.current !== location.key) {
      openedKey.current = location.key;
      setOpen(true);
    }
  }, [auto, request, location.key]);

  useEffect(() => {
    if (!open) return;
    if (!dialog.current?.open) dialog.current?.showModal();
    heading.current?.focus({ preventScroll: true });
    dialog.current?.querySelector('.guide-content')?.scrollTo(0, 0);
  }, [open, position, reviewing]);

  function go(next: number, editing = false) {
    setAttempted(false);
    setFieldError('');
    setIndex(next);
    setReviewing(next >= steps.length);
    setReturnToReview(editing);
    setFailure('');
  }

  function editStep(next: number, trigger: HTMLButtonElement) {
    if (next < 0 || next >= steps.length || pending) return;
    if (!open) returnFocus.current = trigger;
    setSaved(false);
    go(next, true);
    setOpen(true);
  }

  function advance() {
    const area = dialog.current?.querySelector<HTMLElement>('.guide-field');
    const problem = area?.querySelector<HTMLElement>(
      '[data-problem="true"], [aria-invalid="true"]:not(:disabled), input:invalid, textarea:invalid, select:invalid',
    );
    // Form controls live in a dialog, so a native form submit never runs.
    if (item.issue || problem) {
      reportSetupIssue('validation', problem ? 'invalid_field' : 'requirement', position + 1);
      setAttempted(true);
      setFieldError(problem && 'validationMessage' in problem ? String(problem.validationMessage) : '');
      const target = problem ?? area?.querySelector<HTMLElement>('[required], [aria-required="true"]');
      const control = target?.matches('input, textarea, select, button')
        ? target
        : target?.querySelector<HTMLElement>('input:not(:disabled), select, textarea, button:not(:disabled)');
      control?.focus({ preventScroll: true });
      (control ?? target ?? area?.querySelector('.guide-requirement'))?.scrollIntoView({ block: 'nearest' });
      return;
    }
    if ((returnToReview || position === steps.length - 1) && blocked && !pending) {
      if (conflicts) reportSetupIssue('conflict', 'stale', 0);
      else reportSetupIssue('validation', 'requirement', invalid ? steps.indexOf(invalid) + 1 : 0);
    }
    if (library && position === steps.length - 1) void submit(onApply);
    else go(returnToReview ? steps.length : position + 1);
  }

  function close(reset = false) {
    dialog.current?.close();
    setOpen(false);
    if (reset || (!dirty && unchanged !== undefined)) go(0);
    const trigger = returnFocus.current;
    returnFocus.current = null;
    (trigger?.isConnected && !trigger.disabled ? trigger : opener.current)?.focus({ preventScroll: true });
    onClose?.();
  }

  function discard() {
    onDiscard?.();
    setSaved(false);
    close(true);
  }

  async function submit(fn: Submit) {
    if (blocked || (unchanged && fn === onApply)) return;
    setSubmitting(true);
    setFailure('');
    try {
      const result = await fn();
      if (result === false) {
        reportSetupIssue(fn === onDraft ? 'draft' : 'save', 'rejected', 0);
        setFailure('Could not save. Check your settings and try again.');
        return;
      }
      if (fn === onApply) review?.saved?.();
      setSaved(!library);
      close(true);
    } catch (error) {
      const reference = error instanceof Error && 'requestId' in error && typeof error.requestId === 'string'
        && /^[a-f0-9]{32}$/.test(error.requestId) ? error.requestId : undefined;
      if (!reference) reportSetupIssue(fn === onDraft ? 'draft' : 'save', 'exception', 0);
      const message = error instanceof Error ? error.message : 'Could not save. Your edits are still here.';
      setFailure(reference ? message + ' Reference ' + reference.slice(0, 12) : message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="setup-entry" aria-label={name}>
      <div>
        <strong>{name}</strong>
        {state && <span data-state={state}>{state}</span>}
        {dirty && <span data-state="draft">Unsaved changes</span>}
        <small role="status">
          {dirty ? (
            overview ? 'Saved settings are shown below. Resume to review your edits.' : 'Resume to review your edits before saving.'
          ) : (
            <>
              {saved && 'Changes saved. '}
              {summary || steps[0]?.hint}
            </>
          )}
        </small>
      </div>
      <button
        className="setup-cta"
        type="button"
        ref={opener}
        disabled={pending}
        aria-haspopup="dialog"
        onClick={() => {
          setSaved(false);
          setOpen(true);
        }}
      >
        {dirty || (!open && (index > 0 || reviewing)) ? 'Resume setup' : action}
        <ArrowRight size={17} aria-hidden />
      </button>

      {overview && (
        <div className="setup-overview">
          <JumpContext.Provider value={pending || dirty ? null : editStep}>{overview}</JumpContext.Provider>
        </div>
      )}
      <dialog
        ref={dialog}
        data-setup-step={item ? position + 1 : 0}
        className={'setup-guide' + (wide ? ' setup-guide--wide' : '')}
        aria-labelledby={label}
        onCancel={(event) => {
          event.preventDefault();
          if (!pending && !dialog.current?.querySelector('[role="alertdialog"], [role="dialog"]')) close();
        }}
      >
        {open && (
          <>
            {accessory}
            <div className="guide-top">
              <span className="guide-context" title={guild?.name}>
                <span>{item ? 'Step ' + (position + 1) + ' of ' + steps.length : 'Review'}</span>
                <span>{name}</span>
              </span>
              {item && !library && (
                <button className="guide-jump" type="button" disabled={pending} onClick={() => go(steps.length)}>
                  All steps
                </button>
              )}
              <button className="guide-close" type="button" aria-label="Close and keep edits" disabled={pending} onClick={() => close()}>
                <X size={24} />
              </button>
            </div>

            <div className="guide-meter">
              <progress aria-label="Setup progress" max={steps.length} value={item ? position : steps.length} />
            </div>
            <div className="guide-content">
              <h2 id={label} tabIndex={-1} ref={heading}>
                {item?.title ?? 'Review your changes'}
              </h2>
              {item ? (
                <div key={item.title} className="guide-field" data-attempted={attempted} onChange={() => setFieldError('')}>
                  {item.hint && <p className="guide-hint">{item.hint}</p>}
                  <JumpContext.Provider value={pending ? null : editStep}>{item.field}</JumpContext.Provider>
                  {livePreview && preview && (
                    <details className="guide-preview">
                      <summary>Preview in Discord</summary>
                      {preview}
                    </details>
                  )}
                  {(item.issue || fieldError) && (
                    <p className="guide-requirement" role={attempted ? 'alert' : 'status'}>
                      {item.issue || fieldError}
                    </p>
                  )}
                </div>
              ) : (
                <>
                  {steps.map((s, i) => (
                    <button
                      className="guide-answer" data-problem={!!s.issue}
                      key={s.title}
                      type="button"
                      disabled={pending}
                      onClick={() => go(i, true)}
                    >
                      <span>
                        {s.title}
                        <strong>{s.answer}</strong>
                        {s.issue && <small>{s.issue}</small>}
                      </span>
                      <Pencil size={16} aria-hidden />
                    </button>
                  ))}
                  {!!review?.changes.length && (
                    <section aria-label="All pending changes">
                      <h3>Changes to save</h3>
                      <Changes changes={review.changes} />
                    </section>
                  )}
                  {preview && (
                    <div className="guide-preview">
                      <small>Preview · visible only to you</small>
                      {preview}
                    </div>
                  )}
                  {note && <p>{note}</p>}
                  {unchanged && <p>These settings already match the saved version.</p>}
                  {review && !!conflicts && (
                    <div role="alert">
                      Someone else changed these settings. Compare their saved values with your draft.
                      <Changes changes={review.conflicts} />
                      <button type="button" onClick={review.keepDraft}>
                        Keep my edits
                      </button>
                    </div>
                  )}
                  {invalid && <div role="alert">{invalid.issue}</div>}
                  {issue && issue !== invalid?.issue && <div role="alert">{issue}</div>}
                  {failure && <div role="alert">{failure}</div>}
                </>
              )}
            </div>

            <div className="guide-actions">
              {position > 0 && (
                <button type="button" disabled={pending} onClick={() => go(position - 1)}>
                  <ArrowLeft size={16} aria-hidden /> Back
                </button>
              )}
              {onDiscard && (dirty || startOpen) && (
                <button type="button" disabled={pending} onClick={discard}>
                  {dirty ? 'Discard' : 'Cancel'}
                </button>
              )}
              {item ? (
                <button
                  type="button"
                  className="setup-cta"
                  disabled={pending}
                  onClick={advance}
                >
                  {returnToReview || position === steps.length - 1 ? (library ? finish : 'Review') : 'Continue'}{' '}
                  <ArrowRight size={16} aria-hidden />
                </button>
              ) : (
                <>
                  {onDraft && (
                    <button type="button" disabled={blocked} onClick={() => void submit(onDraft)}>
                      Save draft
                    </button>
                  )}
                  <button
                    type="button"
                    className="setup-cta"
                    disabled={blocked || unchanged}
                    onClick={() => void submit(onApply)}
                  >
                    {pending ? 'Saving…' : finish}
                  </button>
                </>
              )}
            </div>
          </>
        )}
      </dialog>
    </section>
  );
}
