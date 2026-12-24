import { vibrate } from "./haptics.js";

const CUES = {
  tick: [[660, 0.09]],
  start: [[990, 0.25]],
  correct: [[660, 0.09], [990, 0.18]],
  pass: [[300, 0.2]],
  turn: [[587, 0.1], [880, 0.2]],
  raise: [[440, 0.07], [660, 0.1]],
  burst: [[200, 0.06], [110, 0.35]],
  timeUp: [[520, 0.16], [390, 0.16], [260, 0.45]],
};
const VOLUME = 0.35;

let audio;

/** Browsers only allow sound after a tap, so call this from a click handler. */
export function unlockSound() {
  audio ??= new AudioContext();
  audio.resume();
}

/** Plays the sound for a cue and vibrates if that cue has a pattern. */
export function playCue(name) {
  vibrate(name);
  if (!audio) return;
  let startsAt = audio.currentTime;
  for (const [frequency, seconds] of CUES[name]) {
    const tone = new OscillatorNode(audio, { type: "triangle", frequency });
    const fade = new GainNode(audio, { gain: VOLUME });
    fade.gain.setValueAtTime(VOLUME, startsAt);
    fade.gain.exponentialRampToValueAtTime(0.001, startsAt + seconds);
    tone.connect(fade).connect(audio.destination);
    tone.start(startsAt);
    tone.stop(startsAt + seconds);
    startsAt += seconds;
  }
}
