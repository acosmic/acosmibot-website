// Lobby art slots: the season banner buttons and the ship card images. Pure models
// and the load / fallback logic with stand-in image objects (no DOM needed).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SEASONS } from './seasonal.mjs';
import { SEASON_ART, SEASON_ART_DIR, seasonButtonModel, seasonButtonModels, attachSeasonArt } from './season-buttons.mjs';
import { SHIP_ART, ART_DIR, SHIP_COLORS, shipArtSrc, loadShipArt } from './ship-picker.mjs';
import { SHIPS } from './sim.mjs';

const PUBLIC = fileURLToPath(new URL('../../../public', import.meta.url));
const publicFile = url => `${PUBLIC}${url}`;

// Width and height of a WebP (VP8, VP8L or VP8X) and whether it carries alpha.
function webpInfo(buf) {
  assert.equal(buf.toString('ascii', 0, 4), 'RIFF'); assert.equal(buf.toString('ascii', 8, 12), 'WEBP');
  const chunk = buf.toString('ascii', 12, 16);
  if (chunk === 'VP8X') return { width: 1 + buf.readUIntLE(24, 3), height: 1 + buf.readUIntLE(27, 3), alpha: !!(buf[20] & 0x10) };
  if (chunk === 'VP8L') { const b = buf.readUInt32LE(21); return { width: (b & 0x3fff) + 1, height: ((b >> 14) & 0x3fff) + 1, alpha: !!((b >> 28) & 1) }; }
  if (chunk === 'VP8 ') return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff, alpha: false };
  throw new Error(`unknown WebP chunk ${chunk}`);
}

test('every season has a banner slot, and the shipped banners follow the art spec', () => {
  for (const season of SEASONS) {
    const art = SEASON_ART[season.id];
    assert.ok(art, season.id);
    assert.equal(art.src, `season-${season.id}.webp`);
    assert.match(art.focus, /^\d+% \d+%$/);
    const path = publicFile(SEASON_ART_DIR + art.src);
    if (!fs.existsSync(path)) continue; // a missing banner falls back (tested below)
    const buf = fs.readFileSync(path), info = webpInfo(buf);
    assert.deepEqual([info.width, info.height], [1536, 512], season.id);
    assert.equal(info.alpha, false, `${season.id} is opaque`);
    assert.ok(buf.length <= 60 * 1024, `${season.id} is ${buf.length} bytes`);
  }
});

test('season button models: hidden seasons are left out, coming-soon ones are disabled', () => {
  assert.deepEqual(seasonButtonModels(null).map(m => m.id), ['classic']);
  const models = seasonButtonModels({ halloween: 'playable', thanksgiving: 'coming_soon', christmas: 'hidden' });
  assert.deepEqual(models.map(m => [m.id, m.enabled, m.comingSoon]), [['classic', true, false], ['halloween', true, false], ['thanksgiving', false, true]]);
  const classic = seasonButtonModel(SEASONS[0], null);
  assert.equal(classic.name, 'Classic'); assert.equal(classic.src, `${SEASON_ART_DIR}season-classic.webp`);
  assert.match(classic.from, /^#[0-9a-f]{6}$/i); assert.match(classic.to, /^#[0-9a-f]{6}$/i);
});

const fakeImage = () => ({ src: '', complete: false, naturalWidth: 0, onload: null, onerror: null });
const fakeHolder = () => ({ dataset: {} });

test('a season banner that fails falls back to the icon button, and is not requested again', () => {
  const src = '/activities/event-horizon/assets/season-test-missing.webp';
  const img = fakeImage(), button = fakeHolder();
  attachSeasonArt(img, button, src);
  assert.equal(button.dataset.art, 'loading'); assert.equal(img.src, src);
  img.onerror();
  assert.equal(button.dataset.art, 'fallback');
  const again = fakeImage(), second = fakeHolder();
  attachSeasonArt(again, second, src);
  assert.equal(second.dataset.art, 'fallback'); assert.equal(again.src, '', 'no second request');
  const ok = fakeImage(), third = fakeHolder();
  attachSeasonArt(ok, third, '/activities/event-horizon/assets/season-test-ok.webp');
  ok.naturalWidth = 1536; ok.onload();
  assert.equal(third.dataset.art, 'ready');
  const none = fakeHolder(); attachSeasonArt(fakeImage(), none, null);
  assert.equal(none.dataset.art, 'fallback');
});

test('ship card art: one file per ship, ship 0 is the shipped rider', () => {
  assert.equal(SHIP_ART.length, SHIPS.length); assert.equal(SHIP_COLORS.length, SHIPS.length);
  assert.equal(SHIP_ART[0], 'rocket-grip.png');
  assert.ok(fs.existsSync(publicFile(ART_DIR + SHIP_ART[0])));
  SHIPS.forEach((_, id) => { if (id) assert.equal(shipArtSrc(id), `ship-${id}-grip.webp`); });
  assert.equal(shipArtSrc(99), SHIP_ART[0]);
});

test('missing ship art falls back to the baseline rider (tinted), once per file', () => {
  const img = fakeImage(), holder = fakeHolder();
  loadShipArt(img, holder, 1);
  assert.equal(holder.dataset.art, 'loading'); assert.equal(img.src, ART_DIR + 'ship-1-grip.webp');
  img.onerror();
  assert.equal(img.src, ART_DIR + 'rocket-grip.png');
  img.naturalWidth = 1254; img.onload();
  assert.equal(holder.dataset.art, 'fallback');
  // The next render goes straight to the fallback with no request for the missing file.
  const again = fakeImage(), second = fakeHolder();
  loadShipArt(again, second, 1);
  assert.equal(again.src, ART_DIR + 'rocket-grip.png');
  again.onload(); assert.equal(second.dataset.art, 'fallback');
  // The baseline ship shows its own art as ready.
  const base = fakeImage(), first = fakeHolder();
  loadShipArt(base, first, 0); base.onload();
  assert.equal(first.dataset.art, 'ready');
  // Even the baseline failing leaves an empty, sized frame (no broken-image icon).
  const broken = fakeImage(), frame = fakeHolder();
  loadShipArt(broken, frame, 2); broken.onerror(); broken.onerror();
  assert.equal(frame.dataset.art, 'none');
});
