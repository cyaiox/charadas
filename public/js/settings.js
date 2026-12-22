const STORAGE_KEY = "charadas-settings";
const DEFAULT_SECONDS = 60;

export const ROUND_OPTIONS = [30, 60, 90, 120];

function readStorage() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) ?? {};
  } catch {
    return {};
  }
}

/** Reads the saved settings, using the default for anything missing or invalid. */
export function loadSettings() {
  const { seconds, vibration } = readStorage();
  return {
    seconds: ROUND_OPTIONS.includes(seconds) ? seconds : DEFAULT_SECONDS,
    vibration: vibration !== false,
  };
}

let settings = loadSettings();

export const getSettings = () => settings;

/** Applies the changes now and keeps them for later visits when storage is available. */
export function saveSettings(changes) {
  settings = { ...settings, ...changes };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    return;
  }
}
