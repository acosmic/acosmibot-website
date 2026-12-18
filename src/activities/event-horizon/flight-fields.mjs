// What moves between sim ticks in a v13 flight. Extends the pipeline's
// interpolation table (interp.mjs SIM_FIELDS) with the field clock and the new
// entity lists, so the frame loop and the spectator playback blend the same
// fields. Presentation only: nothing here writes simulation state.
import { SIM_FIELDS, ANGLE, blendField } from './interp.mjs';

const orbiting = extra => ({ key: 'id', fields: [{ name: 'radius', snap: .2 }, { name: 'angle', kind: ANGLE, snap: .6 }, ...extra] });

// Every v13 list is keyed by its stable numeric id.
export const V13_LISTS = Object.freeze({
  gates: orbiting([]),
  powerups: orbiting([]),
  mines: orbiting([]),
  wells: orbiting([]),
  portals: orbiting([]),
  // Comets wait on their lane while warning, then run; `hot` drains behind them.
  comets: orbiting([{ name: 'warning', snap: 1 }, { name: 'hot', snap: 1 }]),
});

export const FLIGHT_FIELDS = Object.freeze({
  // `clock` is field time: phase and Darkn1de staging read it, so it must glide too.
  root: [...SIM_FIELDS.root, { name: 'clock', snap: 1 }],
  lists: { ...SIM_FIELDS.lists, ...V13_LISTS },
});

// Single objects the list table cannot express: the flare's sweeping arc.
// capture() before each step; view() returns a stand-in for one frame.
const SINGLES = { flare: [{ name: 'angle', kind: ANGLE, snap: .6 }] };
export function createSingleBlender(table = SINGLES) {
  const previous = new Map();
  return {
    capture(state) {
      previous.clear();
      for (const [name, fields] of Object.entries(table)) {
        const entity = state?.[name];
        if (entity && typeof entity === 'object') previous.set(name, { id: entity.id, values: fields.map(f => Number(entity[f.name])) });
      }
    },
    // Adds blended own properties to `view` (an interp view or the state itself is fine
    // only when it is a throwaway object; never pass the live sim state).
    apply(view, state, alpha) {
      if (!(alpha < 1) || view === state) return view;
      for (const [name, fields] of Object.entries(table)) {
        const entity = state?.[name], before = previous.get(name);
        if (!entity || !before || before.id !== entity.id) continue;
        const copy = Object.create(entity);
        fields.forEach((field, i) => { copy[field.name] = blendField(field, before.values[i], entity[field.name], Math.max(0, alpha)); });
        view[name] = copy;
      }
      return view;
    },
    reset() { previous.clear(); },
  };
}

// Spectator playback: list name -> numeric fields to mix (by id).
export const PLAYBACK_LISTS = Object.freeze(Object.fromEntries(
  Object.entries(V13_LISTS).map(([name, spec]) => [name, spec.fields.map(f => f.name)])));
