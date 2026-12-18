// The rider drawn as a mesh of its own artwork, so its cape can move in the wind
// (cape-fx.mjs). Vertices outside the cape region never move: the hood, hands, body and
// vehicle render exactly like the sprite they replace, and the cloth's root stays sewn on.
//
// The mesh uses Pixi's default textured-mesh path and is batched with the sprites
// (batchMode 'batch'): no shader of its own to link, and the texture is the rider texture
// the renderer already uploads. Each frame rewrites the positions of the cloth vertices
// only (a few hundred floats). The hull light (pixi-trail.mjs) draws through the same
// geometry, so its rim stays on the moving cloth.
//
// Positions are in sprite units (-.5 .. .5); the mesh is scaled to the rider's size.
// Every rider gets the same vertex count, so switching art rewrites the buffers in place.
import { Mesh, MeshGeometry, Texture } from 'pixi.js';
import { capeFrame, capeWeights, capeOffset } from './cape-fx.mjs';

// Grid lines across the cape's bounding box (dense) and outside it (coarse). At the largest
// rider (84 px) a dense cell is 2-3 px, so the cloth bends smoothly.
const DENSE_X = 16, DENSE_Y = 12, OUTER = 2;
// Vertices per row and per column (the same for every rider).
export const CAPE_GRID = Object.freeze({ columns: DENSE_X + 1 + 2 * OUTER, rows: DENSE_Y + 1 + 2 * OUTER });

function capeBox(f, cape) {
  const pad = cape.pad, w = Math.max(...cape.width) + pad;
  const xs = [...cape.root.map(p => p[0]), cape.tip[0]], ys = [...cape.root.map(p => p[1]), cape.tip[1]];
  // The band's corners at the root and just past the tip.
  const ends = [[f.mx, f.my], [f.mx + f.ux * f.length * 1.25, f.my + f.uy * f.length * 1.25]];
  for (const [x, y] of ends) for (const k of [-1, 1]) { xs.push(x + f.nx * w * k); ys.push(y + f.ny * w * k); }
  const lo = v => Math.max(-.5, Math.min(...v)), hi = v => Math.min(.5, Math.max(...v));
  return { x0: lo(xs), x1: hi(xs), y0: lo(ys), y1: hi(ys) };
}
// Grid lines: OUTER coarse cells from the sprite edge to the box, DENSE cells across it.
function lines(a, b, dense) {
  const out = [];
  for (let i = 0; i < OUTER; i++) out.push(-.5 + (a + .5) * i / OUTER);
  for (let i = 0; i <= dense; i++) out.push(a + (b - a) * i / dense);
  for (let i = 1; i <= OUTER; i++) out.push(b + (.5 - b) * i / OUTER);
  return out;
}

// Pure: rest positions, UVs, indices and the cloth vertices (index, rest x/y, weights).
export function buildCapeGrid(cape) {
  const f = capeFrame(cape), box = capeBox(f, cape);
  const xs = lines(box.x0, box.x1, DENSE_X), ys = lines(box.y0, box.y1, DENSE_Y);
  const nx = xs.length, ny = ys.length;
  const rest = new Float32Array(nx * ny * 2), uvs = new Float32Array(nx * ny * 2), cloth = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, x = xs[i], y = ys[j];
    rest[k * 2] = x; rest[k * 2 + 1] = y; uvs[k * 2] = x + .5; uvs[k * 2 + 1] = y + .5;
    const p = capeWeights(f, x, y);
    if (p.w > 1e-4) cloth.push({ k, x, y, s: p.s, v: p.v, w: p.w });
  }
  const indices = new Uint32Array((nx - 1) * (ny - 1) * 6);
  let n = 0;
  for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
    indices.set([a, b, d, a, d, c], n); n += 6;
  }
  return { frame: f, rest, uvs, indices, cloth, columns: nx, rows: ny };
}

export function createCapeMesh(cape) {
  let grid = buildCapeGrid(cape);
  const geometry = new MeshGeometry({ positions: grid.rest.slice(), uvs: grid.uvs.slice(), indices: grid.indices.slice() });
  geometry.batchMode = 'batch';
  const mesh = new Mesh({ geometry, texture: Texture.EMPTY });
  const positions = geometry.getBuffer('aPosition'), uvBuffer = geometry.getBuffer('aUV');
  let moved = false, current = cape;
  const offset = {};
  function rest() { positions.data.set(grid.rest); positions.update(); moved = false; }
  return {
    mesh, geometry,
    get cape() { return current; },
    // New rider art: same vertex count, new rest grid and cloth weights.
    setCape(next) {
      if (next === current) return;
      current = next; grid = buildCapeGrid(next);
      uvBuffer.data.set(grid.uvs); uvBuffer.update(); rest();
    },
    setTexture(texture) { if (mesh.texture !== texture) mesh.texture = texture; },
    // motion: createCapeMotion().state; null leaves the cloth at rest.
    update(motion) {
      if (!motion) { if (moved) rest(); return; }
      const data = positions.data, f = grid.frame;
      for (const p of grid.cloth) {
        capeOffset(f, p.x, p.y, p, motion, offset);
        data[p.k * 2] = p.x + offset.x; data[p.k * 2 + 1] = p.y + offset.y;
      }
      positions.update(); moved = true;
    },
    destroy() { mesh.destroy(); geometry.destroy(true); },
  };
}
