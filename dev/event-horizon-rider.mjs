// Development-only tool: measure a rider image's anchors and cape region, and preview the
// cape in the wind at game size. Open /dev/event-horizon-rider.html on the dev server.
// Vite's production entrypoints exclude this page (see rollupOptions.input).
//
// Steps for new ship art (ship-N-grip.webp in public/activities/event-horizon/assets/):
//   1. Drop the file on the image (or pick it in the list once it is in the assets folder).
//   2. Place nose, nozzle, cape root (top, bottom) and cape tip; adjust widths until the
//      tint covers the cloth and nothing rigid (hood, hands, boots, vehicle).
//   3. Check the preview at game size, then copy the printed entry over the ship's
//      shipEntry(...) line in src/activities/event-horizon/rocket-art.mjs.
import { Application, Container, Graphics, ImageSource, Texture } from 'pixi.js';
import { SHIP_RIDERS } from '../src/activities/event-horizon/rocket-art.mjs';
import { capeFrame, capeWeights, capeWind, createCapeMotion } from '../src/activities/event-horizon/cape-fx.mjs';
import { createCapeMesh } from '../src/activities/event-horizon/pixi-cape.mjs';

const ASSETS = '/activities/event-horizon/assets/';
const REST_ANGLE = Math.PI * .23; // the rider's resting flight rotation (pixi-renderer.mjs)
const $ = id => document.getElementById(id);
const art = $('art'), ctx = art.getContext('2d'), S = art.width;
const round = v => Math.round(v * 1000) / 1000;
const clone = entry => JSON.parse(JSON.stringify(entry));

// Every known entry, ship by ship (the same file may appear more than once).
const entries = [];
for (const [rider, ships] of Object.entries(SHIP_RIDERS)) ships.forEach((entry, ship) => entries.push({ label: `${rider} · ship ${ship} · ${entry.src}`, entry }));
for (const [i, { label }] of entries.entries()) $('rider').append(new Option(label, String(i)));

let current = clone(entries[0].entry), image = null, tool = 'nose';
const TOOLS = [['nose', 'Nose'], ['nozzle', 'Nozzle'], ['root0', 'Cape root top'], ['root1', 'Cape root bottom'], ['tip', 'Cape tip']];
for (const [id, name] of TOOLS) {
  const b = document.createElement('button'); b.textContent = name; b.dataset.tool = id;
  b.addEventListener('click', () => { tool = id; sync(); }); $('tools').append(b);
}

function sparksFor(nozzle) {
  // Boost sparks leave the nozzle where it sits at the resting flight angle.
  const c = Math.cos(REST_ANGLE), s = Math.sin(REST_ANGLE);
  return [round(nozzle[0] * c - nozzle[1] * s), round(nozzle[0] * s + nozzle[1] * c)];
}
function entryText() {
  const e = current, cape = e.cape, v = p => `[${p.map(round).join(', ')}]`;
  return `shipEntry('${e.src}', {\n  nose: ${v(e.nose)}, nozzle: ${v(e.nozzle)}, sparks: ${v(e.sparks)},\n` +
    `  cape: Object.freeze({ root: [${v(cape.root[0])}, ${v(cape.root[1])}], tip: ${v(cape.tip)}, width: ${v(cape.width)}, pad: ${round(cape.pad)}, falloff: ${round(cape.falloff)} }),\n}),`;
}

function load(src) {
  const img = new Image();
  img.onload = () => { image = img; draw(); preview.setImage(img); $('status').textContent = `${img.naturalWidth} × ${img.naturalHeight}${img.naturalWidth !== img.naturalHeight ? ' — NOT SQUARE: riders must be square' : ''}`; };
  img.onerror = () => { image = null; draw(); $('status').textContent = `Could not load ${src} (missing file?)`; };
  img.src = src;
}
function choose(i) { current = clone(entries[i].entry); load(ASSETS + current.src); sync(); }

function draw() {
  ctx.clearRect(0, 0, S, S);
  if (image) ctx.drawImage(image, 0, 0, S, S);
  const P = ([x, y]) => [(x + .5) * S, (y + .5) * S];
  const f = capeFrame(current.cape);
  if ($('tint').checked) {
    // Freedom of motion, sampled every 8 px: cyan where the cloth may move.
    const p = {};
    for (let y = 0; y < S; y += 8) for (let x = 0; x < S; x += 8) {
      capeWeights(f, (x + 4) / S - .5, (y + 4) / S - .5, p);
      if (p.w > .01) { ctx.fillStyle = `rgba(80,230,255,${(.12 + .4 * p.w).toFixed(3)})`; ctx.fillRect(x, y, 8, 8); }
    }
  }
  // The band outline (cloth half-width, then the pad), root to just past the tip.
  ctx.lineWidth = 1.5;
  for (const [extra, dash] of [[0, []], [current.cape.pad, [5, 4]]]) {
    ctx.setLineDash(dash); ctx.strokeStyle = '#7ff1ff'; ctx.beginPath();
    const outline = [];
    for (const side of [1, -1]) for (let i = 0; i <= 20; i++) {
      const s = (side > 0 ? i : 20 - i) / 20 * 1.2, half = current.cape.width[0] + (current.cape.width[1] - current.cape.width[0]) * Math.min(s, 1) + extra;
      outline.push(P([f.mx + f.ux * f.length * s + f.nx * half * side, f.my + f.uy * f.length * s + f.ny * half * side]));
    }
    outline.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.closePath(); ctx.stroke();
  }
  ctx.setLineDash([]);
  // Falloff line: motion fades in between the root and here.
  const fall = [f.mx + f.ux * f.length * current.cape.falloff, f.my + f.uy * f.length * current.cape.falloff];
  ctx.strokeStyle = '#7ff1ff88'; ctx.beginPath();
  ctx.moveTo(...P([fall[0] + f.nx * .08, fall[1] + f.ny * .08])); ctx.lineTo(...P([fall[0] - f.nx * .08, fall[1] - f.ny * .08])); ctx.stroke();
  ctx.lineWidth = 3; ctx.strokeStyle = '#7ff1ff'; ctx.beginPath(); ctx.moveTo(...P(current.cape.root[0])); ctx.lineTo(...P(current.cape.root[1])); ctx.stroke();
  const dot = (p, color, r = 6) => { const [x, y] = P(p); ctx.fillStyle = color; ctx.strokeStyle = '#000'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); };
  dot(current.cape.tip, '#7ff1ff'); dot(current.cape.root[0], '#7ff1ff', 4); dot(current.cape.root[1], '#7ff1ff', 4);
  dot(current.nose, '#ff5a4a'); dot(current.nozzle, '#ffb35c');
  // Sparks are a world-space point at the resting angle, so mark the nozzle direction only.
  dot(current.sparks, '#ffe066', 3);
  $('out').value = entryText();
}

function sync() {
  for (const b of $('tools').children) b.setAttribute('aria-pressed', String(b.dataset.tool === tool));
  $('w0').value = current.cape.width[0]; $('w1').value = current.cape.width[1]; $('pad').value = current.cape.pad; $('falloff').value = current.cape.falloff;
  draw(); preview.setCape(current);
}

art.addEventListener('click', e => {
  const r = art.getBoundingClientRect(), p = [round((e.clientX - r.left) / r.width - .5), round((e.clientY - r.top) / r.height - .5)];
  const cape = current.cape = { ...current.cape, root: current.cape.root.map(q => q.slice()) };
  if (tool === 'nose') current.nose = p;
  else if (tool === 'nozzle') { current.nozzle = p; current.sparks = sparksFor(p); }
  else if (tool === 'root0') cape.root[0] = p;
  else if (tool === 'root1') cape.root[1] = p;
  else if (tool === 'tip') cape.tip = p;
  sync();
});
for (const id of ['w0', 'w1', 'pad', 'falloff']) $(id).addEventListener('input', () => {
  const v = Number($(id).value); if (!(v > 0)) return;
  const cape = current.cape = { ...current.cape, width: current.cape.width.slice() };
  if (id === 'w0') cape.width[0] = v; else if (id === 'w1') cape.width[1] = v; else cape[id] = v;
  sync();
});
$('tint').addEventListener('change', draw);
$('rider').addEventListener('change', e => choose(Number(e.target.value)));
function useFile(file) {
  if (!file) return;
  current = { ...clone(entries[0].entry), src: file.name };
  load(URL.createObjectURL(file)); sync();
}
$('file').addEventListener('change', e => useFile(e.target.files[0]));
art.addEventListener('dragover', e => { e.preventDefault(); art.classList.add('drop'); });
art.addEventListener('dragleave', () => art.classList.remove('drop'));
art.addEventListener('drop', e => { e.preventDefault(); art.classList.remove('drop'); useFile(e.dataTransfer.files[0]); });

// ---- live preview: the real cape mesh, at game size (75 px, 1280x800 desktop) and 4x.
const preview = await (async () => {
  const app = new Application();
  await app.init({ canvas: $('preview'), width: 520, height: 420, resolution: Math.min(2, devicePixelRatio || 1), autoDensity: true, background: 0x0a1630, antialias: true, preference: 'webgl' });
  const riders = [[75, 70, 70], [300, 330, 210]].map(([size, x, y]) => {
    const holder = new Container(); holder.position.set(x, y); app.stage.addChild(holder);
    const mesh = createCapeMesh(current.cape); mesh.mesh.scale.set(size); holder.addChild(mesh.mesh);
    const marks = new Graphics(); holder.addChild(marks);
    return { size, holder, mesh, marks };
  });
  const motion = createCapeMotion();
  let texture = null, t = 0;
  const flights = {
    intro: { mode: 'intro' }, flight: { mode: 'playing', flying: true }, boost: { mode: 'playing', flying: true, boost: 1, velocity: .3 },
    deep: { mode: 'playing', flying: true, multiplier: 4.5, tide: 1 }, phase: { mode: 'playing', flying: true, phase: true }, dying: { mode: 'dead', dying: 1 },
  };
  app.ticker.add(ticker => {
    const dt = ticker.deltaMS / 1000; t += dt;
    const flight = flights[$('wind').value] ?? flights.flight;
    const rotation = REST_ANGLE - (flight.flying ? .6 * .22 * Math.sin(t * 1.3) : 0);
    motion.step(dt, capeWind(flight), rotation);
    for (const r of riders) { r.holder.rotation = rotation; r.mesh.update(motion.state); }
  });
  return {
    setImage(img) {
      texture?.destroy(true);
      texture = new Texture({ source: new ImageSource({ resource: img }) });
      for (const r of riders) r.mesh.setTexture(texture);
    },
    setCape(entry) {
      for (const r of riders) {
        r.mesh.setCape(entry.cape);
        // Nose (red) and nozzle (orange) markers ride with the sprite.
        r.marks.clear();
        for (const [p, color] of [[entry.nose, 0xff5a4a], [entry.nozzle, 0xffb35c]]) r.marks.circle(p[0] * r.size, p[1] * r.size, Math.max(1.5, r.size * .012)).fill(color);
      }
    },
  };
})();

choose(0);
