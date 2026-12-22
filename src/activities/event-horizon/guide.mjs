import template from './guide.html?raw';
import './guide.css';
import { items } from './guide-catalog.mjs';
import { createPreview } from './guide-scenes.mjs';
import { buildReference } from './guide-reference.mjs';
import { riderArt } from './rocket-art.mjs';
import { seasonTheme } from './seasonal.mjs';
import { drawGate, drawPowerUp } from './entity-art.mjs';

const pad = (i) => String(i).padStart(2, '0');
export function mountGuide({ root, instructions, panels, riderImage, reduced, hangar }) {
  root.innerHTML = template;
  const $ = (id) => document.getElementById('guide-' + id);
  const ctx = $('demo').getContext('2d', { alpha: false });
  const groups = [...new Set(items.map((i) => i.group))];
  let active = 0,
    elapsed = 0,
    playing = !reduced(),
    page = 'watch',
    sample,
    dirty = true,
    stamp = 0,
    wasReduced = reduced();
  const nav = [...root.querySelectorAll('[data-page]')];
  function show(name) {
    page = name;
    if (name === 'fleet') updatePrices(hangar());
    for (const b of nav) {
      const selected = b.dataset.page === page;
      b.setAttribute('aria-pressed', String(selected));
      const section = b.dataset.page === 'controls' ? instructions : $(b.dataset.page);
      section.hidden = !selected;
    }
    panels.scrollTop = 0;
    dirty = true;
  }
  for (const b of nav) b.onclick = () => show(b.dataset.page);
  $('count').textContent = items.length + ' clips · ' + groups.length + ' chapters';
  const buttons = items.map((x, i) => {
    const b = document.createElement('button'),
      num = document.createElement('span');
    num.textContent = pad(i + 1);
    b.append(num, x.name);
    b.onclick = () => choose(i);
    return b;
  });
  for (const g of groups) {
    const indexes = items.flatMap((x, i) => (x.group === g ? [i] : []));
    const d = document.createElement('details'),
      o = document.createElement('optgroup');
    o.label = g;
    d.innerHTML = '<summary>' + g + '<span>' + indexes.length + '</span></summary>';
    for (const i of indexes) {
      d.append(buttons[i]);
      o.append(new Option(pad(i + 1) + ' · ' + items[i].name, i));
    }
    $('list').append(d);
    $('pick').append(o);
  }
  const nothing = document.createElement('p');
  nothing.textContent = 'No matching clips. Try shield or mine.';
  nothing.hidden = true;
  $('list').append(nothing);
  function filter() {
    const q = $('q').value.toLowerCase().trim();
    buttons.forEach((b, i) => {
      b.hidden = !Object.values(items[i]).join(' ').toLowerCase().includes(q);
    });
    for (const d of $('list').querySelectorAll('details')) {
      d.hidden = !d.querySelector('button:not([hidden])');
      d.open = q ? !d.hidden : d.contains(buttons[active]);
    }
    nothing.hidden = buttons.some((b) => !b.hidden);
  }
  $('q').oninput = filter;
  $('q').onkeydown = (e) => {
    if (e.key === 'Enter') {
      const match = buttons.findIndex((b) => !b.hidden);
      if (match >= 0) choose(match);
    }
  };
  function choose(i) {
    buttons[active].removeAttribute('aria-current');
    active = (i + items.length) % items.length;
    const x = items[active],
      button = buttons[active];
    if (button.hidden) {
      $('q').value = '';
      filter();
    }
    button.setAttribute('aria-current', 'true');
    button.parentNode.open = true;
    $('pick').value = active;
    $('demo').height = x.group === 'Boss' ? 720 : 540;
    $('watch').classList.toggle('guide-boss', x.group === 'Boss');
    $('category').textContent = x.group + '   /   ' + pad(active + 1) + ' of ' + items.length;
    for (const n of ['tag', 'name', 'tip', 'more']) $(n).textContent = x[n];
    $('demo').setAttribute('aria-label', x.name + '. ' + x.tip);
    $('next').textContent = 'Next · ' + items[(active + 1) % items.length].name + ' →';
    elapsed = playing ? 0 : 1200;
    sample = createPreview(x);
    dirty = true;
    const list = $('list'),
      p = button.getBoundingClientRect(),
      r = list.getBoundingClientRect();
    if (p.bottom > r.bottom || p.top < r.top) list.scrollTop += p.top - r.top - 48;
    if ($('name').getBoundingClientRect().top < panels.getBoundingClientRect().top) panels.scrollTop = 0;
  }
  function play(val) {
    playing = val;
    $('toggle').textContent = val ? 'Pause' : 'Play';
  }
  $('pick').onchange = (e) => choose(+e.target.value);
  $('next').onclick = () => choose(active + 1);
  $('previous').onclick = () => choose(active - 1);
  $('toggle').onclick = () => play(!playing);
  $('reset').onclick = () => {
    elapsed = 0;
    play(true);
  };
  $('seek').oninput = (e) => {
    play(false);
    elapsed = +e.target.value;
    dirty = true;
  };
  const updatePrices = buildReference($, (el, id, text) => {
    const b = document.createElement('button');
    b.textContent = text;
    b.onclick = () => {
      show('watch');
      choose(items.findIndex((x) => x.id === id));
      $('toggle').focus({ preventScroll: true });
    };
    $(el).append(b);
    return b;
  });
  play(playing);
  choose(0);
  // The normal game frame calls this only while the guide is visible.
  // No second WebGL context, animation loop or flight input listener.
  function frame(now, paint) {
    if (page !== 'watch') return false;
    if (!dirty && $('demo').getBoundingClientRect().bottom < panels.getBoundingClientRect().top) return true;
    if (wasReduced !== reduced()) {
      wasReduced = reduced();
      play(!wasReduced);
      dirty = true;
    }
    if (!dirty && (!playing || now - stamp < 32)) return true;
    const dt = Math.min(80, now - stamp) * Number($('speed').value);
    stamp = now;
    if (playing && !dirty) elapsed = (elapsed + dt) % 4000;
    const view = sample(elapsed / 1000),
      art = riderArt(seasonTheme(view.season).rider, view.ship),
      image = riderImage(art.src);
    if (!image.naturalWidth) {
      ctx.fillStyle = '#091421';
      ctx.fillRect(0, 0, 960, 540);
      $('cue').textContent = image.failed ? 'Ship image unavailable' : 'Loading ship…';
      return true;
    }
    // A seek can skip the last charging frame that triggers a beam or an ice burst.
    const trigger =
      items[active].id === 'ship1' ? 1750 : ['burst', 'ship2'].includes(items[active].id) ? 1800 : null;
    if (dirty && trigger && elapsed >= trigger && elapsed < trigger + 350) {
      paint(ctx, sample((trigger - 40) / 1000), art, image, 0.04);
      paint(ctx, sample(trigger / 1000), art, image, 0.04);
      sample(elapsed / 1000);
      paint(ctx, view, art, image, Math.max(0.01, (elapsed - trigger) / 1000));
    } else paint(ctx, view, art, image, dt / 1000);
    const id = items[active].id;
    if (id.startsWith('gate-') || id.startsWith('pu-')) {
      ctx.save();
      ctx.translate(82, 455);
      if (id.startsWith('gate-')) drawGate(ctx, 122, id.slice(5));
      else drawPowerUp(ctx, 122, id.slice(3));
      ctx.restore();
    }
    $('cue').textContent = view.label;
    $('time').textContent = (elapsed / 1000).toFixed(1) + ' / 4s';
    $('seek').value = elapsed;
    dirty = false;
    return true;
  }
  return {
    frame,
    refresh() {
      dirty = true;
    },
    updatePrices,
  };
}
