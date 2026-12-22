import { readStored, writeStored } from "./storage.js";

const STORAGE_KEY = "charadas-settings";
const DEFAULT_SECONDS = 60;
const DEFAULT_LANGUAGE = "es";

export const LANGUAGES = ["es", "en"];
export const ROUND_OPTIONS = [30, 60, 90, 120];

const browserLanguage = () =>
  navigator.languages?.map((tag) => tag.slice(0, 2)).find((language) => LANGUAGES.includes(language)) ??
  DEFAULT_LANGUAGE;

/** Reads the saved settings, using the default for anything missing or invalid. */
export function getSettings() {
  const { language, seconds, vibration } = readStored(STORAGE_KEY) ?? {};
  return {
    language: LANGUAGES.includes(language) ? language : browserLanguage(),
    seconds: ROUND_OPTIONS.includes(seconds) ? seconds : DEFAULT_SECONDS,
    vibration: vibration !== false,
  };
}

export const saveSettings = (changes) => writeStored(STORAGE_KEY, { ...getSettings(), ...changes });
