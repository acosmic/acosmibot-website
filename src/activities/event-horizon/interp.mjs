// Render interpolation between fixed simulation ticks. Presentation only.
//
// The simulation always advances in fixed 1/60 s ticks. A 120 Hz display that
// draws the raw state shows 60 Hz motion (every tick drawn twice) and a 144 Hz
// display shows uneven motion. Instead, the frame loop calls capture(state)
// right before every step(); after the frame's ticks it asks for
// view(state, alpha), where alpha = accumulator / DT. The view is drawn at a
// blend between the previous tick (alpha 0) and the current tick (alpha 1), so
// the picture is at most one tick behind the simulation and moves smoothly at
// any refresh rate.
//
// The simulation state is never written. A view is a thin object whose
// prototype is the live state: only the blended fields are own properties,
// everything else (ids, types, flags, events, lists not in the table) reads
// straight through to the current tick. Views are read-only and valid for one
// frame; do not keep references to them.

// Field kinds. 'lerp' blends linearly; 'angle' blends along the shortest arc.
export const LERP = 'lerp';
export const ANGLE = 'angle';

// What moves. `snap` is the largest change per tick that is still motion; a
// bigger jump (a respawned entity, an energy refill, a teleport) is drawn at
// its new value immediately instead of sliding across the screen.
//
// Lists: `key` names the field that identifies an entity across ticks. When an
// entity has no such field (today's convoy rocks, shards and crossers), the
// object itself is the key, which works because the simulation updates
// entities in place. To interpolate a new list (gates, power-ups, mines,
// wells, portals, comets ...) add an entry here, or pass your own table to
// createInterpolator. `singles` does the same for a state key holding one entity or
// null (the flare and the jets).
export const SIM_FIELDS = Object.freeze({
  root: [
    { name: 'time', snap: 1 },
    // Field time: phases and telegraphs run on it (it slows during the slow power-up).
    { name: 'clock', snap: 1 },
    // The pilot moves at most ~.006 lanes per tick; a portal moves it .24 lanes at once.
    // Anything above .05 is a teleport and must snap, never glide across the screen.
    { name: 'radius', snap: .05 },
    { name: 'velocity', snap: 1 },
    { name: 'heat', snap: 25 },
    { name: 'phase', snap: .5 },
    { name: 'energy', snap: 10 },
  ],
  lists: {
    objects: { key: 'id', fields: [
      { name: 'radius', snap: .2 }, { name: 'angle', kind: ANGLE, snap: .6 },
      { name: 'spin', kind: ANGLE, snap: 1 }, { name: 'age', snap: 1 }, { name: 'phaseFade', snap: 1 },
    ] },
    crossers: { key: 'id', fields: [
      { name: 'x', snap: .4 }, { name: 'y', snap: .4 }, { name: 'spin', kind: ANGLE, snap: 1 },
      { name: 'age', snap: 1 }, { name: 'warning', snap: 1 },
    ] },
    attacks: { key: 'id', fields: [
      { name: 'radius', snap: .2 }, { name: 'angle', kind: ANGLE, snap: .6 },
      { name: 'x', snap: .4 }, { name: 'y', snap: .4 }, { name: 'age', snap: 1 }, { name: 'warning', snap: 1 },
    ] },
    // v13 entities. Everything rides the orbit by angle; mines also home in radius.
    gates: { key: 'id', fields: [{ name: 'radius', snap: .2 }, { name: 'angle', kind: ANGLE, snap: .6 }] },
    powerups: { key: 'id', fields: [{ name: 'radius', snap: .2 }, { name: 'angle', kind: ANGLE, snap: .6 }] },
    mines: { key: 'id', fields: [{ name: 'radius', snap: .2 }, { name: 'angle', kind: ANGLE, snap: .6 }] },
    wells: { key: 'id', fields: [{ name: 'radius', snap: .2 }, { name: 'angle', kind: ANGLE, snap: .6 }] },
    portals: { key: 'id', fields: [{ name: 'radius', snap: .2 }, { name: 'angle', kind: ANGLE, snap: .6 }] },
    // A comet holds its angle through the warning, then runs; `hot` counts down behind it.
    comets: { key: 'id', fields: [
      { name: 'angle', kind: ANGLE, snap: .6 }, { name: 'warning', snap: 1 }, { name: 'hot', snap: 1 },
    ] },
  },
  // Single entities (an object or null), matched by id so a new flare never blends from
  // the previous phase's one. The cone turns ~.024 rad per tick.
  singles: {
    flare: { key: 'id', fields: [{ name: 'angle', kind: ANGLE, snap: .6 }] },
    jets: { key: 'id', fields: [{ name: 'eta', snap: 1 }] },
  },
});

const TAU = Math.PI * 2;

// Shortest signed difference between two angles, in (-PI, PI].
export function angleDelta(from, to) {
  let d = (to - from) % TAU;
  if (d > Math.PI) d -= TAU;
  else if (d <= -Math.PI) d += TAU;
  return d;
}

// Blend one field. Returns `to` when either end is not a finite number or the
// change is larger than the field's snap threshold.
export function blendField(field, from, to, alpha) {
  if (!Number.isFinite(from) || !Number.isFinite(to)) return to;
  const delta = field.kind === ANGLE ? angleDelta(from, to) : to - from;
  if (field.snap !== undefined && Math.abs(delta) > field.snap) return to;
  return to - delta * (1 - alpha);
}

// Alpha for the current frame: how far the accumulator is into the next tick.
export function tickAlpha(accumulator, dt) {
  if (!(dt > 0) || !Number.isFinite(accumulator)) return 1;
  return Math.min(1, Math.max(0, accumulator / dt));
}

function entityKey(entity, keyField) {
  const id = keyField ? entity[keyField] : undefined;
  return typeof id === 'number' || typeof id === 'string' ? id : entity;
}

export function createInterpolator(table = SIM_FIELDS) {
  const root = table.root ?? [];
  const lists = Object.entries(table.lists ?? {}).map(([name, spec]) => ({
    name, key: spec.key, fields: spec.fields,
    // key -> { gen, dup, values: Float64Array } for the previous tick.
    previous: new Map(),
  }));
  const singles = Object.entries(table.singles ?? {}).map(([name, spec]) => ({
    name, key: spec.key, fields: spec.fields, id: undefined, values: new Float64Array(spec.fields.length),
  }));
  const rootValues = new Float64Array(root.length);
  let source = null; // the state object the captured values belong to
  let generation = 0;

  // Record the fields of `state` as "the previous tick". Call right before
  // every step(state). Entities that left the state are forgotten here, so a
  // later entity can never blend from a stale record.
  function capture(state) {
    if (!state) return;
    generation++;
    source = state;
    for (let i = 0; i < root.length; i++) rootValues[i] = Number(state[root[i].name]);
    for (const list of lists) {
      const entities = state[list.name];
      if (!Array.isArray(entities)) { list.previous.clear(); continue; }
      const count = list.fields.length;
      for (const entity of entities) {
        if (!entity || typeof entity !== 'object') continue;
        const key = entityKey(entity, list.key);
        let record = list.previous.get(key);
        if (!record) {
          record = { gen: 0, dup: false, values: new Float64Array(count) };
          list.previous.set(key, record);
        }
        // Two live entities sharing one id cannot be told apart: draw both unblended.
        record.dup = record.gen === generation;
        record.gen = generation;
        for (let i = 0; i < count; i++) record.values[i] = Number(entity[list.fields[i].name]);
      }
      for (const [key, record] of list.previous) if (record.gen !== generation) list.previous.delete(key);
    }
    for (const single of singles) {
      const entity = state[single.name];
      single.id = entity && typeof entity === 'object' ? entityKey(entity, single.key) : undefined;
      if (single.id !== undefined) for (let i = 0; i < single.fields.length; i++) single.values[i] = Number(entity[single.fields[i].name]);
    }
  }

  // A read-only stand-in for `state` blended `alpha` of the way from the
  // previous tick to the current one. Returns `state` itself when there is
  // nothing to blend (no capture yet, another state object, or alpha >= 1).
  function view(state, alpha) {
    if (!state || state !== source || !(alpha < 1)) return state;
    const a = Math.max(0, alpha);
    const out = Object.create(state);
    for (let i = 0; i < root.length; i++) {
      const field = root[i], current = state[field.name];
      if (typeof current !== 'number') continue;
      const value = blendField(field, rootValues[i], current, a);
      if (value !== current) out[field.name] = value;
    }
    for (const list of lists) {
      const entities = state[list.name];
      if (!Array.isArray(entities) || !list.previous.size) continue;
      const blended = new Array(entities.length);
      for (let n = 0; n < entities.length; n++) {
        const entity = entities[n];
        const record = entity && typeof entity === 'object' ? list.previous.get(entityKey(entity, list.key)) : null;
        // Spawned since the last capture, or ambiguous: draw where it is now.
        if (!record || record.dup) { blended[n] = entity; continue; }
        let copy = null;
        for (let i = 0; i < list.fields.length; i++) {
          const field = list.fields[i], current = entity[field.name];
          if (typeof current !== 'number') continue;
          const value = blendField(field, record.values[i], current, a);
          if (value === current) continue;
          copy ??= Object.create(entity);
          copy[field.name] = value;
        }
        blended[n] = copy ?? entity;
      }
      out[list.name] = blended;
    }
    for (const single of singles) {
      const entity = state[single.name];
      if (!entity || typeof entity !== 'object' || single.id === undefined || entityKey(entity, single.key) !== single.id) continue;
      let copy = null;
      for (let i = 0; i < single.fields.length; i++) {
        const field = single.fields[i], current = entity[field.name];
        if (typeof current !== 'number') continue;
        const value = blendField(field, single.values[i], current, a);
        if (value === current) continue;
        copy ??= Object.create(entity);
        copy[field.name] = value;
      }
      if (copy) out[single.name] = copy;
    }
    return out;
  }

  // Forget everything: a new run, the crash replay starting or ending, a
  // spectator joining. The next view() draws the raw state until capture().
  function reset() {
    source = null;
    for (const list of lists) list.previous.clear();
    for (const single of singles) single.id = undefined;
  }

  return { capture, view, reset, get captured() { return source; } };
}
