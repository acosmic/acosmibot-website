// Rider artwork and the anchors measured on it.
//
// Every rider is one square image with a transparent background (rocket-grip.png is the
// 1254 x 1254 master; a shipped asset may use any square resolution). Anchors are in
// sprite units: x and y from -.5 to .5, origin at the image centre, y down, so they hold
// at any resolution and stay attached through the ship's rotation and scaling.
//   nose    the heat bow's apex (the vehicle's front tip)
//   nozzle  where flame, trail and engine glow leave
//   sparks  the nozzle at the resting flight angle (boost sparks are emitted in world space)
//   cape    the cloth that flutters (cape-fx.mjs): it hangs from the `root` segment (two
//           points on the shoulders, where the cloth meets the body) and streams to `tip`.
//           `width` is the cloth's half-height across the stream at the root and at the
//           tip; `pad` is the empty margin around it the cloth may flap into; `falloff`
//           is the share of its length over which motion fades in from the root, so the
//           attachment never tears. Nothing rigid (hood, hands, vehicle) may lie inside
//           the band past the first `falloff` of the length.
// Measure a new image with the dev page dev/event-horizon-rider.html: it overlays these
// anchors and the cape band on any image, lets you click them into place, previews the
// flutter at game size, and prints the entry to paste here.
const px = v => v / 1254 - .5;

const ROCKET = Object.freeze({
  src: 'rocket-grip.png', nose: [px(1202), px(302)], nozzle: [-.185, .32], sparks: [-.3, .14],
  cape: Object.freeze({ root: [[-.145, -.188], [-.155, .005]], tip: [-.476, -.123], width: [.12, .06], pad: .05, falloff: .3 }),
});
const BROOM = Object.freeze({
  src: 'broom-grip.webp', nose: [px(1208), px(245)], nozzle: [px(160), px(1085)], sparks: [-.48, .05],
  cape: Object.freeze({ root: [[-.13, -.2], [-.12, -.005]], tip: [-.441, -.133], width: [.115, .06], pad: .05, falloff: .3 }),
});

// The season's ride for ship 0 (seasonal.mjs `rider`).
export const RIDERS = Object.freeze({ rocket: ROCKET, broom: BROOM });

// One model per ship (course.ship 0..3, names in course-copy.mjs SHIP_COPY). New ship art
// follows rocket-grip.png's framing: square, transparent, the vehicle pointing up-right at
// the same angle, nose tip near 96% x / 24% y, nozzle near 31.5% x / 82% y, the mascot in
// the same place and size, the cape streaming to the upper left over empty background,
// no flame painted in. An entry without its own numbers borrows the Wayfarer's.
// A ship whose file is missing or fails to load flies the ship-0 art with its anchors.
const shipEntry = (src, overrides = {}) => Object.freeze({ ...ROCKET, ...overrides, src });
const pct = v => v / 100 - .5;
const at = (x, y) => [pct(x), pct(y)];
const cape = (rootTop, rootBottom, tip, width, pad) => Object.freeze({ root: [at(...rootTop), at(...rootBottom)], tip: at(...tip), width, pad, falloff: .3 });
// Measured on the painted models, in percent of the image (x right, y down).
// Kestrel: a slim amber dart with one engine bell. Glacier: a wide iced wedge with two
// thrusters (the anchor is midway on its rear face) and a wing close under the cape, hence
// the small pad.
// Wraith: an angular stealth hull with no bell; the exhaust leaves its violet tail vent.
const KESTREL = shipEntry('ship-1-grip.webp', { nose: at(97.4, 22), nozzle: at(31, 81.5), sparks: [-.3, .133],
  cape: cape([36, 33], [36.5, 50], [2.7, 42.9], [.11, .05], .04) });
const GLACIER = shipEntry('ship-2-grip.webp', { nose: at(95.9, 26), nozzle: at(34.5, 79.3), sparks: [-.26, .139],
  cape: cape([36, 31.5], [37, 49], [4, 37.1], [.1, .05], .02) });
const WRAITH = shipEntry('ship-3-grip.webp', { nose: at(96.7, 23.5), nozzle: at(27, 80), sparks: [-.32, .096],
  cape: cape([35.5, 32], [35.5, 49.5], [3, 38.1], [.11, .06], .04) });
export const SHIP_RIDERS = Object.freeze({
  rocket: Object.freeze([ROCKET, KESTREL, GLACIER, WRAITH]),
  // The Halloween broom is every ship's ride; a seasonal ship model would go here.
  broom: Object.freeze([BROOM]),
});

const shipIndex = id => Number.isInteger(id) && id >= 0 ? id : 0;
// The art for a season's rider and a ship; a rider without its own entry for the ship
// uses its ship-0 art. `riderArt('rocket', id).src` names each ship's model.
export function riderArt(riderId = 'rocket', shipId = 0) {
  const ships = SHIP_RIDERS[riderId] ?? SHIP_RIDERS.rocket;
  return ships[shipIndex(shipId)] ?? ships[0];
}
// What to draw, best first: the ship's own art, the rider's ship-0 art, then the Classic
// rocket. `status(src)` answers 'ready', 'loading' or 'failed' (and may start a load).
export function riderCandidates(riderId = 'rocket', shipId = 0) {
  return [...new Set([riderArt(riderId, shipId), riderArt(riderId, 0), ROCKET])];
}
export function pickRider(riderId, shipId, status) {
  // Ask for every candidate so the fallbacks are loading too; the first ready one wins.
  const states = riderCandidates(riderId, shipId).map(art => [art, status(art.src)]);
  return states.find(([, state]) => state === 'ready')?.[0] ?? null;
}

export const [ROCKET_NOSE_X, ROCKET_NOSE_Y] = ROCKET.nose;
export const HEAT_ANGLE = -Math.PI * .23;
export function heatAnchor(size, nose = ROCKET.nose) {
  const tip = size * .035;
  return { x: size * nose[0] - Math.cos(HEAT_ANGLE) * tip,
    y: size * nose[1] - Math.sin(HEAT_ANGLE) * tip };
}
