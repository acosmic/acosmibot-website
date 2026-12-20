// The recorded music: the tracks, where each part loops, and which part each screen plays.
// Pure helpers, so they are unit tested; music-player.mjs owns the Web Audio nodes.
//
// Every track is a pair of files:
//   menu    the quiet opening of the song, before the drop. It repeats as a whole on the
//           lobby, the course card, the ready screen and the results.
//   launch  starts on the first countdown tick: a 3 s build (3, 2, 1), the drop exactly at
//           `drop` seconds (GO), then the flight groove, which repeats loopStart..loopEnd.
// Loop times are the decoded lengths at 48 kHz; the join is blended into the audio, so
// both parts repeat with the browser's own sample-exact loop and no crossfade.
const DIR = '/activities/event-horizon/assets/';
const track = (id, title, bpm, menuEnd, flightEnd) => Object.freeze({
  id, title, bpm,
  menu: Object.freeze({ url: `${DIR}music-${id}-menu.mp3`, loopStart: 0, loopEnd: menuEnd }),
  launch: Object.freeze({ url: `${DIR}music-${id}-launch.mp3`, loopStart: 3, loopEnd: flightEnd, drop: 3 }),
});
export const TRACKS = Object.freeze([
  track('event-horizon', 'Event Horizon', 174, 11.034479166666667, 135.41379166666667),
  track('glass-tide', 'Glass Tide', 174, 22.068958333333335, 135.41379166666667),
  track('umbra', 'Umbra', 170, 22.588229166666668, 138.52941666666666),
  track('redline', 'Redline', 176, 21.8181875, 112.09091666666667),
]);
export const SHUFFLE = 'shuffle';
export const TRACK_CHOICES = Object.freeze([SHUFFLE, ...TRACKS.map(t => t.id)]);
export const trackById = id => TRACKS.find(t => t.id === id) ?? null;

// Level of the music inside the music bus (the Music setting and MUSIC_GAIN scale the bus).
// The menu files are mastered about 10 LU quieter than the flight groove, so both parts
// use this one level.
export const TRACK_GAIN = .7;
// A paused flight keeps its music, quiet and muffled like music from the next room.
export const DUCK = Object.freeze({ gain: .28, cutoff: 1100, open: 18000, glide: .35 });
// Seconds: the menu gives way to the build, the flight music leaves for the menu, a new
// menu comes in, and how long the results wait for the next shuffled track to load.
export const FADES = Object.freeze({ toBuild: .25, toMenu: .9, menuIn: .8, hold: 1.5 });

// Which part a screen plays: 'menu', 'countdown' (the 3 s build), 'flight' or 'paused'.
// `counting` is the 3-2-1 running; `flown` is whether the paused flight ever left the
// ready screen. A spectator hears what the pilot hears.
export function musicScene({ mode, counting = false, flown = false, watching = false, watchedStatus = '' } = {}) {
  if (watching) return watchedStatus === 'playing' ? 'flight' : watchedStatus === 'paused' ? 'paused' : 'menu';
  if (mode === 'playing') return 'flight';
  if (mode === 'paused') return flown ? 'paused' : 'menu';
  if (mode === 'ready' && counting) return 'countdown';
  return 'menu';
}

// The track for a setting. Shuffle never repeats the track that just played.
export function pickTrack(choice, previousId = null, random = Math.random) {
  const fixed = trackById(choice);
  if (fixed) return fixed;
  const pool = TRACKS.filter(t => t.id !== previousId);
  return pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))];
}

// Where in the launch file a voice starts when it joins `elapsed` seconds after the first
// countdown tick (late loading, a spectator, sound switched back on): inside the build
// while it lasts, otherwise at the matching point of the repeating flight groove.
export function launchOffset(elapsed, { loopStart, loopEnd }) {
  if (!(elapsed > 0)) return 0;
  if (elapsed < loopEnd) return elapsed;
  const length = loopEnd - loopStart;
  return length > 0 ? loopStart + (elapsed - loopStart) % length : loopStart;
}
