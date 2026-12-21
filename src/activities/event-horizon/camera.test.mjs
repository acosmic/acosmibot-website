import test from 'node:test';
import assert from 'node:assert/strict';
import { flightCamera, rocketSize, obstacleSize } from './camera.mjs';

for (const [width, height] of [[390,844], [320,568], [768,1024], [1440,900], [1920,1080], [844,390]]) {
  test(`upper-orbit framing at ${width}×${height}`, () => {
    const {cx, cy, r} = flightCamera(width, height);
    assert.equal(cx, width / 2);
    assert.ok(cy >= height * (height > width ? .58 : .70) && cy < height, 'hole center lower but visible');
    assert.ok(cy - r >= (height > width ? 190 : height < 500 ? 100 : 140) - .001, 'upper orbit below HUD');
    if (height > width) {
      assert.ok(cx - r * 1.05 >= 6 - .001, 'left approach fits with margin');
      assert.ok(cx + r * 1.05 <= width - 6 + .001, 'right approach fits with margin');
    } else {
      assert.equal(r, Math.min(width * .48, height * .56), 'desktop camera unchanged');
    }
  });
}

test('mobile artwork scales with the world like the reference desktop view', () => {
  const reference = flightCamera(1440, 900).r;
  assert.equal(rocketSize(reference), 84);
  for (const [w,h] of [[320,568],[390,844],[430,932],[768,1024],[844,390]]) {
    const r = flightCamera(w,h).r;
    assert.ok(Math.abs(rocketSize(r)/r - rocketSize(reference)/reference) < 1e-12);
    for (const size of [.018,.032,.044,.046,.050]) {
      assert.ok(Math.abs(obstacleSize(r,size)/r - size) < 1e-12);
      assert.ok(Math.abs(rocketSize(r)/obstacleSize(r,size) - rocketSize(reference)/obstacleSize(reference,size)) < 1e-12);
    }
  }
});

test('large desktop sprite retains its established cap', () => {
  assert.equal(rocketSize(flightCamera(1920,1080).r),84);
});

test('lensImage is the inverse of the lens pass mapping', async () => {
  const { lensImage } = await import('./camera.mjs');
  const re = 120, cx = 400, cy = 300;
  for (const [x, y] of [[400, 100], [700, 320], [410, 305], [100, 600]]) {
    const img = lensImage(x, y, cx, cy, re);
    const d = Math.hypot(img.x - cx, img.y - cy);
    // the lens pass samples the source at d - re²/d along the same direction
    const back = d - re * re / d;
    assert.ok(Math.abs(back - Math.hypot(x - cx, y - cy)) < 1e-6);
    assert.ok(d >= re - 1e-9, 'the outer image is never inside the Einstein ring');
    assert.ok(img.tangential >= 1 && img.radial <= 1 && img.radial > .5);
  }
  const far = lensImage(5000, 300, cx, cy, re);
  assert.ok(Math.abs(far.x - 5000 - re * re / 4600) < .01 && far.tangential < 1.01, 'far sources move by about einstein²/distance');
});
