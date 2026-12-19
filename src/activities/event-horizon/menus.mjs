// DOM behaviour for the menus: WAI-ARIA tabs (lobby and Settings) and the Settings dialog.
// The rules they follow (which tab an arrow key selects, which tabs exist) are in menu-state.mjs.
import { tabForKey, shownTab } from './menu-state.mjs';

// Tabs with automatic activation: one tab is in the Tab order (roving tabindex); the arrow
// keys, Home and End move between the tabs that are shown and select them. Each tab's
// aria-controls names its panel, which is hidden unless its tab is selected.
export function createTabs({ list, attr, onSelect = () => {}, doc = document }) {
  const buttons = () => [...list.querySelectorAll(`[role=tab][${attr}]`)];
  const shown = () => buttons().filter(b => !b.hidden).map(b => b.getAttribute(attr));
  let current = buttons().find(b => b.getAttribute('aria-selected') === 'true')?.getAttribute(attr) ?? shown()[0];
  function select(name, { focus = false } = {}) {
    const next = shownTab(shown(), name);
    if (!next) return;
    const previous = current;
    current = next;
    for (const button of buttons()) {
      const on = button.getAttribute(attr) === next;
      button.setAttribute('aria-selected', String(on));
      button.tabIndex = on ? 0 : -1;
      const panel = doc.getElementById(button.getAttribute('aria-controls'));
      if (panel) panel.hidden = !on;
      if (on && focus) button.focus({ preventScroll: true });
    }
    onSelect(next, previous);
  }
  list.addEventListener('click', event => {
    const button = event.target.closest('[role=tab]');
    if (button && list.contains(button)) select(button.getAttribute(attr));
  });
  list.addEventListener('keydown', event => {
    const next = tabForKey(shown(), current, event.key);
    if (!next) return;
    event.preventDefault();
    select(next, { focus: true });
  });
  return {
    select,
    get current() { return current; },
    get button() { return buttons().find(b => b.getAttribute(attr) === current) ?? null; },
    // Hide a tab that has nothing to show; when it was selected, the first shown tab takes over.
    setHidden(name, hidden) {
      const button = buttons().find(b => b.getAttribute(attr) === name);
      if (!button || button.hidden === hidden) return;
      button.hidden = hidden;
      if (hidden && current === name) select(shown()[0]);
    },
  };
}

const FOCUSABLE = 'button, [href], input, select, textarea, summary, [tabindex]';
// A modal dialog over the page: focus moves in (to `initial()`), Tab and Shift+Tab stay
// inside, Escape or a click on the backdrop closes it, and focus returns to the opener.
// `inert` (the rest of the page) is made inert while it is open.
export function createDialog({ layer, dialog, initial = () => null, inert = [], onClose = () => {}, doc = document }) {
  let opener = null, downOnBackdrop = false;
  const focusables = () => [...dialog.querySelectorAll(FOCUSABLE)].filter(node => node.tabIndex >= 0 && !node.disabled && node.getClientRects().length > 0);
  function open(from = doc.activeElement) {
    if (!layer.hidden) return;
    opener = from;
    layer.hidden = false;
    for (const node of inert) node.inert = true;
    (initial() ?? focusables()[0] ?? dialog).focus({ preventScroll: true });
  }
  function close({ restore = true } = {}) {
    if (layer.hidden) return;
    layer.hidden = true;
    for (const node of inert) node.inert = false;
    const back = opener; opener = null;
    onClose();
    if (restore && back?.isConnected && back.getClientRects().length) back.focus({ preventScroll: true });
  }
  dialog.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      // Escape closes only the dialog: the flight behind it stays paused.
      event.preventDefault(); event.stopPropagation(); close(); return;
    }
    if (event.key !== 'Tab') return;
    const list = focusables();
    if (!list.length) { event.preventDefault(); return; }
    const first = list[0], last = list[list.length - 1], at = doc.activeElement;
    if (event.shiftKey && (at === first || !dialog.contains(at))) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && (at === last || !dialog.contains(at))) { event.preventDefault(); first.focus(); }
  });
  // A press and release both on the backdrop closes it (a slider dragged outside does not).
  layer.addEventListener('pointerdown', event => { downOnBackdrop = event.target === layer; });
  layer.addEventListener('click', event => { if (event.target === layer && downOnBackdrop) close(); downOnBackdrop = false; });
  // Focus that escapes (for example to the document body after a click on text) is pulled back.
  doc.addEventListener('focusin', event => { if (!layer.hidden && !dialog.contains(event.target)) (focusables()[0] ?? dialog).focus({ preventScroll: true }); });
  return { open, close, get isOpen() { return !layer.hidden; } };
}
