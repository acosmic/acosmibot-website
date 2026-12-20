// Plays the recorded music (music-track.mjs) through Web Audio. audio.mjs owns the context
// and the music bus; this module owns the two voices and what each screen does with them:
//   menu voice    the quiet opening loop (lobby, course card, ready screen, results)
//   launch voice  the 3 s build, the drop, then the flight loop; ducked while paused
// Every call is best-effort: a missing file or a failed decode leaves the synthesised bed
// in charge (see `covers`), and nothing here may throw into the game loop.
import { TRACK_GAIN, DUCK, FADES, launchOffset } from './music-track.mjs';

export function createMusicPlayer({ context, output, fetcher = (...args) => globalThis.fetch(...args) }) {
  let out = null, duck = null, filter = null, current = null, next = null, menu = null, launch = null;
  let scene = 'menu', countAt = null, holdUntil = 0, muted = false, loads = 0;
  const now = () => context().currentTime;
  const running = () => { const ctx = context(); return !!ctx && ctx.state === 'running'; };

  async function decode(url) {
    const response = await fetcher(url);
    if (!response.ok) throw Error('missing');
    const buffer = await context().decodeAudioData(await response.arrayBuffer());
    if (!(buffer?.duration > 1)) throw Error('empty');
    return buffer;
  }
  // The small menu file first, so the lobby has music quickly; its launch file follows.
  async function load(track) {
    const entry = { id: track.id, track, menu: null, launch: null, failed: false }, token = ++loads;
    next = entry;
    try {
      entry.menu = await decode(track.menu.url);
      if (token !== loads) return false;
      entry.launch = await decode(track.launch.url);
      return token === loads;
    } catch { entry.failed = true; if (next === entry) next = null; return false; }
  }

  function nodes() {
    if (out) return;
    const ctx = context();
    out = ctx.createGain(); out.gain.value = muted ? 0 : TRACK_GAIN; out.connect(output());
    filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = DUCK.open; filter.Q.value = .5;
    duck = ctx.createGain(); duck.gain.value = 1; filter.connect(duck); duck.connect(out);
  }
  // A looping voice: `part` gives the loop region, `offset` where it starts in the file.
  function voice(buffer, part, target, { offset = 0, fade = 0, when = now() + .03 } = {}) {
    const ctx = context(), src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = buffer; src.loop = true; src.loopStart = part.loopStart; src.loopEnd = Math.min(part.loopEnd, buffer.duration);
    src.connect(g); g.connect(target);
    if (fade > 0) { g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(1, when + fade); } else g.gain.setValueAtTime(1, when);
    src.start(when, Math.max(0, Math.min(offset, buffer.duration - .05)));
    return { src, g };
  }
  function release(v, fade) {
    if (!v) return;
    const t = now();
    try { v.g.gain.cancelScheduledValues(t); v.g.gain.setTargetAtTime(0, t, fade / 3); v.src.stop(t + fade * 1.6 + .05); } catch { /* already stopped */ }
  }
  function startLaunch(counted) {
    const part = current.track.launch, when = now() + .03;
    // Counted from the first tick, the drop lands on GO even when the voice joins late.
    if (counted && countAt === null) countAt = when;
    const elapsed = countAt === null ? null : when - countAt;
    const offset = elapsed === null ? part.loopStart : launchOffset(elapsed, part);
    launch = { ...voice(current.launch, part, filter, { offset, when, fade: counted && offset < .05 ? 0 : .3 }), id: current.id };
  }

  function sync() {
    if (!running()) return;
    nodes();
    // The first track is taken on any screen; a replacement waits for a menu (below).
    if (!current && next?.menu) { current = next; next = null; }
    const inFlight = scene === 'countdown' || scene === 'flight' || scene === 'paused';
    if (inFlight) {
      if (menu) { release(menu, FADES.toBuild); menu = null; }
      if (!launch && current?.launch) startLaunch(scene === 'countdown');
    } else {
      if (launch) { release(launch, FADES.toMenu); launch = null; holdUntil = next ? now() + FADES.hold : 0; }
      countAt = null;
      // A newly chosen track takes over on a menu screen, never in the middle of a flight.
      if (next?.menu) { current = next; next = null; }
      const waiting = next && !next.failed && now() < holdUntil;
      if (current?.menu && menu?.id !== current.id && !waiting) {
        release(menu, FADES.menuIn);
        menu = { ...voice(current.menu, current.track.menu, out, { fade: FADES.menuIn }), id: current.id };
      }
    }
    const ducked = scene === 'paused', t = now();
    try { duck.gain.setTargetAtTime(ducked ? DUCK.gain : 1, t, DUCK.glide); filter.frequency.setTargetAtTime(ducked ? DUCK.cutoff : DUCK.open, t, DUCK.glide); } catch { /* ignore */ }
  }

  return {
    // Choose the track to play. It downloads in the background and takes over on the next
    // menu screen; a repeat of the current choice does nothing.
    select(track) {
      if (!track || !context() || typeof context().decodeAudioData !== 'function') return Promise.resolve(false);
      if ((next ?? current)?.id === track.id) return Promise.resolve(true);
      return load(track);
    },
    // The first countdown tick: the build starts now and the drop lands `drop` seconds later.
    countdown() {
      // The context clock stands still while suspended, so a count that begins on the very
      // gesture that unlocks audio still starts the build from its top.
      try { if (!context()) return; countAt = now() + .03; scene = 'countdown'; if (!muted) sync(); } catch { /* best effort */ }
    },
    // Called every frame with the screen's scene; only a change does any work.
    update(nextScene) {
      try {
        const changed = nextScene !== scene; scene = nextScene;
        const menuScene = scene === 'menu';
        if (changed || !out || (menuScene ? next?.menu || (current?.menu && menu?.id !== current.id) : !launch && current?.launch)) sync();
      } catch { /* best effort */ }
    },
    setMuted(value) {
      muted = !!value;
      try { if (out) out.gain.setTargetAtTime(muted ? 0 : TRACK_GAIN, now(), .08); } catch { /* ignore */ }
    },
    // True while a recorded voice is playing the scene, so the synthesised bed stays off.
    covers(of = scene) { return of === 'menu' ? !!menu : !!launch; },
    get playing() { return !!(menu || launch); },
    get state() { return { track: current?.id ?? null, loading: next?.id ?? null, scene, menu: !!menu, launch: !!launch, ready: !!(current?.menu && current?.launch) }; },
  };
}
