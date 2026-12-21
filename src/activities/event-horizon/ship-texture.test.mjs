// The ship's on-screen copy (ship-texture.mjs): how large it is, and that it is made by
// halving so every source pixel contributes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { shipPixels, resampleShip, SHIP_OVERSAMPLE, SHIP_STEP } from './ship-texture.mjs';

test('the copy is a little larger than the ship on screen, in coarse steps, never larger than the master', () => {
  assert.equal(shipPixels(80, 2, 1254), 256, '80 px at 2x: 160 px on screen, 240 needed, the next step up');
  assert.equal(shipPixels(80, 1, 1254), 128);
  assert.equal(shipPixels(80, 3, 1024), 384);
  assert.equal(shipPixels(400, 3, 1024), 1024, 'never larger than the master');
  assert.equal(shipPixels(0, 2, 1254), SHIP_STEP); assert.equal(shipPixels(80, 2, 20), 20);
  for (const [size, resolution] of [[60, 1], [80, 1.44], [80, 2], [96, 2.55], [120, 3]]) {
    const px = shipPixels(size, resolution, 1254), shown = size * resolution;
    assert.equal(px % SHIP_STEP, 0);
    assert.ok(px >= shown * SHIP_OVERSAMPLE && px < shown * SHIP_OVERSAMPLE + SHIP_STEP, `${size}@${resolution}: ${px}`);
    assert.ok(px / shown <= 2.1, 'so the GPU never shrinks it by more than about two (bilinear stays clean)');
  }
  // A dynamic-resolution step of a few percent keeps the same copy.
  assert.equal(shipPixels(80, 2, 1254), shipPixels(80, 2.1, 1254));
});

test('the copy is made by halving, then one last step to the exact size', () => {
  const made = [];
  const createCanvas = (width, height) => {
    const canvas = { width, height, draws: [], getContext: () => ({ set imageSmoothingQuality(v) { canvas.quality = v; }, drawImage: (source, x, y, w, h) => canvas.draws.push([source.width, w, h]) }) };
    made.push(canvas); return canvas;
  };
  const master = { width: 1254, height: 1254 };
  const copy = resampleShip(master, 1254, 1254, 256, createCanvas);
  assert.deepEqual(made.map(c => c.width), [627, 314, 256]);
  assert.deepEqual(made.map(c => c.draws), [[[1254, 627, 627]], [[627, 314, 314]], [[314, 256, 256]]], 'each step reads the one before');
  assert.ok(made.every(c => c.quality === 'high')); assert.equal(copy, made.at(-1));
  for (let i = 0; i < made.length; i++) assert.ok((i ? made[i - 1].width : 1254) / made[i].width <= 2.01, 'no step shrinks by more than two');
  // An exact power of two needs no last step; a master that is small enough is used as it is.
  made.length = 0; resampleShip({ width: 1024, height: 1024 }, 1024, 1024, 256, createCanvas);
  assert.deepEqual(made.map(c => c.width), [512, 256]);
  assert.equal(resampleShip(master, 1254, 1254, 1254, createCanvas), null); assert.equal(resampleShip(master, 1254, 1254, 2000, createCanvas), null);
  // Not square: the shape is kept.
  made.length = 0; resampleShip({ width: 800, height: 400 }, 800, 400, 256, createCanvas);
  assert.deepEqual(made.map(c => [c.width, c.height]), [[400, 200], [256, 128]]);
});

test('the renderer draws the ship from the resampled copy', async () => {
  const source = await readFile(new URL('./pixi-renderer.mjs', import.meta.url), 'utf8');
  assert.match(source, /rocketTexture=shipTexture\(rocket,size\)/);
  assert.match(source, /shipPixels\(size,pipe\.resolution,image\.naturalWidth\)/);
});
