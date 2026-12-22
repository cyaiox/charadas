import { readStored, writeStored } from "./storage.js";

const STORAGE_KEY = "charadas-settings";
const DEFAULT_SECONDS = 60;

export const ROUND_OPTIONS = [30, 60, 90, 120];

/** Reads the saved settings, using the default for anything missing or invalid. */
export function getSettings() {
  const { seconds, vibration } = readStored(STORAGE_KEY) ?? {};
  return {
    seconds: ROUND_OPTIONS.includes(seconds) ? seconds : DEFAULT_SECONDS,
    vibration: vibration !== false,
  };
}

export const saveSettings = (changes) => writeStored(STORAGE_KEY, { ...getSettings(), ...changes });
