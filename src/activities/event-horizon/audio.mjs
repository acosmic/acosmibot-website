// Synthesised effects and an adaptive synthesised music bed, plus one recorded music track
// (music-track.mjs) that replaces the bed once its file has loaded.
import { TRACK_GAIN, TRACK_MIX, loopWindow } from './music-track.mjs';
// Every call is best-effort: audio failures must never interrupt a flight.
const NOTES = [220, 261.63, 329.63, 392, 493.88, 523.25, 659.25];
const ARP = [0, 2, 4, 2, 5, 4, 2, 1, 0, 2, 4, 6, 5, 4, 2, 4];
// Seasonal scores reuse the sequencer: a scale, a pad chord, a lead voice, and a tempo.
// `hatsAt` is the intensity where the percussion layer joins.
export const SCORES = {
  classic: { notes: NOTES, pad: [110, 164.81, 220, 261.63, 329.63], lead: 'square', bpm: 112, hatsAt: .55 },
  // Harmonic minor with the tritone, a slow theremin lead.
  halloween: { notes: [220, 261.63, 311.13, 329.63, 415.3, 440, 622.25], pad: [110, 155.56, 220, 261.63, 311.13], lead: 'theremin', bpm: 100, hatsAt: .55 },
  // Warm major pentatonic over G, a soft plucked lead.
  thanksgiving: { notes: [196, 246.94, 293.66, 329.63, 392, 440, 587.33], pad: [98, 146.83, 196, 246.94, 293.66], lead: 'triangle', bpm: 104, hatsAt: .55 },
  // C major bells with sleigh bells from the first combo.
  christmas: { notes: [261.63, 329.63, 392, 523.25, 587.33, 659.25, 783.99], pad: [130.81, 196, 261.63, 329.63, 392], lead: 'bell', bpm: 116, hatsAt: .2 },
};

// Near-miss pitch climbs a semitone per stack to 12, then a semitone every two
// stacks up to 36 (two octaves), so long chains keep sounding higher.
export const comboPitch = combo => 2 ** ((Math.min(combo, 12) + Math.max(0, Math.min(combo, 36) - 12) / 2) / 12);

// The music bus sits below the effects at full level; the Music setting scales it from here.
// Every music source (the synthesised bed today, recorded tracks later) connects to musicBus,
// so the Music level is the one control point for all of it.
export const MUSIC_GAIN = .55;
export function createAudio() {
  let ctx = null, master, musicBus, sfxBus, noise, music = null, boost = null, timer = 0, muted = false, volume = .8, musicLevel = 1, effectsLevel = 1;
  let step = 0, nextNote = 0, state = { intensity: 0, boost: false, active: false };
  let season = 'classic', score = SCORES.classic;
  // The recorded track: null until its file is decoded. While it plays, the synthesised bed
  // stays off; without it (no file, a failed download) the bed plays as before.
  let track = null, trackOut = null, trackFilter = null, scene = 'menu';

  // Builds the graph. Constructing a context needs no user gesture (it starts suspended),
  // and the session's first one can block the main thread for ~200 ms while the browser
  // starts audio output, so prepare() does it while the lobby warms up.
  function create() {
    try {
      if (!ctx) {
        const Context = window.AudioContext || window.webkitAudioContext; if (!Context) return null;
        ctx = new Context();
        const limiter = ctx.createDynamicsCompressor();
        limiter.threshold.value = -14; limiter.ratio.value = 6; limiter.attack.value = .004; limiter.release.value = .2;
        master = ctx.createGain(); master.gain.value = volume; master.connect(limiter); limiter.connect(ctx.destination);
        musicBus = ctx.createGain(); musicBus.gain.value = MUSIC_GAIN * musicLevel; musicBus.connect(master);
        sfxBus = ctx.createGain(); sfxBus.gain.value = effectsLevel; sfxBus.connect(master);
        noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
        const data = noise.getChannelData(0); for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      }
      return ctx;
    } catch { return null; }
  }
  function ensure() {
    if (muted || !create()) return null;
    try { if (ctx.state === 'suspended') void ctx.resume().catch(() => {}); } catch { /* ignore */ }
    return ctx;
  }
  const now = () => ctx.currentTime;
  const glide = (param, value, time = .25) => { try { param.setTargetAtTime(value, now(), time); } catch { /* ignore */ } };

  function voice({ type = 'sine', freq = 440, end = freq, duration = .2, gain = .05, attack = .005, bus = sfxBus, filter = null, when = 0, detune = 0, vibrato = null }) {
    if (!(gain > .0005)) return;
    const t = now() + when, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.detune.value = detune; o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, end), t + duration);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(.0001, t + duration);
    let node = o; o.connect(g);
    if (filter) { const f = ctx.createBiquadFilter(); f.type = filter.type; f.frequency.value = filter.freq; f.Q.value = filter.q ?? 1; g.connect(f); node = f; } else node = g;
    node.connect(bus); o.start(t); o.stop(t + duration + .05);
    if (vibrato) {
      const lfo = ctx.createOscillator(), depth = ctx.createGain();
      lfo.frequency.value = vibrato.rate; depth.gain.value = vibrato.depth; lfo.connect(depth); depth.connect(o.detune);
      lfo.start(t); lfo.stop(t + duration + .05);
    }
  }
  // Struck-bell partials: a sustained fundamental with two quick inharmonic overtones.
  function bell(freq, { gain = .05, duration = .6, when = 0, bus = sfxBus } = {}) {
    voice({ type: 'sine', freq, duration, gain, attack: .002, when, bus });
    voice({ type: 'sine', freq: freq * 2.76, duration: duration * .5, gain: gain * .4, attack: .002, when, bus });
    voice({ type: 'sine', freq: freq * 5.4, duration: duration * .25, gain: gain * .2, attack: .002, when, bus });
  }
  function gobble(when = 0, pitch = 1) {
    voice({ type: 'square', freq: 520 * pitch, end: 300 * pitch, duration: .32, gain: .035, when, vibrato: { rate: 17, depth: 260 }, filter: { type: 'bandpass', freq: 1100, q: 1.2 } });
  }
  function hiss({ duration = .3, gain = .05, type = 'bandpass', freq = 1200, end = freq, q = 1, when = 0, bus = sfxBus }) {
    if (!(gain > .0005)) return;
    const t = now() + when, src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = noise; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(freq, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(30, end), t + duration);
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(.0001, t + duration);
    src.connect(f); f.connect(g); g.connect(bus); src.start(t, Math.random()); src.stop(t + duration + .05);
  }

  function startMusic() {
    if (music || !ensure()) return;
    const pulse = ctx.createGain(), pad = ctx.createGain(), arp = ctx.createGain(), hats = ctx.createGain();
    for (const g of [pulse, pad, arp, hats]) { g.gain.value = 0; g.connect(musicBus); }
    // Keep the short rhythmic pulse without a continuous proximity drone.
    pulse.gain.value = .16;
    const oscillators = [];
    const padFilter = ctx.createBiquadFilter(); padFilter.type = 'lowpass'; padFilter.frequency.value = 900; padFilter.connect(pad);
    for (const freq of score.pad) for (const detune of [-6, 6]) {
      const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = freq; o.detune.value = detune; o.connect(padFilter); o.start(); oscillators.push(o);
    }
    const arpFilter = ctx.createBiquadFilter(); arpFilter.type = 'lowpass'; arpFilter.frequency.value = 2400; arpFilter.Q.value = 3; arpFilter.connect(arp);
    music = { pulse, pad, arp, hats, padFilter, arpFilter, oscillators };
    step = 0; nextNote = now() + .1;
    timer = setInterval(schedule, 50);
  }
  // Look-ahead sequencer: 16th notes at the score's tempo, scheduled 200 ms ahead.
  function schedule() {
    try { sequence(); } catch { /* a scheduling hiccup must never reach window.onerror */ }
  }
  function sequence() {
    if (!music || !ctx) return;
    const sixteenth = 60 / score.bpm / 4;
    while (nextNote < now() + .2) {
      const when = nextNote - now();
      if (state.active && state.intensity > .2) {
        const note = score.notes[ARP[step % ARP.length]] * (state.intensity > .7 && step % 32 >= 16 ? 2 : 1);
        if (score.lead === 'theremin') { if (step % 2 === 0) voice({ type: 'sine', freq: note, duration: sixteenth * 3.4, gain: .07, attack: .05, vibrato: { rate: 6, depth: 24 }, bus: music.arpFilter, when }); }
        else if (score.lead === 'bell') { if (step % 2 === 0) bell(note * 2, { gain: .05, duration: sixteenth * 5, bus: music.arpFilter, when }); }
        else voice({ type: score.lead, freq: note, duration: sixteenth * 1.6, gain: score.lead === 'square' ? .05 : .08, bus: music.arpFilter, when });
      }
      if (state.active && state.intensity > score.hatsAt) {
        if (season === 'christmas') { if (step % 4 === 0) for (const offset of [0, .035]) hiss({ duration: .04, gain: .045, type: 'highpass', freq: 9000, bus: music.hats, when: when + offset }); }
        else if (step % 2 === 0) hiss({ duration: .05, gain: step % 4 === 2 ? .05 : .025, type: 'highpass', freq: 7000, bus: music.hats, when });
      }
      if (state.active && step % 16 === 0) voice({ type: 'sine', freq: 70, end: 38, duration: .35, gain: .16 * Math.min(1, state.intensity * 1.6), bus: music.pulse, when });
      nextNote += sixteenth; step++;
    }
  }
  // ---- recorded track: one source plays the file from the top, then each repeat is a new
  // source started at the loop point (a short crossfade), scheduled a few seconds ahead.
  const TRACK_LOOKAHEAD = 3;
  function trackSource(offset, when, fade) {
    const src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = track.buffer; src.connect(g); g.connect(trackFilter);
    if (fade > 0) { g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(1, when + fade); } else g.gain.setValueAtTime(1, when);
    src.start(when, offset);
    return { src, g };
  }
  function startTrack() {
    if (!track || track.current || muted || !ctx || ctx.state !== 'running') return;
    if (!trackOut) {
      trackFilter = ctx.createBiquadFilter(); trackFilter.type = 'lowpass'; trackFilter.frequency.value = TRACK_MIX[scene].cutoff; trackFilter.Q.value = .5;
      trackOut = ctx.createGain(); trackOut.gain.value = 0; trackFilter.connect(trackOut); trackOut.connect(musicBus);
    }
    const when = now() + .05;
    track.current = trackSource(0, when, 0); track.nextAt = when + track.end;
    trackOut.gain.setTargetAtTime(TRACK_GAIN * TRACK_MIX[scene].gain, when, .6);
    track.timer = setInterval(() => { try { repeatTrack(); } catch { /* never reaches window.onerror */ } }, 500);
  }
  function repeatTrack() {
    if (!track?.current || !ctx || now() < track.nextAt - TRACK_LOOKAHEAD) return;
    const when = Math.max(now() + .02, track.nextAt), old = track.current;
    track.current = trackSource(track.start, when, track.fade);
    if (track.fade > 0) { old.g.gain.setValueAtTime(1, when); old.g.gain.linearRampToValueAtTime(0, when + track.fade); old.src.stop(when + track.fade + .05); }
    else old.src.stop(when);
    track.nextAt = when + (track.end - track.start);
  }
  function mixTrack() {
    if (!trackOut) return;
    const mix = TRACK_MIX[scene];
    glide(trackOut.gain, muted ? 0 : TRACK_GAIN * mix.gain, mix.glide);
    glide(trackFilter.frequency, mix.cutoff, mix.glide);
  }

  function stopMusic() {
    if (!music) return;
    const m = music; music = null; clearInterval(timer);
    for (const g of [m.pulse, m.pad, m.arp, m.hats]) glide(g.gain, 0, .3);
    setTimeout(() => { for (const o of m.oscillators) { try { o.stop(); } catch { /* already stopped */ } } }, 1500);
  }
  function boostLoop(on) {
    if (!ctx) return;
    if (!boost) {
      const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      src.buffer = noise; src.loop = true; f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = .8; g.gain.value = 0;
      src.connect(f); f.connect(g); g.connect(sfxBus); src.start(); boost = { src, f, g };
    }
    glide(boost.g.gain, on ? .07 : 0, on ? .05 : .12); glide(boost.f.frequency, on ? 1600 : 700, .2);
  }

  const effects = {
    launch() { voice({ type: 'sine', freq: 140, end: 620, duration: .5, gain: .08 }); hiss({ duration: .6, gain: .05, freq: 400, end: 3000 }); },
    arm() { voice({ type: 'triangle', freq: 330, end: 660, duration: .18, gain: .04 }); },
    dash() { voice({ type: 'sawtooth', freq: 160, end: 1200, duration: .28, gain: .06, filter: { type: 'lowpass', freq: 2600 } }); hiss({ duration: .35, gain: .09, freq: 3000, end: 500, q: 2 }); voice({ type: 'sine', freq: 880, end: 1760, duration: .25, gain: .03, when: .05 }); },
    near({ combo = 1 } = {}) { const base = 520 * comboPitch(combo); voice({ type: 'triangle', freq: base, end: base * 1.5, duration: .14, gain: .05 }); voice({ type: 'sine', freq: base * 2, duration: .2, gain: .025, when: .04 }); hiss({ duration: .18, gain: .05, freq: 5000, end: 1500, q: 1.5 }); },
    // A razor call layers a bright ping over the season's near-miss sound.
    razor({ combo = 1 } = {}) { const f = 1040 * comboPitch(combo); voice({ type: 'sine', freq: f, end: f * 1.26, duration: .12, gain: .03, when: .06 }); },
    graze({ combo = 1 } = {}) { const f = 330 * comboPitch(combo); voice({ type: 'triangle', freq: f, end: f * 2, duration: .22, gain: .035 }); hiss({ duration: .25, gain: .04, freq: 1500, end: 6000, q: 3 }); },
    comboLost({ combo = 1 } = {}) { const f = 520 * comboPitch(combo); voice({ type: 'triangle', freq: f, end: f * .45, duration: .4, gain: .045 }); voice({ type: 'sine', freq: f / 2, end: f / 4, duration: .45, gain: .03, when: .05 }); },
    milestone({ combo = 10 } = {}) { [0, 4, 7, 12].forEach((step, i) => voice({ type: 'triangle', freq: 523.25 * comboPitch(combo) / 2 * 2 ** (step / 12), duration: .25, gain: .04, when: i * .06 })); },
    shard({ index = 0 } = {}) { const f = score.notes[index % 5 + 2] * 2; voice({ type: 'sine', freq: f, duration: .22, gain: .045 }); voice({ type: 'sine', freq: f * 1.5, duration: .3, gain: .02, when: .03 }); },
    phase() { voice({ type: 'triangle', freq: 220, end: 330, duration: .6, gain: .05, attack: .15 }); voice({ type: 'triangle', freq: 277, end: 415, duration: .6, gain: .04, attack: .15 }); hiss({ duration: 1, gain: .06, freq: 300, end: 4000, q: 1.2 }); },
    storm() { voice({ type: 'sawtooth', freq: 110, end: 220, duration: .9, gain: .05, filter: { type: 'lowpass', freq: 900 } }); hiss({ duration: 1.1, gain: .05, freq: 200, end: 2400 }); },
    incoming() { voice({ type: 'square', freq: 660, duration: .07, gain: .025, filter: { type: 'lowpass', freq: 2000 } }); voice({ type: 'square', freq: 660, duration: .07, gain: .025, when: .12, filter: { type: 'lowpass', freq: 2000 } }); },
    warning({ critical = false } = {}) { voice({ type: 'triangle', freq: critical ? 240 : 320, end: critical ? 170 : 240, duration: .2, gain: .045 }); },
    death() { hiss({ duration: 1.4, gain: .22, type: 'lowpass', freq: 3000, end: 80, q: .7 }); voice({ type: 'sine', freq: 120, end: 28, duration: 1.2, gain: .2 }); voice({ type: 'sawtooth', freq: 300, end: 40, duration: .7, gain: .05, filter: { type: 'lowpass', freq: 1200 } }); },
    best() { [0, 2, 4, 5].forEach((n, i) => voice({ type: 'triangle', freq: NOTES[n] * 2, duration: .5, gain: .05, when: i * .09 })); voice({ type: 'sine', freq: NOTES[4] * 4, duration: 1, gain: .03, when: .36 }); },
    champion() { [0, 2, 4, 0, 2, 4, 5].forEach((n, i) => voice({ type: 'triangle', freq: NOTES[n] * (i < 3 ? 2 : 4), duration: .55, gain: .055, when: i * .1 })); [0, 2, 4].forEach(n => voice({ type: 'sine', freq: NOTES[n] * 4, duration: 1.6, gain: .03, when: .75 })); },
    click() { voice({ type: 'sine', freq: 550, duration: .08, gain: .03 }); },
    // The 3-2-1 before a flight: three low ticks, then a brighter one as the flight starts.
    count({ go = false } = {}) { voice({ type: 'triangle', freq: go ? 880 : 440, duration: go ? .32 : .12, gain: go ? .05 : .04 }); },
    // Darkn1de. One-shots only: no sustained drone under the flight.
    omen({ index = 0 } = {}) { voice({ type: 'sine', freq: 55, end: 49, duration: 2.2, gain: .07, attack: .6 }); hiss({ duration: 1.8, gain: .022, freq: 700, end: 300, q: 6 }); if (index >= 2) voice({ type: 'triangle', freq: 311, end: 293, duration: 1.6, gain: .012, attack: .5 }); },
    darkLead() { voice({ type: 'sawtooth', freq: 36, end: 74, duration: 1.5, gain: .1, attack: 1.25, filter: { type: 'lowpass', freq: 320 } }); voice({ type: 'sine', freq: 880, end: 932, duration: 1.5, gain: .012, attack: 1.3 }); },
    darkArrival() { voice({ type: 'sine', freq: 92, end: 24, duration: 1.6, gain: .3 }); for (const freq of [110, 116.5]) voice({ type: 'sawtooth', freq, end: freq / 2, duration: 1.2, gain: .08, filter: { type: 'lowpass', freq: 700 } }); hiss({ duration: 1.3, gain: .22, type: 'lowpass', freq: 4000, end: 120, q: .7 }); },
    darkIgnite() { voice({ type: 'sawtooth', freq: 55, end: 220, duration: .5, gain: .08, filter: { type: 'lowpass', freq: 1800 } }); for (const freq of [233.08, 277.18, 329.63]) voice({ type: 'triangle', freq, end: freq * .97, duration: 1.5, gain: .035 }); hiss({ duration: .25, gain: .06, type: 'highpass', freq: 6000 }); },
    darkBreach() { voice({ type: 'square', freq: 185, end: 92, duration: .5, gain: .045, filter: { type: 'lowpass', freq: 1500 } }); hiss({ duration: .5, gain: .07, freq: 1800, end: 500, q: 1.5 }); },
    clawWarn() { hiss({ duration: .5, gain: .03, freq: 2500, end: 5200, q: 4 }); },
    clawFire() { hiss({ duration: .35, gain: .1, freq: 5000, end: 700, q: 2 }); voice({ type: 'sawtooth', freq: 420, end: 90, duration: .3, gain: .04, filter: { type: 'lowpass', freq: 2000 } }); },
    spearWarn() { voice({ type: 'sine', freq: 220, end: 880, duration: 1.2, gain: .03, attack: 1 }); },
    spearFire() { voice({ type: 'sawtooth', freq: 900, end: 80, duration: .35, gain: .06, filter: { type: 'lowpass', freq: 3000 } }); hiss({ duration: .3, gain: .08, freq: 3500, end: 900, q: 1.5 }); },
    darkHit() { voice({ type: 'sawtooth', freq: 140, end: 60, duration: .35, gain: .06, filter: { type: 'lowpass', freq: 900 } }); hiss({ duration: .2, gain: .05, freq: 4200, end: 1800, q: 2 }); },
    darkDefeat() { voice({ type: 'sine', freq: 60, end: 25, duration: 1.8, gain: .28 }); voice({ type: 'sine', freq: 1760, end: 880, duration: .6, gain: .04 }); hiss({ duration: .8, gain: .12, type: 'highpass', freq: 3000 }); voice({ type: 'sawtooth', freq: 600, end: 40, duration: 2, gain: .06, when: .9, filter: { type: 'lowpass', freq: 1600 } }); },

    // ---- v13 course, gates, pickups and phase telegraphs ----
    // The launch course card: a low swell that opens into a bright, unresolved chord.
    courseReveal() {
      voice({ type: 'sine', freq: 90, end: 58, duration: .7, gain: .12 });
      hiss({ duration: .9, gain: .04, freq: 600, end: 5200, q: 1.4 });
      for (const [i, freq] of [329.63, 415.3, 493.88].entries()) voice({ type: 'triangle', freq, duration: 1.3, gain: .022, attack: .25, when: .12 + i * .05 });
    },
    // One soft tick per revealed course line.
    revealTick({ index = 0 } = {}) { voice({ type: 'sine', freq: 880 * 2 ** (index / 12), duration: .07, gain: .022 }); },
    // Three calm bells: a choice is coming, not a threat.
    gateOffer() { [659.25, 783.99, 987.77].forEach((freq, i) => bell(freq, { gain: .028, duration: .7, when: i * .09 })); },
    gateBoon() {
      [0, 4, 7, 12].forEach((step, i) => voice({ type: 'triangle', freq: 523.25 * 2 ** (step / 12), duration: .3, gain: .045, when: i * .055 }));
      hiss({ duration: .5, gain: .035, type: 'highpass', freq: 6500, when: .15 });
    },
    // A curse pays points: dark but not a failure sound.
    gateCurse() {
      [392, 369.99, 311.13].forEach((freq, i) => voice({ type: 'sawtooth', freq, duration: .34, gain: .032, detune: i * 6, when: i * .07, filter: { type: 'lowpass', freq: 1400 } }));
      voice({ type: 'sine', freq: 110, end: 70, duration: .6, gain: .1 });
    },
    gateMiss() { voice({ type: 'sine', freq: 440, end: 330, duration: .3, gain: .02 }); },
    powerup({ kind = 'magnet' } = {}) {
      voice({ type: 'sine', freq: 660, end: 1320, duration: .18, gain: .05 });
      if (kind === 'slow') voice({ type: 'triangle', freq: 880, end: 220, duration: .7, gain: .04, when: .08 });
      else if (kind === 'double') for (const when of [.08, .16]) voice({ type: 'square', freq: 1046.5, duration: .07, gain: .025, when, filter: { type: 'lowpass', freq: 3000 } });
      else if (kind === 'shield') bell(783.99, { gain: .045, duration: .8, when: .06 });
      else voice({ type: 'triangle', freq: 990, duration: .35, gain: .035, when: .06, vibrato: { rate: 14, depth: 40 } });
    },
    powerupEnd() { voice({ type: 'sine', freq: 660, end: 330, duration: .25, gain: .03 }); },
    shieldBreak() {
      hiss({ duration: .35, gain: .1, type: 'highpass', freq: 6000 });
      voice({ type: 'sine', freq: 1200, end: 300, duration: .3, gain: .045 });
      bell(1567.98, { gain: .03, duration: .4, when: .03 });
    },
    // Ship abilities. Breaker Shot: a hard, bright zap down the lane; each hazard it
    // shatters cracks (higher with each one). Ice Shield: a glassy rising chime when it
    // rises, a brittle crack when it takes a hit, a soft falling chime when it runs out.
    // Ice burst: a deep thump under a glassy explosion and a falling cascade of ice bells.
    shot() {
      voice({ type: 'square', freq: 1400, end: 260, duration: .16, gain: .04, filter: { type: 'lowpass', freq: 4200 } });
      voice({ type: 'sawtooth', freq: 90, end: 55, duration: .22, gain: .07, filter: { type: 'lowpass', freq: 600 } });
      hiss({ duration: .22, gain: .08, freq: 5200, end: 1200, q: 1.6 });
    },
    shatter({ index = 0 } = {}) {
      const f = 520 * 2 ** (Math.min(index, 6) * 2 / 12);
      hiss({ duration: .18, gain: .07, type: 'highpass', freq: 3200, when: .03 + index * .04 });
      voice({ type: 'triangle', freq: f, end: f * .5, duration: .14, gain: .035, when: .03 + index * .04 });
    },
    wardUp() {
      [987.77, 1318.51, 1975.53].forEach((freq, i) => bell(freq, { gain: .03, duration: .7, when: i * .05 }));
      hiss({ duration: .4, gain: .04, freq: 2000, end: 7000, q: 2 });
    },
    wardBreak() {
      hiss({ duration: .4, gain: .11, type: 'highpass', freq: 5000 });
      voice({ type: 'triangle', freq: 1760, end: 440, duration: .3, gain: .045 });
      bell(2349.32, { gain: .03, duration: .5, when: .04 });
    },
    iceBurst({ hits = 0 } = {}) {
      voice({ type: 'sine', freq: 140, end: 45, duration: .32, gain: .09 });
      hiss({ duration: .55, gain: .12, type: 'highpass', freq: 3800, end: 9000 });
      voice({ type: 'triangle', freq: 2637.02, end: 660, duration: .4, gain: .04, when: .02 });
      [2793.83, 2349.32, 1975.53, 1567.98, 1318.51].slice(0, 3 + Math.min(2, hits)).forEach((freq, i) => bell(freq, { gain: .028, duration: .6, when: .05 + i * .045 }));
    },
    wardEnd() { bell(1318.51, { gain: .022, duration: .5 }); bell(987.77, { gain: .018, duration: .5, when: .08 }); },
    crystal({ combo = 1 } = {}) { const f = 1318.5 * comboPitch(Math.min(combo, 12)) / 2; bell(f, { gain: .045, duration: .5 }); bell(f * 1.5, { gain: .022, duration: .4, when: .05 }); },
    portal() {
      voice({ type: 'sine', freq: 200, end: 1200, duration: .25, gain: .05 });
      hiss({ duration: .3, gain: .06, freq: 800, end: 4000, q: 2 });
      voice({ type: 'sine', freq: 1200, end: 400, duration: .22, gain: .035, when: .22 });
    },
    mineNear() { voice({ type: 'sine', freq: 1500, duration: .12, gain: .03 }); voice({ type: 'sine', freq: 1500, duration: .1, gain: .018, when: .15 }); },
    flareWarn() {
      voice({ type: 'sawtooth', freq: 220, end: 440, duration: 1, gain: .03, attack: .6, filter: { type: 'lowpass', freq: 1200 } });
      hiss({ duration: 1, gain: .03, freq: 300, end: 1500, q: 1.2 });
    },
    // The half that fires sounds lower (inner) or higher (outer); the toast says it too.
    jetWarn({ side = 0 } = {}) { const f = side ? 660 : 440; for (const when of [0, .12]) voice({ type: 'square', freq: f, duration: .07, gain: .024, when, filter: { type: 'lowpass', freq: 1800 } }); },
    cometWarn() { voice({ type: 'sine', freq: 1800, end: 600, duration: .9, gain: .03 }); hiss({ duration: .9, gain: .025, type: 'highpass', freq: 5000, end: 2500 }); },
    bounty() {
      [0, 4, 7, 12].forEach((step, i) => voice({ type: 'triangle', freq: 523.25 * 2 ** (step / 12), duration: .4, gain: .05, when: i * .07 }));
      bell(2093, { gain: .03, duration: .9, when: .3 });
      hiss({ duration: .4, gain: .03, type: 'highpass', freq: 8000, when: .28 });
    },
    bossBonus() { for (const [i, freq] of [261.63, 329.63, 392, 523.25].entries()) voice({ type: 'sawtooth', freq, duration: .9, gain: .025, when: i * .04, filter: { type: 'lowpass', freq: 2200 } }); bell(1046.5, { gain: .035, duration: 1.2, when: .2 }); },
    // Sprint complete: a rising fanfare that resolves, over a held chord.
    finish() {
      [0, 4, 7, 12, 16, 19].forEach((step, i) => voice({ type: 'triangle', freq: 392 * 2 ** (step / 12), duration: .45, gain: .05, when: i * .08 }));
      for (const freq of [523.25, 659.25, 783.99]) voice({ type: 'sine', freq, duration: 2, gain: .03, attack: .3, when: .45 });
      hiss({ duration: 1.4, gain: .05, freq: 400, end: 6000, q: 1.1 });
      voice({ type: 'sine', freq: 80, end: 50, duration: .8, gain: .14 });
    },
  };
  // Seasonal one-shots replace a few cues; anything not listed keeps its Classic sound.
  const seasonal = {
    halloween: {
      storm() { for (const f of [220, 261.63, 311.13]) for (const m of [1, 2]) voice({ type: 'sawtooth', freq: f * m, end: f * m * .944, duration: 1.1, gain: .035 / m, attack: .02, filter: { type: 'lowpass', freq: 1400 } }); voice({ type: 'sine', freq: 55, end: 41, duration: 1.2, gain: .12 }); },
      near({ combo = 1 } = {}) { const base = 440 * comboPitch(combo); voice({ type: 'sine', freq: base, end: base * 1.5, duration: .28, gain: .06, attack: .03, vibrato: { rate: 9, depth: 35 } }); hiss({ duration: .15, gain: .03, freq: 4000, end: 1500, q: 1.5 }); },
      shard({ index = 0 } = {}) { const f = score.notes[index % 5 + 2] * 4; voice({ type: 'sine', freq: f, duration: .35, gain: .05, attack: .002 }); voice({ type: 'sine', freq: f * 2.01, duration: .12, gain: .02, attack: .002 }); },
      death() { effects.death(); [466.16, 440, 415.3, 392].forEach((f, i) => voice({ type: 'sawtooth', freq: f, end: f * .5, duration: 1.3, gain: .03, when: i * .03, detune: i * 9, filter: { type: 'lowpass', freq: 1500 } })); },
      incoming() { for (const when of [0, .09, .16]) hiss({ duration: .05, gain: .05, type: 'highpass', freq: 5000, when }); },
    },
    thanksgiving: {
      storm() { gobble(); gobble(.3, 1.12); voice({ type: 'sine', freq: 80, end: 50, duration: .6, gain: .14 }); },
      near({ combo = 1 } = {}) { const base = 392 * comboPitch(combo); voice({ type: 'triangle', freq: base, duration: .16, gain: .06, attack: .002 }); voice({ type: 'triangle', freq: base * 1.5, duration: .2, gain: .035, attack: .002, when: .05 }); },
      shard({ index = 0 } = {}) { const f = score.notes[index % 5 + 2] * 2; voice({ type: 'sine', freq: f * 2, end: f * 1.4, duration: .07, gain: .06, attack: .001 }); voice({ type: 'triangle', freq: f, duration: .22, gain: .035 }); },
      death() { effects.death(); gobble(.15, .8); },
      incoming() { for (const when of [0, .12]) voice({ type: 'sine', freq: 180, end: 120, duration: .06, gain: .06, attack: .001, when }); },
    },
    christmas: {
      storm() { for (let i = 0; i < 6; i++) hiss({ duration: .05, gain: .05, type: 'highpass', freq: 8000, when: i * .07 }); for (const f of [523.25, 659.25, 783.99]) bell(f, { gain: .04, duration: 1.2, when: .05 }); },
      near({ combo = 1 } = {}) { bell(523.25 * comboPitch(combo), { gain: .05, duration: .35 }); },
      shard({ index = 0 } = {}) { bell(score.notes[index % 5 + 2] * 2, { gain: .04, duration: .4 }); hiss({ duration: .03, gain: .03, type: 'highpass', freq: 9000 }); },
      death() { effects.death(); [1046.5, 880, 698.46, 523.25].forEach((f, i) => bell(f, { gain: .04, duration: .7, when: i * .09 })); },
      incoming() { for (const when of [0, .13]) bell(880, { gain: .035, duration: .25, when }); },
    },
  };

  return {
    unlock() { ensure(); },
    prepare() { create(); },
    // Switching season restarts the music bed on the next update so its pad chord changes.
    setSeason(value) {
      const next = SCORES[value] ? value : 'classic'; if (next === season) return;
      season = next; score = SCORES[season]; stopMusic();
    },
    get muted() { return muted; },
    // Master volume 0..1; a short glide avoids zipper noise while dragging.
    setVolume(value) {
      volume = Math.max(0, Math.min(1, value));
      if (master) glide(master.gain, volume, .04);
    },
    // Music and sound-effect levels 0..1, each scaling its own bus under the master volume.
    setMusicLevel(value) {
      musicLevel = Math.max(0, Math.min(1, value));
      if (musicBus) glide(musicBus.gain, MUSIC_GAIN * musicLevel, .04);
    },
    setEffectsLevel(value) {
      effectsLevel = Math.max(0, Math.min(1, value));
      if (sfxBus) glide(sfxBus.gain, effectsLevel, .04);
    },
    get levels() { return { volume, music: musicLevel, effects: effectsLevel }; },
    setMuted(value) {
      muted = value;
      if (muted) { stopMusic(); if (boost) glide(boost.g.gain, 0, .05); }
      if (trackOut && ctx) { try { trackOut.gain.setTargetAtTime(muted ? 0 : TRACK_GAIN * TRACK_MIX[scene].gain, ctx.currentTime, .08); } catch { /* ignore */ } }
    },
    // Download and decode the recorded track (no user gesture needed). Resolves true when it
    // will play; false leaves the synthesised bed in charge.
    async loadTrack({ url, loopStart = 0, loopEnd = 0, fade = .05 } = {}, fetcher = globalThis.fetch) {
      try {
        if (track || !url || !create() || typeof ctx.decodeAudioData !== 'function') return !!track;
        const response = await fetcher(url);
        if (!response.ok) return false;
        const buffer = await ctx.decodeAudioData(await response.arrayBuffer());
        if (track || !(buffer?.duration > 2)) return !!track;
        track = { buffer, ...loopWindow(buffer.duration, { loopStart, loopEnd, fade }), current: null, nextAt: 0, timer: 0 };
        return true;
      } catch { return false; }
    },
    get trackState() { return track ? { ready: true, playing: !!track.current, scene, start: track.start, end: track.end, nextAt: track.nextAt } : { ready: false, playing: false, scene }; },
    play(name, options) { if (muted || !ensure()) return; try { (seasonal[season]?.[name] ?? effects[name])?.(options); } catch { /* best effort */ } },
    // Called every frame with presentation state only.
    update(next) {
      state = next;
      if (muted || !ctx) return;
      if (track) {
        // The track replaces the bed. It starts on the first frame the context runs (after a
        // gesture), so its intro is heard from the top, and it never stops: screens only remix it.
        if (!track.current) startTrack();
        const wanted = next.scene === 'flight' ? 'flight' : 'menu';
        if (wanted !== scene) { scene = wanted; mixTrack(); }
        if (music && track.current) stopMusic();
      }
      const bed = next.music && !track?.current;
      if (!music && bed) startMusic();
      if (music && !bed) stopMusic();
      if (music) {
        const i = next.intensity;
        glide(music.pad.gain, next.active ? .03 + i * .05 : .045, .8);
        glide(music.padFilter.frequency, 500 + i * 2200, .6);
        glide(music.arp.gain, next.active && i > .2 ? .35 + i * .4 : 0, .3);
        glide(music.hats.gain, next.active && i > score.hatsAt ? .9 : 0, .3);
      }
      boostLoop(!!next.boost && next.active);
    },
    suspend() { try { if (ctx?.state === 'running') void ctx.suspend(); } catch { /* ignore */ } },
    // After a hidden tab: resume only a context that was already unlocked by a gesture.
    resume() { try { if (!muted && ctx?.state === 'suspended' && (track?.current || music)) void ctx.resume().catch(() => {}); } catch { /* ignore */ } },
  };
}
