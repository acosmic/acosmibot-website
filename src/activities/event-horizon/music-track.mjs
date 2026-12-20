// The recorded music track: where it lives, where it loops, and how each screen plays it.
// Pure helpers, so they are unit tested; audio.mjs owns the Web Audio nodes.

// loopStart/loopEnd are seconds inside the file, both on a bar line, so the repeat lands on
// the beat (loopEnd 0 means the end of the file). The track plays from 0 once, then repeats
// loopStart..loopEnd. `fade` is the crossfade at the repeat; 0 is a straight cut.
// music-flight.mp3 is cut to loop as a whole: exactly 180 s, 522 beats at 174 BPM, with the
// join already blended into its first milliseconds, so it repeats with a straight cut.
export const TRACK = Object.freeze({ url: '/activities/event-horizon/assets/music-flight.mp3', loopStart: 0, loopEnd: 180, fade: 0 });

// Level of the track inside the music bus (the Music setting and MUSIC_GAIN scale the bus).
export const TRACK_GAIN = .7;

// A flight plays the track in full. Every menu (lobby, pause, results) keeps it running
// but quiet and muffled, like music from the next room, so a pause never cuts the song.
export const TRACK_MIX = Object.freeze({
  flight: Object.freeze({ gain: 1, cutoff: 18000, glide: .3 }),
  menu: Object.freeze({ gain: .28, cutoff: 1100, glide: .45 }),
});

const FLIGHT_MODES = ['preparing', 'ready', 'playing'];
// Which mix a screen gets. The course card and the countdown already count as the flight,
// so the song opens up before launch; a spectator hears what the pilot hears.
export function musicScene({ mode, watching = false, watchedStatus = '' } = {}) {
  if (watching) return ['ready', 'playing'].includes(watchedStatus) ? 'flight' : 'menu';
  return FLIGHT_MODES.includes(mode) ? 'flight' : 'menu';
}

// The loop region for a decoded file, clamped so a wrong setting can never stall the song.
export function loopWindow(duration, { loopStart = 0, loopEnd = 0, fade = .05 } = {}) {
  const length = Number.isFinite(duration) && duration > 0 ? duration : 0;
  const end = loopEnd > 0 && loopEnd <= length ? loopEnd : length;
  const start = loopStart > 0 && loopStart < end - 1 ? loopStart : 0;
  return { start, end, fade: Math.max(0, Math.min(Number(fade) || 0, (end - start) / 4)) };
}
