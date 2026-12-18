// Event Horizon hitch harness (dev tooling, zero dependencies, Chrome DevTools Protocol).
//
// Flies real flights in a running headless Chrome against the Vite dev server and records
// every frame: its duration, the main-thread time of the frame, what the game was doing
// (mode, flight time, phases, Darkn1de stage, entity counts, the sim events of the ticks
// run in that frame, tier and resolution scale) and the WebGL work issued in it (program
// links, shader compiles, texture uploads and bytes, synchronous reads). It then prints the
// long frames over 33/50/100/250/600 ms with their context, percentiles per stage, self-
// inflicted pauses and, with --profile, where the main thread spent each long frame.
//
// The pilot: the dev autopilot (dev-tools.mjs) is installed as a per-tick input hook
// (game.mjs devHooks.pilot), so a live flight is the same deterministic flight as a warp.
// Seed 609 (ship 1, mirrored course) survives 300 s with it and meets every phase kind,
// a gate offer, all four power-ups, Darkn1de, the Breachstorm and his defeat.
//
// Start Vite (port 5227 by default), then let the harness launch a headless Chrome with a
// fresh profile (--launch; ANGLE/Skia shader caches persist in a reused profile and hide
// first-use stalls), or attach to one already running (--cdp only). For example:
//   node dev/eh13-hitch.mjs --launch metal --cdp 9428 --dpr 2 --json a.json
//   node dev/eh13-hitch.mjs --launch swiftshader --cdp 9427 --dpr 1
// or, attached to a running Chrome (see tmp/eh13/tools/README.md):
//   node dev/eh13-hitch.mjs --cdp 9428 --vite 5227 --dpr 2                      (a) Metal
//   node dev/eh13-hitch.mjs --cdp 9428 --vite 5227 --dpr 2 --throttle 4         (b)
//   node dev/eh13-hitch.mjs --cdp 9427 --vite 5227 --dpr 1                      (c) SwiftShader
//   node dev/eh13-hitch.mjs --cdp 9428 --vite 5227 --phone --throttle 4         (d) 390x844 @3
// Options:
//   --launch metal|swiftshader     start (and stop) headless Chrome, muted, fresh profile.
//   --tour full|short|soak|repro   full: lobby, launch, the whole 305 s flight, tier changes,
//                                  death, results, Fly again and a second flight (default);
//                                  short: the first 80 s only; soak: --flights N back to back
//                                  (default 10) with heap and GL object counts after each;
//                                  repro: seed 777, the first 8 s (the reported stall).
//                                  tiers: --until seconds, then the tier changes only;
//                                  none: lobby only (with --eval <js>, printed).
//                                  shot: the first flight to --until, then --shot, nothing more.
//   --profile                      sample the CPU (500 us) and attribute long frames.
//   --json <file>                  write every frame record and the summary.
//   --seed <n> --until <seconds>   override the course seed and the live flight length.
//   --warp <seconds>               fast-forward flight 1 (dev warp, in the ready screen) first.
//   --trace <file> [--trace-min ms] Chrome trace (events of 2 ms or more by default).
//   --trace-cats a,b,c             trace categories (default: gpu, viz, devtools.timeline).
//   --alloc                        allocation sampling (HeapProfiler) from 10 to 70 s of flight.
//   --cpu                          CPU time of Chrome's processes per flight second.
//   --uncapped (with --launch)     no vsync: frame intervals measure the frame cost.
//   --chrome-flags "..."           extra Chrome switches (with --launch).
//   --shot <file.png>              screenshot at the end of the first flight.
//   --draws                        rendered frames per stage (FPS target checks, with --uncapped).
//   --lock <tier>@<scale>          pin the renderer (dev lockQuality) before flying.
//   --tour adapt [--gpuload N]     GPU load from a second tab at 20-80 s of flight.
//   --fps 60|120|max --quality auto|low|medium|high|ultra   lobby settings before flying.
import { writeFileSync } from 'node:fs';

const argv = process.argv.slice(2);
const opt = (name, fallback) => { const i = argv.indexOf(`--${name}`); return i < 0 ? fallback : argv[i + 1]; };
const flag = name => argv.includes(`--${name}`);
const CDP = +opt('cdp', 9428), VITE = +opt('vite', 5227);
const PHONE = flag('phone');
const DPR = +opt('dpr', PHONE ? 3 : 2), WIDTH = +opt('width', PHONE ? 390 : 1280), HEIGHT = +opt('height', PHONE ? 844 : 800);
const THROTTLE = +opt('throttle', 1), TOUR = opt('tour', 'full'), PROFILE = flag('profile'), ALLOC = flag('alloc');
const SEED = +opt('seed', TOUR === 'repro' ? 777 : 609);
const UNTIL = +opt('until', TOUR === 'full' ? 305 : TOUR === 'short' ? 80 : TOUR === 'soak' ? 30 : TOUR === 'adapt' ? 150 : 8);
const GPU_LOAD = +opt('gpuload', 1500);
const TRACE_MIN_US = +opt('trace-min', 2) * 1000; // trace events shorter than this (ms) are dropped
const WARP = opt('warp', null) == null ? null : +opt('warp'), FLIGHTS = +opt('flights', 10), JSON_OUT = opt('json', null), TRACE = opt('trace', null), FPS = opt('fps', null), QUALITY = opt('quality', null);
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---------------------------------------------------------------- page instrumentation
// Installed before any page script runs. Counts WebGL objects and per-frame GL work, and
// records one compact row per animation frame.
const INSTRUMENT = String.raw`(() => {
  if (window.__hh) return;
  const hh = window.__hh = { frames: [], live: { buffer: 0, texture: 0, program: 0, framebuffer: 0, shader: 0, vao: 0 },
    gl: { link: 0, compile: 0, tex: 0, texBytes: 0, sync: 0, bufBytes: 0 }, events: [], bigUploads: [], label: 'boot', pauses: 0, maxRows: 400000 };
  const bytesOf = a => { const s = a[a.length - 1]; if (a.length >= 9) return (a[3] * a[4] * 4) || 0; return s && s.width ? s.width * s.height * 4 : 0; };
  for (const proto of [window.WebGL2RenderingContext?.prototype, window.WebGLRenderingContext?.prototype].filter(Boolean)) {
    const wrap = (name, fn) => { const orig = proto[name]; if (!orig) return; proto[name] = function (...a) { fn(a); return orig.apply(this, a); }; };
    for (const [kind, c, d] of [['buffer', 'createBuffer', 'deleteBuffer'], ['texture', 'createTexture', 'deleteTexture'], ['program', 'createProgram', 'deleteProgram'],
      ['framebuffer', 'createFramebuffer', 'deleteFramebuffer'], ['shader', 'createShader', 'deleteShader'], ['vao', 'createVertexArray', 'deleteVertexArray']]) {
      wrap(c, () => hh.live[kind]++); wrap(d, a => { if (a[0]) hh.live[kind]--; });
    }
    wrap('linkProgram', () => hh.gl.link++);
    wrap('compileShader', () => hh.gl.compile++);
    for (const n of ['texImage2D', 'texSubImage2D']) wrap(n, a => { const b = bytesOf(a); hh.gl.tex++; hh.gl.texBytes += b;
      // Who uploads big textures, and when (rare, so a stack is affordable).
      if (b >= 1048576 && hh.bigUploads.length < 400) hh.bigUploads.push({ t: performance.now(), mb: +(b / 1048576).toFixed(2), what: (o => o && typeof o === 'object' && !ArrayBuffer.isView(o) ? (o.constructor && o.constructor.name) + (o.src ? ' ' + o.src.split('/').pop() : '') + ' ' + o.width + 'x' + o.height : 'pixels')(a[a.length - 1]), label: hh.label, time: window.__eventHorizonDev?.run?.()?.time ?? -1,
        stack: (Error.stackTraceLimit = 40, new Error().stack || '').split('\n').slice(2).map(l => l.trim().replace(/^at /, '').replace(/\(?https?:\/\/[^/]+\/(src\/activities\/event-horizon\/|node_modules\/\.vite\/deps\/)?/, '').replace(/\?[^:]*:/, ':').replace(/\)$/, '')).filter(l => !/eh13|hitch|wrap|<anonymous>/.test(l)).filter((l, i) => i < 2 || /\.mjs/.test(l)).slice(0, 8).join(' < ') }); });
    for (const n of ['readPixels', 'getBufferSubData', 'finish', 'clientWaitSync', 'getProgramParameter', 'getShaderParameter', 'getError']) wrap(n, () => hh.gl.sync++);
    wrap('bufferData', a => { hh.gl.bufBytes += a[1]?.byteLength ?? (typeof a[1] === 'number' ? a[1] : 0); });
  }
  // Long animation frames (Chrome): script attribution and render/style split.
  hh.loaf = [];
  try { new PerformanceObserver(list => { for (const e of list.getEntries()) if (e.duration >= 50) hh.loaf.push({ start: e.startTime, dur: e.duration, render: e.renderStart ? e.startTime + e.duration - e.renderStart : 0,
    style: e.styleAndLayoutStart ? e.startTime + e.duration - e.styleAndLayoutStart : 0, block: e.blockingDuration,
    scripts: e.scripts.map(s => ({ dur: Math.round(s.duration), fn: s.sourceFunctionName, url: (s.sourceURL || '').split('/').pop().split('?')[0], inv: s.invoker, forced: Math.round(s.forcedStyleAndLayoutDuration) })) }); })
    .observe({ type: 'long-animation-frame', buffered: true }); } catch {}
  let prev = 0;
  const count = a => a ? a.length : 0;
  function probe(ts) {
    requestAnimationFrame(probe);
    const cpu = performance.now() - ts;
    const dev = window.__eventHorizonDev;
    let mode = '', time = -1, kinds = '', dark = 0, ents = '', tier = '', scale = 0;
    try {
      if (dev) {
        mode = dev.mode ? dev.mode() : '';
        const r = dev.run();
        if (r) { time = r.time; kinds = (r.specials || []).map(p => p.kind).join('+'); dark = r.darkStage || 0;
          ents = [count(r.objects), count(r.crossers), count(r.mines), count(r.wells), count(r.comets), count(r.portals), count(r.gates), count(r.powerups), count(r.attacks)].join('/'); }
        const p = dev.pipeline; if (p) { tier = p.tier; scale = p.scale; }
      }
    } catch {}
    const g = hh.gl;
    if (hh.frames.length < hh.maxRows) hh.frames.push([Math.round(ts * 10) / 10, prev ? Math.round((ts - prev) * 10) / 10 : 0, Math.round(cpu * 10) / 10, mode, Math.round(time * 100) / 100, kinds, dark, ents,
      tier, scale, hh.events.join(' '), g.link, g.compile, g.tex, g.texBytes, g.sync, g.bufBytes, hh.label]);
    hh.events.length = 0; g.link = g.compile = g.tex = g.texBytes = g.sync = g.bufBytes = 0;
    prev = ts;
  }
  requestAnimationFrame(probe);
  hh.sync = function hhSync(ms) { const t0 = performance.now(); let x = 0; while (performance.now() - t0 < ms) x += Math.sqrt(x + 1); return [t0, x]; };
})();`;
const COLS = ['ts', 'dt', 'cpu', 'mode', 'time', 'kinds', 'dark', 'ents', 'tier', 'scale', 'events', 'link', 'compile', 'tex', 'texBytes', 'sync', 'bufBytes', 'label'];

// ---------------------------------------------------------------- Chrome
// --launch metal|swiftshader starts a headless Chrome on --cdp with a FRESH profile, so the
// GPU shader and pipeline caches are empty, as for a first-time player (a reused profile
// hides first-use compile stalls), and stops it at the end.
const LAUNCH = opt('launch', null);
let chrome = null, profileDir = null;
if (LAUNCH) {
  const { spawn } = await import('node:child_process');
  const { mkdtempSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  // A Chrome still listening on this port would be driven instead of the fresh one: refuse.
  if (await fetch(`http://localhost:${CDP}/json/version`).then(() => true, () => false)) { console.error(`!! port ${CDP} is already in use by another Chrome: stop it first`); process.exit(2); }
  profileDir = mkdtempSync(`${process.env.HH_TMP || tmpdir()}/eh13-hitch-chrome-`);
  const gpuFlags = LAUNCH === 'swiftshader' ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'];
  chrome = spawn(process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', '--mute-audio',
    `--remote-debugging-port=${CDP}`, `--user-data-dir=${profileDir}`, ...gpuFlags, ...(flag('uncapped') ? ['--disable-gpu-vsync', '--disable-frame-rate-limit'] : []), ...(opt('chrome-flags', '') || '').split(' ').filter(Boolean), '--window-size=1280,800', '--no-first-run', 'about:blank'], { stdio: 'ignore' });
  console.log(`chrome pid ${chrome.pid} (${LAUNCH}, fresh profile ${profileDir})`);
  const t0 = Date.now();
  while (Date.now() - t0 < 30000) { try { await fetch(`http://localhost:${CDP}/json/version`); break; } catch { await sleep(250); } }
}
async function stopChrome() {
  if (!chrome) return;
  chrome.kill('SIGTERM'); await sleep(1500); try { process.kill(chrome.pid, 0); chrome.kill('SIGKILL'); } catch {}
  const { rmSync } = await import('node:fs'); try { rmSync(profileDir, { recursive: true, force: true }); } catch {}
}
for (const event of ['uncaughtException', 'unhandledRejection']) process.on(event, async error => { console.error(error); await stopChrome(); process.exit(1); });
for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, async () => { await stopChrome(); process.exit(130); });

// ---------------------------------------------------------------- CDP plumbing
const target = await (await fetch(`http://localhost:${CDP}/json/new?about:blank`, { method: 'PUT' })).json();
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
let nextId = 0;
const pending = new Map(), consoleErrors = [], traceEvents = [];
let traceDone = null, navigated = 0, reloads = 0;
ws.onmessage = event => {
  const m = JSON.parse(event.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
  if (m.method === 'Page.frameNavigated' && !m.params.frame.parentId && navigated++) { console.log('!! the page reloaded (a source file changed?): this run is invalid'); reloads++; }
  // Keep metadata, frame and label markers, GC, and anything that took 2 ms or more.
  if (m.method === 'Tracing.dataCollected') { for (const e of m.params.value) if (e.ph === 'M' || e.dur >= TRACE_MIN_US || e.name === 'FireAnimationFrame' || e.name === 'TimeStamp' || /GC/.test(e.name)) traceEvents.push(e); return; }
  if (m.method === 'Tracing.tracingComplete') { traceDone?.(); return; }
  if (m.method === 'Runtime.exceptionThrown') consoleErrors.push('exception: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text).split('\n')[0]);
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') consoleErrors.push('console.error: ' + m.params.args.map(a => a.value ?? a.description).join(' ').slice(0, 200));
  if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error' && !/favicon/.test(m.params.entry.url || '')) consoleErrors.push('log: ' + m.params.entry.text.slice(0, 200));
};
const send = (method, params = {}) => new Promise(resolve => { const id = ++nextId; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
// --cpu: CPU time of Chrome's processes per second of flight (SystemInfo on the browser target).
// Frame times on a software GPU swing with machine load; CPU time per flight second does much less.
let browserWs = null, browserId = 0;
async function processCpu() {
  if (!browserWs) {
    browserWs = new WebSocket((await (await fetch(`http://localhost:${CDP}/json/version`)).json()).webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { browserWs.onopen = resolve; browserWs.onerror = reject; });
  }
  const id = ++browserId;
  const reply = await new Promise(resolve => { browserWs.onmessage = e => { const m = JSON.parse(e.data); if (m.id === id) resolve(m); }; browserWs.send(JSON.stringify({ id, method: 'SystemInfo.getProcessInfo' })); });
  const byType = {};
  for (const p of reply.result?.processInfo ?? []) byType[p.type] = (byType[p.type] ?? 0) + p.cpuTime;
  return byType;
}
const cpuFlights = [];
async function ev(expression) {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) throw new Error(`page: ${r.result.exceptionDetails.exception?.description ?? r.result.exceptionDetails.text}`);
  return r.result?.result?.value;
}
const key = (type, code = 'Space') => send('Input.dispatchKeyEvent', { type, code, key: code === 'Space' ? ' ' : code, windowsVirtualKeyCode: code === 'Space' ? 32 : 0 });
const label = name => ev(`window.__hh.label=${JSON.stringify(name)};console.timeStamp(${JSON.stringify(name)})`);
const mode = () => ev(`window.__eventHorizonDev?.mode?.()`);
// A real press on an element (pointerdown ... release 80 ms later ... click), as a pilot does.
async function clickEl(selector) {
  const r = await ev(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});e.scrollIntoView({block:'center'});const b=e.getBoundingClientRect();return {x:b.x+b.width/2,y:b.y+b.height/2}})()`);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x, y: r.y });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', clickCount: 1 });
  await sleep(80);
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x, y: r.y, button: 'left', clickCount: 1 });
}

await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');
await send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: DPR, mobile: PHONE });
if (PHONE) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
if (THROTTLE > 1) await send('Emulation.setCPUThrottlingRate', { rate: THROTTLE });
await send('Page.addScriptToEvaluateOnNewDocument', { source: INSTRUMENT });
// --draws: also record when the game actually rendered (a GL draw happened since the last
// animation frame), to check the FPS target's frame skipping on an uncapped browser.
if (flag('draws')) await send('Page.addScriptToEvaluateOnNewDocument', { source: String.raw`(() => {
  const hh = window.__hh; hh.renders = []; let drew = false;
  for (const proto of [window.WebGL2RenderingContext?.prototype, window.WebGLRenderingContext?.prototype].filter(Boolean))
    for (const n of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) { const o = proto[n]; if (o) proto[n] = function (...a) { drew = true; return o.apply(this, a); }; }
  const loop = t => { if (drew) { drew = false; if (hh.renders.length < 200000) hh.renders.push([t, hh.label]); } requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
})()` });
if (PROFILE) { await send('Profiler.enable'); await send('Profiler.setSamplingInterval', { interval: 500 }); }
if (TRACE) await send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { recordMode: 'recordContinuously',
  includedCategories: opt('trace-cats', null) ? opt('trace-cats').split(',') : TOUR === 'repro' || TOUR === 'tiers' ? ['gpu', 'gpu.angle', 'disabled-by-default-gpu.angle', 'gpu.capture', 'viz', 'toplevel', 'v8', 'blink', 'cc', 'disabled-by-default-devtools.timeline', 'devtools.timeline'] : ['gpu', 'viz', 'disabled-by-default-devtools.timeline', 'devtools.timeline'] } });
await send('Page.navigate', { url: `http://localhost:${VITE}/activities/event-horizon/index.html?eh=seed:${SEED};ship:${SEED & 3}` });
if (PROFILE) await send('Profiler.start');
const syncMarks = [];
async function syncMark() { if (PROFILE) syncMarks.push((await ev(`window.__hh.sync(12)`))[0]); }

const until = async (fn, ms, step = 100) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await sleep(step); } return false; };
await until(() => ev(`!!(window.__eventHorizonDev?.labs && window.__eventHorizonDev.gpu())`), 30000);
await syncMark();
const gpuName = await ev(`(()=>{const c=window.__eventHorizonDev.gpu().caps;return c.gpu+(c.software?' (software)':'')+(c.hdr?' hdr':'')})()`);
if (QUALITY) await ev(`(()=>{const s=document.getElementById('quality');s.value=${JSON.stringify(QUALITY)};s.dispatchEvent(new Event('change'));})()`);
const LOCK = opt('lock', null);
if (FPS) await ev(`(()=>{const s=document.getElementById('fps-target');s.value=${JSON.stringify(FPS)};s.dispatchEvent(new Event('change'));})()`);

if (LOCK) { const [tier, scale] = LOCK.split('@'); await ev(`window.__eventHorizonDev.lockQuality(${JSON.stringify(tier)}, ${+(scale || 1)})`); }
// Lobby: let the warm-up and the lobby bakes finish; done = 60 consecutive frames under 50 ms.
await label('lobby');
const lobbyStart = Date.now();
await until(() => ev(`(()=>{const f=window.__hh.frames;if(f.length<60)return false;return f.slice(-60).every(r=>r[1]<50);})()`), 25000, 250);
const lobbyMs = Date.now() - lobbyStart;
await sleep(1000);

// The pilot: the dev autopilot per tick; 'dive' lets go so the ship falls in.
await ev(`(()=>{const d=window.__eventHorizonDev;window.__hh.pilot='auto';
  d.hooks.pilot=s=>window.__hh.pilot==='auto'?d.labs.autopilot(s):{boost:false,dash:false};
  d.hooks.tick=s=>{for(const e of s.events){const t=e.type;if(t==='near'||t==='graze'||t==='shard'||t==='combo')continue;window.__hh.events.push(e.kind?t+':'+e.kind:t);}};})()`);

const flights = [];
let selfPauses = 0, allocState = null;
async function resumeIfPaused(tag) {
  if (await mode() !== 'paused') return false;
  selfPauses++;
  const t = await ev(`window.__eventHorizonDev.run().time`);
  console.log(`  !! self-inflicted pause during ${tag} at flight time ${t.toFixed(2)} s; resuming`);
  await ev(`document.getElementById('launch').click()`);
  return true;
}
async function flight(name, untilTime, { fresh = true, onTime = null } = {}) {
  await label(`${name}:ready`);
  if (fresh) {
    // Older builds (before the casual() hook) start the first flight through fly().
    if (flights.length === 0 && !(await ev(`!!window.__eventHorizonDev.casual`))) await ev(`window.__eventHorizonDev.fly()`);
    else {
      if (flights.length === 0) { await ev(`window.__eventHorizonDev.casual()`); await sleep(500); }
      await clickEl('#launch'); // "Launch" in the lobby, "Fly again" on the results screen
      // casual() shows the ship picker on a later frame; on a slow renderer that can move the
      // button between measuring and clicking it. Click again if nothing started.
      for (let retry = 0; retry < 3 && !(await until(async () => (await mode()) !== 'intro', 3000, 50)); retry++) {
        console.log(`  ${name}: Launch did not start a flight, clicking again`); await clickEl('#launch');
      }
    }
    if (!(await until(async () => (await mode()) === 'ready', 15000, 50))) console.log(`  !! ${name}: the flight did not reach the ready screen`);
  }
  await sleep(1500); // the ready screen as a player sees it
  if (WARP && name === 'f1') { await label(`${name}:warp`); console.log('  warp', JSON.stringify(await ev(`window.__eventHorizonDev.warp(${WARP})`))); await sleep(2500); }
  await ev(`window.__hh.pilot='auto'`);
  await label(`${name}:flight`);
  const cpu0 = flag('cpu') ? await processCpu() : null, cpuFlight0 = cpu0 ? await ev(`window.__eventHorizonDev.run().time`) : 0;
  await key('keyDown'); await sleep(60); await key('keyUp');
  const t0 = Date.now();
  let last = 0;
  while (true) {
    await sleep(250);
    await resumeIfPaused(name);
    const s = await ev(`(()=>{const r=window.__eventHorizonDev.run();return {t:r.time,alive:r.alive,m:window.__eventHorizonDev.mode()}})()`);
    if (!s.alive || s.m === 'dead' || s.t >= untilTime) break;
    if (s.t - last >= 30) { last = s.t; console.log(`  ${name}: t=${s.t.toFixed(0)} s`); }
    if (onTime) await onTime(s.t);
    // --alloc: sample every allocation (collected ones included) from 10 s to 70 s of flight 1.
    if (ALLOC && name === 'f1' && !allocState && s.t >= 10) {
      allocState = { t0: s.t, wall: Date.now() };
      await send('HeapProfiler.enable');
      await send('HeapProfiler.startSampling', { samplingInterval: 8192, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
    }
    if (ALLOC && allocState && !allocState.profile && s.t >= allocState.t0 + 60) {
      allocState.profile = (await send('HeapProfiler.stopSampling')).result.profile;
      allocState.seconds = s.t - allocState.t0; allocState.wallSeconds = (Date.now() - allocState.wall) / 1000;
    }
    if (Date.now() - t0 > (untilTime + 120) * 1000) { console.log('  flight timed out'); break; }
  }
  if (cpu0) {
    const cpu1 = await processCpu(), seconds = (await ev(`window.__eventHorizonDev.run().time`)) - cpuFlight0;
    const perSecond = Object.fromEntries(Object.keys(cpu1).map(k => [k, +((cpu1[k] - (cpu0[k] ?? 0)) * 1000 / seconds).toFixed(0)]));
    cpuFlights.push({ name, seconds: +seconds.toFixed(1), msPerFlightSecond: perSecond });
    console.log(`  ${name}: CPU ms per flight second ${JSON.stringify(perSecond)} over ${seconds.toFixed(1)} s`);
  }
  return ev(`window.__eventHorizonDev.run().time`);
}
async function crash(name) {
  await label(`${name}:death`);
  await ev(`window.__hh.pilot='dive'`);
  await until(async () => { await resumeIfPaused(name); return (await mode()) === 'dead'; }, 30000, 100);
  await label(`${name}:results`);
  await until(() => ev(`!document.getElementById('results').hidden`), 10000, 100);
  await sleep(2500);
}
async function tierChanges(name) {
  for (const q of ['low', 'ultra', 'medium', 'auto']) {
    await label(`${name}:tier-${q}`);
    await ev(`(()=>{const s=document.getElementById('quality');s.value='${q}';s.dispatchEvent(new Event('change'));})()`);
    await sleep(2500); await resumeIfPaused(name);
  }
}
async function snapshot() {
  await send('HeapProfiler.collectGarbage'); await sleep(300); await send('HeapProfiler.collectGarbage');
  const heap = (await send('Runtime.getHeapUsage')).result;
  const gl = await ev(`({...window.__hh.live})`);
  const stats = await ev(`(()=>{const s=window.__eventHorizonDev.state().stats||{};return {textures:s.textures,textureBytes:s.textureBytes,targetBytes:s.targetBytes,objects:s.objects,particles:s.particles,stageChildren:s.stageChildren}})()`);
  return { heapMB: +(heap.usedSize / 1048576).toFixed(2), gl, stats };
}

// --tour adapt: from 20 s to 80 s of flight the page also draws a heavy full-screen fragment
// shader (--gpuload iterations per pixel) on its own offscreen WebGL canvas every frame, so
// the GPU is busy and the controller has to step down, then climb back once the load is gone.
// (A second tab would hide the game's tab, which pauses the flight.)
const LOAD_SCRIPT = n => `(() => {
  const c = document.createElement('canvas'); c.width = innerWidth * devicePixelRatio; c.height = innerHeight * devicePixelRatio;
  const gl = c.getContext('webgl2');
  const sh = (t, src) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, '#version 300 es\\nin vec2 q;void main(){gl_Position=vec4(q,0,1);}'));
  gl.attachShader(p, sh(gl.FRAGMENT_SHADER, '#version 300 es\\nprecision highp float;uniform float t;uniform int n;out vec4 o;void main(){vec2 u=gl_FragCoord.xy*.001;float a=0.;for(int i=0;i<n;i++){a+=sin(u.x*float(i)+t)*cos(u.y*float(i)-t);}o=vec4(a*1e-4,0,0,1);}'));
  gl.linkProgram(p); gl.useProgram(p); const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.uniform1i(gl.getUniformLocation(p, 'n'), ${n});
  let on = true;
  const f = t => { if (!on) return; gl.uniform1f(gl.getUniformLocation(p, 't'), t * .001); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.flush(); requestAnimationFrame(f); };
  requestAnimationFrame(f); window.__hhLoad = { stop() { on = false; gl.getExtension('WEBGL_lose_context')?.loseContext(); } };
})()`;
let loadOn = false;
async function gpuLoad(on) {
  if (on && !loadOn) { loadOn = true; await ev(LOAD_SCRIPT(GPU_LOAD)); console.log(`  GPU load on (${GPU_LOAD} iterations per pixel)`); }
  else if (!on && loadOn) { loadOn = false; await ev('window.__hhLoad?.stop()'); console.log('  GPU load off'); }
}

const started = Date.now();
const { loadavg } = await import('node:os');
const loadStart = loadavg().map(x => x.toFixed(1)).join(' ');
const loadSamples = [loadavg()[0]];
const loadTimer = setInterval(() => loadSamples.push(loadavg()[0]), 5000);
const drained = [];
const EVAL = opt('eval', null);
if (EVAL) console.log('eval:', JSON.stringify(await ev(EVAL)));
if (TOUR === 'none') {
  // --eval only
} else if (TOUR === 'adapt') {
  const t1 = await flight('f1', UNTIL, { onTime: async t => { if (t >= 20 && t < 80 && !loadOn) await gpuLoad(true); if (t >= 80 && loadOn) await gpuLoad(false); } });
  await gpuLoad(false);
  flights.push({ flight: 1, time: +t1.toFixed(1) });
} else if (TOUR === 'soak') {
  for (let i = 1; i <= FLIGHTS; i++) {
    const t = await flight(`f${i}`, UNTIL);
    await crash(`f${i}`);
    // The harness's own frame records live in the page: take them out before measuring the heap.
    drained.push(...await ev('window.__hh.frames.splice(0)'));
    const snap = await snapshot();
    flights.push({ flight: i, time: +t.toFixed(1), ...snap });
    console.log(`  flight ${i}: ${t.toFixed(1)} s, heap ${snap.heapMB} MB, gl ${JSON.stringify(snap.gl)}, textures ${snap.stats.textures} (${(snap.stats.textureBytes / 1048576).toFixed(1)} MB)`);
  }
} else {
  const t1 = await flight('f1', UNTIL);
  if (opt('shot', null)) { // --shot <file.png>: the frame at the end of f1 (with --lock for a fixed tier)
    const { writeFileSync: write } = await import('node:fs');
    const r = await send('Page.captureScreenshot', { format: 'png' }); write(opt('shot'), Buffer.from(r.result.data, 'base64')); console.log(`shot -> ${opt('shot')}`);
  }
  flights.push({ flight: 1, time: +t1.toFixed(1) });
  if (TOUR === 'tiers') await tierChanges('f1');
  else if (TOUR !== 'repro' && TOUR !== 'shot') {
    await tierChanges('f1');
    await crash('f1');
    const t2 = await flight('f2', 20);
    flights.push({ flight: 2, time: +t2.toFixed(1) });
    await crash('f2');
  }
}
if (opt('eval-end', null)) console.log('eval-end:', JSON.stringify(await ev(opt('eval-end'))));
await syncMark();
await label('end');
if (TRACE) { const done = new Promise(r => { traceDone = r; }); await send('Tracing.end'); await done; writeFileSync(TRACE, JSON.stringify({ traceEvents })); console.log(`trace: ${traceEvents.length} events -> ${TRACE}`); }

// ---------------------------------------------------------------- collect and report
const rows = [...drained, ...await ev(`window.__hh.frames`)].map(r => Object.fromEntries(COLS.map((c, i) => [c, r[i]])));
const loaf = await ev(`window.__hh.loaf`);
const bigUploads = await ev(`window.__hh.bigUploads`);
if (flag('draws')) {
  const renders = await ev(`window.__hh.renders`), rafs = rows.length;
  const byLabel = new Map(); for (let i = 1; i < renders.length; i++) { const [t, l] = renders[i]; if (l !== renders[i - 1][1]) continue; (byLabel.get(l) ?? byLabel.set(l, []).get(l)).push(t - renders[i - 1][0]); }
  console.log(`-- rendered frames (GL draws) per stage; ${rafs} animation frames in all`);
  for (const [l, d] of byLabel) { d.sort((a, b) => a - b); const mean = d.reduce((a, b) => a + b, 0) / d.length; console.log(`   ${l.padEnd(16)} ${String(d.length).padStart(6)} renders, mean ${mean.toFixed(2)} ms (${(1000 / mean).toFixed(0)} fps), p50 ${d[d.length >> 1].toFixed(2)} ms`); }
  console.log(`   pipeline: ${JSON.stringify(await ev('window.__eventHorizonDev.state().pipeline'))}`);
}
const live = await ev(`({...window.__hh.live})`);
let profile = null;
if (PROFILE) profile = (await send('Profiler.stop')).result.profile;
const { buildReport } = await import('./eh13-hitch-report.mjs');
let allocText = '';
if (allocState?.profile) {
  // Self bytes per function over the window (sampled; collected objects included).
  const by = new Map(); let total = 0;
  const walk = n => { const size = n.selfSize; total += size; const cf = n.callFrame; const k = `${cf.functionName || '(anon)'} ${cf.url.split('/').pop().split('?')[0]}:${cf.lineNumber + 1}`; by.set(k, (by.get(k) || 0) + size); for (const c of n.children) walk(c); };
  walk(allocState.profile.head);
  allocText = `-- allocation in flight (${allocState.seconds.toFixed(0)} s of flight, ${allocState.wallSeconds.toFixed(0)} s wall): ${(total / 1048576).toFixed(1)} MB, ${(total / 1048576 / allocState.wallSeconds).toFixed(2)} MB/s\n` +
    [...by].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, v]) => `   ${(v / 1024).toFixed(0).padStart(7)} KB  ${k}`).join('\n');
}
if (reloads) consoleErrors.push(`page reloaded ${reloads}x during the run: results invalid`);
const report = buildReport({ rows, loaf, profile, syncMarks, flights, selfPauses, consoleErrors, live,
  meta: { load: `${loadStart} -> ${loadavg().map(x => x.toFixed(1)).join(' ')} (1-min max ${Math.max(...loadSamples).toFixed(1)}, mean ${(loadSamples.reduce((a, b) => a + b, 0) / loadSamples.length).toFixed(1)})`, cdp: CDP, gpu: gpuName, dpr: DPR, width: WIDTH, height: HEIGHT, throttle: THROTTLE, tour: TOUR, seed: SEED, lobbyMs, cpu: cpuFlights, minutes: +((Date.now() - started) / 60000).toFixed(1) } });
console.log(report.text);
if (allocText) console.log(allocText);
{ const after = bigUploads.filter(u => u.label !== 'boot');
  if (after.length) { console.log(`-- uploads of 1 MB or more after boot: ${after.length}`); for (const u of after.slice(0, 40)) console.log(`   ${u.mb} MB [${u.label}] t=${u.time.toFixed?.(1)} ${u.what} ${u.stack}`); } }
if (JSON_OUT) writeFileSync(JSON_OUT, JSON.stringify({ meta: report.meta, summary: report.summary, selfPauses, flights, rows, loaf, bigUploads, consoleErrors }, null, 0));
clearInterval(loadTimer);
await send('Emulation.setCPUThrottlingRate', { rate: 1 });
await fetch(`http://localhost:${CDP}/json/close/${target.id}`);
ws.close(); browserWs?.close();
await stopChrome();
process.exit(0);
