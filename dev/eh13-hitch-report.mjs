// Report builder for dev/eh13-hitch.mjs (dev tooling). Pure: frame rows in, text out.
//
// A row is one animation frame as seen by the harness probe, which runs right after the
// game's own frame callback. Row i's `dt` is the time from frame i-1 to frame i, so a long
// dt is caused by the work of frame i-1: the context printed for a long frame is row i-1
// (its mode, flight time, phases, events, GL work and `cpu`, the main-thread time of the
// game's callback in that frame). With a CPU profile, the samples between the two frame
// starts say where the main thread spent the interval.
const THRESHOLDS = [33, 50, 100, 250, 600];

export function percentile(sorted, p) { return sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(p * (sorted.length - 1) + .5))] : 0; }

function stats(rows) {
  const d = rows.map(r => r.dt).filter(x => x > 0).sort((a, b) => a - b);
  const over = Object.fromEntries(THRESHOLDS.map(t => [t, d.filter(x => x > t).length]));
  return { frames: d.length, p50: percentile(d, .5), p95: percentile(d, .95), p99: percentile(d, .99), max: d.at(-1) ?? 0, over };
}
const fmtStats = s => `${String(s.frames).padStart(6)}  p50 ${s.p50.toFixed(1).padStart(5)}  p95 ${s.p95.toFixed(1).padStart(5)}  p99 ${s.p99.toFixed(1).padStart(6)}  max ${s.max.toFixed(0).padStart(5)}  ` +
  THRESHOLDS.map(t => `>${t}:${String(s.over[t]).padStart(3)}`).join(' ');

// CPU profile: sample timestamps mapped onto performance.now() via the harness sync marks
// (a 12 ms busy loop in a function named hhSync started at a known performance.now()).
function indexProfile(profile, syncMarks) {
  if (!profile) return null;
  const nodes = new Map(profile.nodes.map(n => [n.id, n]));
  const parent = new Map();
  for (const n of profile.nodes) for (const c of n.children || []) parent.set(c, n.id);
  let t = profile.startTime;
  const times = profile.timeDeltas.map(d => (t += d));
  // Offset: first hhSync sample after each mark.
  let offset = null;
  for (const mark of syncMarks) {
    for (let i = 0; i < profile.samples.length; i++) {
      if (nodes.get(profile.samples[i]).callFrame.functionName !== 'hhSync') continue;
      const candidate = times[i] / 1000 - mark;
      // The mark is the loop start; the first sample lands within a sampling interval.
      if (offset === null || Math.abs(candidate - offset) < 50) { offset = candidate; break; }
    }
    if (offset !== null) break;
  }
  if (offset === null) return null;
  const stackOf = id => { const out = []; for (let n = id; n != null; n = parent.get(n)) out.push(nodes.get(n)); return out; };
  return { nodes, times: times.map(x => x / 1000 - offset), samples: profile.samples, deltas: profile.timeDeltas, stackOf };
}
const nameOf = n => { const cf = n.callFrame; const file = cf.url.split('/').pop().split('?')[0]; return `${cf.functionName || '(anon)'}${file ? ' ' + file + ':' + (cf.lineNumber + 1) : ''}`; };
function attribute(prof, from, to, top = 6) {
  const self = new Map(), incl = new Map();
  let total = 0, idle = 0, gc = 0, program = 0;
  for (let i = 0; i < prof.samples.length; i++) {
    const t = prof.times[i];
    if (t < from || t >= to) continue;
    const w = (prof.deltas[i + 1] ?? prof.deltas[i]) / 1000;
    total += w;
    const node = prof.nodes.get(prof.samples[i]), fn = node.callFrame.functionName;
    if (fn === '(idle)') { idle += w; continue; }
    if (fn === '(garbage collector)') gc += w;
    if (fn === '(program)') program += w;
    const k = nameOf(node); self.set(k, (self.get(k) || 0) + w);
    const seen = new Set();
    for (const n of prof.stackOf(prof.samples[i])) {
      if (!/event-horizon|pixi/.test(n.callFrame.url)) continue;
      const key = nameOf(n); if (seen.has(key)) continue; seen.add(key);
      incl.set(key, (incl.get(key) || 0) + w);
    }
  }
  const list = m => [...m].sort((a, b) => b[1] - a[1]).slice(0, top).map(([k, v]) => `${v.toFixed(1)} ms ${k}`);
  return { total, idle, gc, program, self: list(self), incl: list(incl), inclMap: incl };
}

export function buildReport({ rows, loaf, profile, syncMarks, flights, selfPauses, consoleErrors, live, meta }) {
  const out = [];
  const say = (...a) => out.push(a.join(' '));
  say(`== Event Horizon hitch harness: ${meta.gpu}, ${meta.width}x${meta.height} @${meta.dpr}, CPU x${meta.throttle}, tour ${meta.tour}, seed ${meta.seed}, ${meta.minutes} min`);
  say(`   lobby settled in ${(meta.lobbyMs / 1000).toFixed(1)} s; flights ${JSON.stringify(flights.map(f => f.time))}; self-inflicted pauses ${selfPauses}; console errors ${consoleErrors.length}${meta.load ? `; load average ${meta.load}` : ''}`);
  // Stages: rows grouped by harness label (the label in force when the frame ran).
  const byLabel = new Map();
  for (const r of rows) { if (!byLabel.has(r.label)) byLabel.set(r.label, []); byLabel.get(r.label).push(r); }
  say('-- frame interval (ms) by stage');
  for (const [name, list] of byLabel) say(`   ${name.padEnd(16)} ${fmtStats(stats(list))}`);
  const warmed = rows.filter(r => r.label !== 'boot' && r.label !== 'lobby' && r.label !== 'end');
  const flight = rows.filter(r => /:flight$/.test(r.label) && r.mode === 'playing');
  const summary = { all: stats(warmed), flight: stats(flight) };
  say(`   ${'after warm-up'.padEnd(16)} ${fmtStats(summary.all)}`);
  say(`   ${'in flight'.padEnd(16)} ${fmtStats(summary.flight)}`);
  // Tier / scale timeline in flight.
  const steps = [];
  let lastQ = '';
  for (const r of rows) { const q = `${r.tier}@${Math.round(r.scale * 100)}`; if (r.tier && q !== lastQ) { steps.push(`${r.label}${r.time >= 0 ? ' t=' + r.time.toFixed(1) : ''}: ${q}`); lastQ = q; } }
  say('-- quality steps:', steps.length > 24 ? steps.slice(0, 12).join(' | ') + ` | ... (${steps.length}) ... | ` + steps.slice(-6).join(' | ') : steps.join(' | '));
  // Long frames with context.
  const prof = indexProfile(profile, syncMarks);
  if (profile && !prof) say('   (profile could not be aligned: no hhSync samples)');
  const long = [];
  for (let i = 1; i < rows.length; i++) if (rows[i].dt > 50 && rows[i].label !== 'boot') long.push(i);
  say(`-- frames over 50 ms after boot: ${long.length}${long.length > 60 ? ' (longest 60 shown, in time order)' : ''}`);
  const shown = long.length > 60 ? long.slice().sort((a, b) => rows[b].dt - rows[a].dt).slice(0, 60).sort((a, b) => a - b) : long;
  const inclTotals = new Map();
  for (const i of shown) {
    const r = rows[i], p = rows[i - 1];
    const gl = [p.link && `${p.link} links`, p.compile && `${p.compile} compiles`, p.tex && `${p.tex} tex uploads ${(p.texBytes / 1048576).toFixed(1)} MB`, p.sync && `${p.sync} sync GL`].filter(Boolean).join(', ');
    say(`   ${r.dt.toFixed(0).padStart(5)} ms  [${p.label}] mode ${p.mode} t=${p.time.toFixed(2)} ${p.kinds || '-'}${p.dark ? ' dark' + p.dark : ''} ents ${p.ents} ${p.tier}@${Math.round(p.scale * 100)} cpu ${p.cpu.toFixed(1)}${gl ? ' | ' + gl : ''}${p.events ? ' | ev: ' + p.events.slice(0, 120) : ''}`);
    const lf = loaf.find(l => l.start >= p.ts - 2 && l.start < r.ts);
    if (lf) say(`          LoAF ${lf.dur.toFixed(0)} ms (render ${lf.render.toFixed(0)}, style/layout ${lf.style.toFixed(0)}) scripts: ${lf.scripts.slice(0, 3).map(s => `${s.inv || s.fn} ${s.dur}${s.forced ? ' forced ' + s.forced : ''}`).join('; ')}`);
    if (prof) {
      const a = attribute(prof, p.ts, r.ts);
      say(`          profile ${a.total.toFixed(0)} ms: idle ${a.idle.toFixed(0)}, gc ${a.gc.toFixed(0)}, program ${a.program.toFixed(0)}; self: ${a.self.slice(0, 4).join('; ')}`);
      say(`          inclusive: ${a.incl.slice(0, 6).join('; ')}`);
      for (const [k, v] of a.inclMap) inclTotals.set(k, (inclTotals.get(k) || 0) + v);
    }
  }
  if (prof && inclTotals.size) {
    say('-- game/pixi functions, inclusive time summed over the long frames shown:');
    for (const [k, v] of [...inclTotals].sort((a, b) => b[1] - a[1]).slice(0, 20)) say(`   ${v.toFixed(0).padStart(6)} ms  ${k}`);
  }
  // GL work in flight.
  const fl = rows.filter(r => /:flight$/.test(r.label));
  const sum = k => fl.reduce((s, r) => s + (r[k] || 0), 0);
  say(`-- GL work during flight: ${sum('link')} program links, ${sum('compile')} shader compiles, ${sum('tex')} texture uploads (${(sum('texBytes') / 1048576).toFixed(1)} MB), ${sum('sync')} sync calls, ${(sum('bufBytes') / 1048576).toFixed(1)} MB bufferData`);
  say(`-- live GL objects at end: ${JSON.stringify(live)}`);
  if (flights.some(f => f.heapMB)) {
    say('-- per flight (soak): heap after GC, GL objects, renderer textures');
    for (const f of flights) {
      const fr = rows.filter(r => r.label === `f${f.flight}:flight` && r.mode === 'playing');
      const s = stats(fr);
      say(`   f${String(f.flight).padEnd(3)} ${f.time.toFixed(1).padStart(6)} s  heap ${f.heapMB.toFixed(1)} MB  gl ${Object.entries(f.gl).map(([k, v]) => k + ' ' + v).join(', ')}  textures ${f.stats.textures} ${(f.stats.textureBytes / 1048576).toFixed(1)} MB | p50 ${s.p50.toFixed(1)} p95 ${s.p95.toFixed(1)} p99 ${s.p99.toFixed(1)} max ${s.max.toFixed(0)} >50:${s.over[50]}`);
    }
  }
  if (consoleErrors.length) { say('-- console errors:'); for (const e of consoleErrors.slice(0, 20)) say('   ' + e); }
  return { text: out.join('\n'), summary, meta };
}
