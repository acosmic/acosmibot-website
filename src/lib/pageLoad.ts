// Inlined at build time. Do not import React, configuration, fonts or route assets here.
// This must still work when one of those resources never arrives.
type Signal = 'slow' | 'stalled' | 'reload' | 'blocked' | 'recovered' | 'failed' | 'retry';
type Phase = 'startup' | 'route';
type Listener = (signal: Signal, phase: Phase) => void;

export const reloadKey = 'acosmibot_chunk_reload';

// Persist the attempt *before* navigating. A replacement document that never
// commits cannot start another reload, even if the tab was asleep for hours.
export function reloadOnce(dirty: () => boolean): boolean {
  if (dirty() || navigator.onLine === false || document.visibilityState === 'hidden') return false;
  const { pathname, search, hash } = window.location;
  if (/^\/dashboard\/?$/i.test(pathname) || search || hash) return false;
  try {
    const last = sessionStorage.getItem(reloadKey);
    if (last === 'pending' || (last && Date.now() - Number(last) < 60_000)) return false;
    sessionStorage.setItem(reloadKey, 'pending');
    if (sessionStorage.getItem(reloadKey) !== 'pending') return false;
  } catch { return false; }
  window.location.reload();
  return true;
}

declare global {
  interface Window {
    pageLoad: ReturnType<typeof installPageLoad>;
  }
}

export function installPageLoad() {
  const html = document.documentElement;
  const panel = document.getElementById('page-wait')!;
  const message = document.getElementById('page-wait-message')!;
  const retry = panel.querySelector('button')!;
  const copy = document.getElementById('initial-page');
  const initialPath = location.pathname;
  let phase: Phase = 'startup';
  let listener: Listener | undefined;
  let dirty = () => false;
  let active = false;
  let slow = false;
  let timers: number[] = [];
  const queue: Signal[] = [];

  function notify(signal: Signal) {
    try { listener?.(signal, phase); } catch { /* diagnostics are optional */ }
  }
  function emit(signal: Signal) {
    // No paths, query strings, user IDs, referrers, or form values.
    const name = 'acosmibot:load:' + phase + ':' + signal;
    performance.clearMarks(name);
    performance.mark(name);
    if (listener) notify(signal);
    else queue.push(signal);
  }
  function show(text: string, actions = false) {
    message.textContent = text;
    panel.dataset.actions = String(actions);
    retry.hidden = dirty();
    panel.hidden = false;
  }
  function recover() {
    if (!active) return false;
    const reload = reloadOnce(dirty);
    emit(reload ? 'reload' : 'blocked');
    if (reload) show('Reconnecting to Acosmibot…');
    else show(dirty() ? 'Your edits are still here. Save them before reloading.'
      : navigator.onLine === false ? 'You’re offline. Reconnect and try again.'
      : 'This page is taking too long to load.', true);
    return reload;
  }
  function start(transition = false) {
    if (initialPath !== location.pathname) copy?.remove();
    if (active) {
      if (!transition && !copy?.isConnected && panel.hidden) show('Loading Acosmibot…');
      return;
    }
    active = true;
    slow = false;
    html.dataset.pageState = 'loading';
    panel.dataset.transition = String(transition);
    if (!transition && !copy?.isConnected) show('Loading Acosmibot…');
    timers = [
      window.setTimeout(() => {
        slow = true;
        emit('slow');
        show('Loading Acosmibot…');
      }, 2000),
      window.setTimeout(() => {
        emit('stalled');
        show(navigator.onLine === false ? 'You’re offline. Reconnect and try again.'
          : 'Still connecting. You can wait or try again.', true);
      }, 5000),
      window.setTimeout(recover, 12000),
    ];
  }
  function finish(failed = false) {
    timers.forEach(id => window.clearTimeout(id));
    timers = [];
    active = false;
    html.dataset.pageState = failed ? 'failed' : 'ready';
    if (failed && copy?.isConnected) {
      show('The interactive page couldn’t load. You can still read this page.', true);
    } else {
      panel.hidden = true;
      copy?.remove();
    }
    if (failed) emit('failed');
    else {
      if (slow) emit('recovered');
      try {
        if (sessionStorage.getItem(reloadKey) === 'pending') {
          sessionStorage.setItem(reloadKey, String(Date.now()));
          if (!slow) emit('recovered');
        }
      } catch { /* blocked storage also disables automatic reload */ }
    }
    phase = 'route';
    slow = false;
  }
  retry.addEventListener('click', () => {
    if (dirty()) return show('Save your edits before reloading.', true);
    emit('retry');
    location.reload();
  });
  start();
  return {
    start, finish, recover,
    connect(check: () => boolean, report: Listener) {
      dirty = check;
      listener = report;
      queue.splice(0).forEach(notify);
    },
  };
}
