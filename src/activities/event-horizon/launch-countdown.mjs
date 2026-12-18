// The 3-2-1 before a flight. The course card stays up on the ready screen until the
// pilot presses; this then counts down and starts the flight. Presentation and timing
// only: the simulation does not run until `onGo`, so the count costs no flight time.
export const COUNTDOWN_SECONDS = 3;

// onTick(n) is called for 3, 2, 1 (one second apart), then onGo(). `cancel` stops it
// silently. `start` does nothing while a count is already running.
export function createCountdown({ seconds = COUNTDOWN_SECONDS, onTick, onGo, setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
  let timer = null, left = 0, running = false;
  const step = () => {
    timer = null;
    if (left <= 0) { running = false; onGo?.(); return; }
    onTick?.(left--);
    timer = setTimer(step, 1000);
  };
  return {
    get running() { return running; },
    start() { if (running) return false; running = true; left = seconds; step(); return true; },
    cancel() { if (timer !== null) clearTimer(timer); timer = null; left = 0; const was = running; running = false; return was; },
  };
}

// Where the card and the count sit: just under the ship, kept on screen. All in CSS px
// of the flight area. `shipY` is the ship's centre, `shipSize` its drawn size.
export function belowShip({ shipY, shipSize, areaHeight, boxHeight, gap = 14, margin = 10 }) {
  const under = shipY + shipSize * .62 + gap;
  return Math.round(Math.max(margin, Math.min(under, areaHeight - boxHeight - margin)));
}
