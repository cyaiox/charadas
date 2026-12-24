import { getSettings } from "./settings.js";

const PATTERNS_MS = {
  correct: [90],
  pass: [90, 90, 90],
  turn: [90],
  burst: [250],
  timeUp: [800],
};

export const canVibrate = () => "vibrate" in navigator;

export function vibrate(cue) {
  const pattern = PATTERNS_MS[cue];
  if (pattern && getSettings().vibration && canVibrate()) navigator.vibrate(pattern);
}
