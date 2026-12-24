/**
 * Page layout for the Twitch dashboard: panels, setting rows, sized number
 * fields, expandable rows and day-grouped logs. They carry the look of the
 * Discord server pages (`features/setup/setup.css`), so pages only describe
 * their content. See `index.ts` for the catalogue.
 */
import React, { useId, useState } from 'react';
import { ChevronDown, ExternalLink, Search } from 'lucide-react';
import { NumberInput } from '@/components/ui';
import { Field, StatusChip, type FieldControlProps } from './basics';
import type { StatusTone } from './channelStatus';
import { amountChars, describeDay, formatDate, formatTime, groupByDay } from './days';
import { formatDateTime, formatRelative } from './format';

/* ── Panel ──────────────────────────────────────────────────────────────── */

export interface ToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  /** Accessible name; defaults to the panel or row title. */
  label?: string;
}

const HeadToggle: React.FC<ToggleProps & { label: string; describedBy?: string }> = ({ checked, onChange, disabled, label, describedBy }) => (
  <div className="tw-head-toggle">
    <span className={`tw-state${checked ? ' is-on' : ''}`} aria-hidden="true">{checked ? 'On' : 'Off'}</span>
    <input
      type="checkbox"
      role="switch"
      className="form-check-input"
      aria-label={label}
      aria-describedby={describedBy}
      checked={checked}
      disabled={disabled}
      onChange={(event) => onChange(event.target.checked)}
    />
  </div>
);

export interface PanelProps {
  title?: string;
  /** Soft pill after the title, e.g. `{ tone: 'active', label: 'Open' }`. */
  state?: { tone: StatusTone; label: string } | null;
  description?: React.ReactNode;
  /** Buttons at the right of the heading. */
  actions?: React.ReactNode;
  /** Master switch for what the panel configures. */
  toggle?: ToggleProps;
  /** Body without side padding, for tables and lists that run edge to edge. */
  flush?: boolean;
  tone?: 'default' | 'live' | 'danger';
  className?: string;
  children?: React.ReactNode;
}

/** The one bordered container of a Twitch page: heading, optional switch or actions, then content. */
export const Panel: React.FC<PanelProps> = ({ title, state, description, actions, toggle, flush, tone = 'default', className, children }) => {
  const id = useId().replace(/:/g, '');
  const titleId = `tw-panel-${id}`;
  const descriptionId = `${titleId}-description`;
  const hasBody = React.Children.toArray(children).length > 0;
  return (
    <section
      className={`tw-panel${tone === 'default' ? '' : ` tw-panel--${tone}`}${flush ? ' tw-panel--flush' : ''}${className ? ` ${className}` : ''}`}
      aria-labelledby={title ? titleId : undefined}
    >
      {(title || actions || toggle) && (
        <header className="tw-panel__head">
          <div className="tw-panel__copy">
            {title && (
              <div className="tw-panel__title">
                <h2 id={titleId}>{title}</h2>
                {state && <StatusChip tone={state.tone}>{state.label}</StatusChip>}
              </div>
            )}
            {description && <p id={descriptionId}>{description}</p>}
          </div>
          {toggle && <HeadToggle {...toggle} label={toggle.label ?? title ?? 'On'} describedBy={description ? descriptionId : undefined} />}
          {actions && <div className="tw-panel__actions">{actions}</div>}
        </header>
      )}
      {hasBody && <div className="tw-panel__body">{children}</div>}
    </section>
  );
};

/* ── Rows, grids, toolbars ──────────────────────────────────────────────── */

/**
 * Settings as rows: label and help on the left, a control sized to its content
 * on the right. Put `Field`, `NumberField`, `LevelSelect`, `DurationInput` and
 * `Switch` straight inside; `TemplateField` and `<Field wide>` take the full width.
 */
export const Rows: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className }) => (
  <div className={`tw-rows${className ? ` ${className}` : ''}`}>{children}</div>
);

/** Side-by-side fields whose inputs line up even when a label or help wraps. */
export const FormGrid: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className }) => (
  <div className={`tw-form-grid${className ? ` ${className}` : ''}`}>{children}</div>
);

export interface SearchFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  maxLength?: number;
}

/** Search box with its icon; the label is for screen readers. Filters as you type, or sits in a form with a Search button. */
export const SearchField: React.FC<SearchFieldProps> = ({ label, value, onChange, placeholder = label, maxLength = 100 }) => (
  <Field label={label} hideLabel className="tw-search">
    {(control) => (
      <span className="tw-search__box">
        <Search size={16} aria-hidden="true" />
        <input {...control} className="form-control" type="search" placeholder={placeholder} value={value} maxLength={maxLength}
          autoComplete="off" onChange={(event) => onChange(event.target.value)} />
      </span>
    )}
  </Field>
);

/** Link to a public page in a new tab. */
export const PublicLink: React.FC<{ to: string; children: React.ReactNode }> = ({ to, children }) => (
  <a className="tw-external" href={to} target="_blank" rel="noopener noreferrer">
    {children} <ExternalLink size={15} aria-hidden="true" /><span className="visually-hidden"> (opens in a new tab)</span>
  </a>
);

export interface PagerProps {
  /** Zero-based page. */
  page: number;
  pageSize: number;
  /** Rows on this page and in total. */
  shown: number;
  total: number;
  onPage: (page: number) => void;
}

/** "1–25 of 142" with Previous and Next, for a table footer. */
export const Pager: React.FC<PagerProps> = ({ page, pageSize, shown, total, onPage }) => (
  <div className="tw-pager">
    <span className="tw-muted">{(page * pageSize + 1).toLocaleString()}–{(page * pageSize + shown).toLocaleString()} of {total.toLocaleString()}</span>
    <span className="tw-actions">
      <button type="button" className="btn" disabled={page === 0} onClick={() => onPage(page - 1)}>Previous</button>
      <button type="button" className="btn" disabled={(page + 1) * pageSize >= total} onClick={() => onPage(page + 1)}>Next</button>
    </span>
  </div>
);

/* ── Numbers ────────────────────────────────────────────────────────────── */

export interface AmountProps extends Partial<FieldControlProps> {
  value: number | null | undefined;
  onChange: (value: number) => void;
  onEmpty?: () => void;
  min?: number;
  max?: number;
  step?: number;
  /** Shown after the number: "days", "%", "seconds". */
  unit?: string;
  placeholder?: string;
  disabled?: boolean;
  'aria-label'?: string;
}

/** Number input exactly as wide as the largest value it accepts, with its unit beside it. */
export const Amount: React.FC<AmountProps> = ({ value, onChange, onEmpty, min, max, step, unit, ...control }) => {
  const unitId = useId();
  return (
    <span className="tw-amount">
      <NumberInput
        {...control}
        className="form-control"
        style={{ '--tw-chars': amountChars(min, max, step) } as React.CSSProperties}
        min={min}
        max={max}
        step={step}
        value={value}
        aria-describedby={[control['aria-describedby'], unit ? unitId : null].filter(Boolean).join(' ') || undefined}
        onValueChange={onChange}
        onEmpty={onEmpty}
      />
      {unit && <span id={unitId} className="tw-amount__unit">{unit}</span>}
    </span>
  );
};

export interface NumberFieldProps extends Omit<AmountProps, keyof FieldControlProps | 'aria-label'> {
  label: React.ReactNode;
  help?: React.ReactNode;
  error?: React.ReactNode;
  optional?: boolean;
  id?: string;
}

/** `Field` + `Amount`. */
export const NumberField: React.FC<NumberFieldProps> = ({ label, help, error, optional, id, ...amount }) => (
  <Field label={label} help={help} error={error} optional={optional} id={id}>
    {(control) => <Amount {...control} {...amount} />}
  </Field>
);

/* ── Expandable rows ────────────────────────────────────────────────────── */

export const ExpandList: React.FC<{ children: React.ReactNode }> = ({ children }) => <div className="tw-expand-list">{children}</div>;

export interface ExpandRowProps {
  title: string;
  description?: React.ReactNode;
  /** Short current value shown beside the switch, e.g. "Timeout, 10 minutes". */
  summary?: React.ReactNode;
  toggle?: ToggleProps;
  /** Keeps the row open, e.g. while a field inside has a problem. */
  forceOpen?: boolean;
  defaultOpen?: boolean;
  children: React.ReactNode;
}

/** One feature in a list: name and switch always visible, its settings on demand. */
export const ExpandRow: React.FC<ExpandRowProps> = ({ title, description, summary, toggle, forceOpen, defaultOpen = false, children }) => {
  const [wanted, setWanted] = useState(defaultOpen);
  const open = wanted || Boolean(forceOpen);
  const bodyId = useId();
  return (
    <section className={`tw-expand${open ? ' is-open' : ''}`}>
      <div className="tw-expand__head">
        <h3>
          <button type="button" aria-expanded={open} aria-controls={open ? bodyId : undefined} onClick={() => setWanted(!open)}>
            <ChevronDown aria-hidden="true" size={18} />
            <span className="tw-expand__copy">
              <strong>{title}</strong>
              {description && <small>{description}</small>}
            </span>
          </button>
        </h3>
        {summary && <span className="tw-expand__summary">{summary}</span>}
        {toggle && <HeadToggle {...toggle} label={toggle.label ?? title} />}
      </div>
      {open && <div id={bodyId} className="tw-expand__body">{children}</div>}
    </section>
  );
};

/* ── Dates ──────────────────────────────────────────────────────────────── */

/** A date shown briefly, with the full date and time as its tooltip. */
export const When: React.FC<{ value: string | null | undefined; as?: 'date' | 'time' | 'relative'; empty?: string }> = ({ value, as = 'date', empty = '' }) => {
  if (!value) return <>{empty}</>;
  const text = as === 'time' ? formatTime(value) : as === 'relative' ? formatRelative(value) : formatDate(value);
  return <time className="tw-when" dateTime={value} title={formatDateTime(value)}>{text}</time>;
};

/* ── DayLog ─────────────────────────────────────────────────────────────── */

export interface DayLogProps<T> {
  /** Newest first. */
  items: T[];
  itemKey: (item: T) => string | number;
  at: (item: T) => string | null | undefined;
  /** The row after its time. Use `LogEntry` for the usual "who, what" layout. */
  render: (item: T) => React.ReactNode;
  /** Accessible name, e.g. "Chat log". */
  label: string;
  toolbar?: React.ReactNode;
  footer?: React.ReactNode;
  /** Shown instead of the days when there are no items. */
  empty: React.ReactNode;
  /** Announce rows that arrive by themselves. */
  live?: boolean;
  /** Time and text only, for one person's history in a drawer. */
  compact?: boolean;
}

/** A log split into days, so each row only needs its time. The day stays visible while scrolling. */
export function DayLog<T>({ items, itemKey, at, render, label, toolbar, footer, empty, live, compact }: DayLogProps<T>) {
  return (
    <section className={`tw-log${compact ? ' tw-log--compact' : ''}`} aria-label={label}>
      {toolbar && <div className="tw-log__toolbar">{toolbar}</div>}
      {items.length === 0 ? <div className="tw-log__empty">{empty}</div> : (
        <div aria-live={live ? 'polite' : undefined} aria-relevant={live ? 'additions' : undefined}>
          {groupByDay(items, at).map((day) => {
            const heading = describeDay(day.at);
            return (
              <section key={day.key} className="tw-log__day">
                <h3>{heading.label}{heading.detail && <span>{heading.detail}</span>}</h3>
                <ol>
                  {day.items.map((item) => {
                    const value = at(item);
                    return (
                      <li key={itemKey(item)}>
                        <When value={value} as="time" />
                        {render(item)}
                      </li>
                    );
                  })}
                </ol>
              </section>
            );
          })}
        </div>
      )}
      {footer && items.length > 0 && <div className="tw-log__footer">{footer}</div>}
    </section>
  );
}

export interface LogEntryProps {
  /** Who it is about. */
  name: React.ReactNode;
  /** Opens the person; renders the name as a button. */
  onOpen?: () => void;
  openLabel?: string;
  /** Small pills after the name. */
  tags?: React.ReactNode;
  children: React.ReactNode;
  actions?: React.ReactNode;
}

export const LogEntry: React.FC<LogEntryProps> = ({ name, onOpen, openLabel, tags, children, actions }) => (
  <>
    <div className="tw-log__who">
      {onOpen ? <button type="button" className="tw-log__name" aria-label={openLabel} onClick={onOpen}>{name}</button> : <span className="tw-log__name">{name}</span>}
      {tags}
    </div>
    <div className="tw-log__what">{children}</div>
    {actions && <div className="tw-log__actions">{actions}</div>}
  </>
);
