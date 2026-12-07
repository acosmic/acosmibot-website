import React, { useRef } from 'react';
import './Tabs.css';

export interface TabItem<T extends string> {
  id: T;
  label: string;
  /** Shows a small dot (and screen-reader text) for unsaved changes in this tab. */
  dirty?: boolean;
}

interface TabsProps<T extends string> {
  tabs: ReadonlyArray<TabItem<T>>;
  value: T;
  onChange: (id: T) => void;
  /** Accessible name of the tab list. */
  label: string;
  /** Prefix shared with the matching TabPanel ids. */
  idPrefix: string;
  /** Screen-reader text for the dirty dot. */
  dirtyLabel?: string;
}

export const tabId = (prefix: string, id: string) => `${prefix}-tab-${id}`;
export const tabPanelId = (prefix: string, id: string) => `${prefix}-panel-${id}`;

/**
 * An accessible tab list: roving tabindex, Left/Right/Home/End keys and
 * automatic activation. Render the active panel with `TabPanel`.
 */
export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  label,
  idPrefix,
  dirtyLabel = 'unsaved changes',
}: TabsProps<T>) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);

  const focusAt = (index: number) => {
    const count = tabs.length;
    const next = ((index % count) + count) % count;
    refs.current[next]?.focus();
    onChange(tabs[next].id);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    switch (event.key) {
      case 'ArrowRight': focusAt(index + 1); break;
      case 'ArrowLeft': focusAt(index - 1); break;
      case 'Home': focusAt(0); break;
      case 'End': focusAt(tabs.length - 1); break;
      default: return;
    }
    event.preventDefault();
  };

  return (
    <div className="ui-tabs" role="tablist" aria-label={label}>
      {tabs.map((tab, index) => {
        const selected = tab.id === value;
        return (
          <button
            key={tab.id}
            ref={(node) => { refs.current[index] = node; }}
            type="button"
            role="tab"
            id={tabId(idPrefix, tab.id)}
            aria-selected={selected}
            aria-controls={tabPanelId(idPrefix, tab.id)}
            tabIndex={selected ? 0 : -1}
            className={`ui-tabs__tab${selected ? ' is-active' : ''}`}
            onClick={() => onChange(tab.id)}
            onKeyDown={(event) => onKeyDown(event, index)}
          >
            <span>{tab.label}</span>
            {tab.dirty && (
              <>
                <span className="ui-tabs__dot" aria-hidden="true" />
                <span className="visually-hidden">, {dirtyLabel}</span>
              </>
            )}
          </button>
        );
      })}
    </div>
  );
}

interface TabPanelProps {
  idPrefix: string;
  id: string;
  children: React.ReactNode;
  className?: string;
}

/** The panel for the active tab. Render only the active one. */
export const TabPanel: React.FC<TabPanelProps> = ({ idPrefix, id, children, className }) => (
  <div
    role="tabpanel"
    id={tabPanelId(idPrefix, id)}
    aria-labelledby={tabId(idPrefix, id)}
    className={`ui-tabs__panel${className ? ` ${className}` : ''}`}
  >
    {children}
  </div>
);
