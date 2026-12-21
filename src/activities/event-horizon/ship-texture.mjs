// The ship is drawn about 80 CSS px wide from a square master of 1,000 px or more. A GPU
// asked to shrink that far with plain bilinear filtering reads four texels and skips the
// rest: edges break into steps and crawl as the ship turns. So the renderer draws from a
// copy resampled to the size the ship has on screen (a little larger, so turning it and
// the camera's push-in stay sharp), and makes a new copy when that size changes (a
// resize, another display, a dynamic-resolution step).
//
// Pure helpers: pixi-renderer.mjs owns the textures; `createCanvas(width, height)` returns
// a canvas (the DOM's in the game, a fake in tests).

// Texels per screen pixel in the copy, and the granularity of its size (so a small
// change of size or resolution does not force a new copy).
export const SHIP_OVERSAMPLE = 1.5, SHIP_STEP = 32;

// The copy's width in px for a ship `size` CSS px wide at `resolution` device px per CSS
// px, from a master `natural` px wide. Never larger than the master.
export function shipPixels(size, resolution, natural) {
  const want = Math.ceil(Math.max(1, size * resolution * SHIP_OVERSAMPLE) / SHIP_STEP) * SHIP_STEP;
  return Math.max(1, Math.min(Math.round(natural), want));
}

// A `px`-wide copy of `image` (width x height), or null when the master is already that
// small. Halves the picture until one more halving would go below the target, then draws
// the last step: every source pixel contributes, which a single large reduction does not
// guarantee on every browser.
export function resampleShip(image, width, height, px, createCanvas) {
  if (!(px < width)) return null;
  const aspect = height / width;
  let source = image, w = width;
  const draw = next => {
    const canvas = createCanvas(next, Math.max(1, Math.round(next * aspect))), ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    source = canvas; w = next;
  };
  while (w / 2 >= px) draw(Math.ceil(w / 2));
  if (w !== px) draw(px);
  return source;
}
