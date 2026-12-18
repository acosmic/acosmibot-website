// Dev-only controls for the hole weather (compiled out of production builds:
// `holeDevControls()` returns null and nothing below is reachable).
//
// URL parameters on the game page (dev server only):
//   holeSeed=N        fixed visual seed (otherwise random per page)
//   holeSpeed=X       weather time scale (8 = a minute of weather in 7.5 s)
//   holeAt=T          freeze weather time at T seconds
//   holeEvent=a,b     repeat these kinds back to back: prominence, hotspot, ripple,
//                     flare, band2 (band2 forces the second band on)
//   holeHold=0..1     with holeEvent: hold the event at this point of its life (.4 ~ peak)
//   holeI=0..1        forced event intensity (default 1)
//   holeU=0..1        forced event placement (prominence/ripple angle, hotspot start)
//   holeBand2=on|off  second band always on / never
//   holeFx=0|1|2      override the tier's weather level
//   holeWhite=1|0     force the white-hole look on or off
// Console: window.__eventHorizonHole.set({speed: 8, events: ['prominence'], hold: .4})
//          window.__eventHorizonHole.state()
const DEV = typeof import.meta.env === 'object' && import.meta.env?.DEV === true;

let controls = null;
export function holeDevControls() {
  if (!DEV) return null;
  return controls ??= createControls(globalThis.location?.search ?? '');
}

function createControls(search) {
  const q = new URLSearchParams(search);
  const num = key => { const v = q.get(key); return v === null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v); };
  const s = {
    seed: num('holeSeed'), speed: num('holeSpeed') ?? 1, at: num('holeAt'), hold: num('holeHold'), intensity: num('holeI') ?? 1, u: num('holeU'),
    events: (q.get('holeEvent') || '').split(',').filter(Boolean), band2: q.get('holeBand2') || 'auto', fx: num('holeFx'),
    white: q.has('holeWhite') ? (q.get('holeWhite') !== '0' ? 1 : 0) : null,
  };
  let lastBase = null, lastTw = 0, report = null;
  const api = {
    get seed() { return s.seed; },
    get fx() { return s.fx; },
    get white() { return s.white; },
    get band2() { return s.events.includes('band2') ? 'on' : s.band2; },
    get forced() {
      const list = s.events.filter(kind => kind !== 'band2');
      return list.length ? list.map(kind => ({ kind, t0: 0, repeat: true, hold: s.hold, intensity: s.intensity, ...(s.u !== null ? { u: s.u } : {}) })) : null;
    },
    // Weather time with a dev time scale, continuous when the scale changes.
    time(raw, reduced) {
      const base = reduced ? raw * .33 : raw;
      if (s.at !== null) return s.at;
      lastTw = lastBase === null ? base * s.speed : lastTw + (base - lastBase) * s.speed;
      lastBase = base;
      return lastTw;
    },
    report(tw, weather, react) { report = { tw, active: weather.active.map(a => ({ ...a })), depth: react.depth, tilt: weather.tilt, roll: weather.roll, gain: weather.gain, band2: [...weather.band2] }; },
  };
  globalThis.__eventHorizonHole = {
    set(patch = {}) { Object.assign(s, patch); if (patch.events && !Array.isArray(patch.events)) s.events = String(patch.events).split(',').filter(Boolean); return { ...s }; },
    state: () => report,
    settings: () => ({ ...s }),
  };
  return api;
}
