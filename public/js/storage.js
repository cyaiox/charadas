const memory = new Map();

/** Reads a saved value, or the one kept for this visit when the browser blocks storage. */
export function readStored(key) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? memory.get(key);
  } catch {
    return memory.get(key);
  }
}

export function writeStored(key, value) {
  memory.set(key, value);
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    return;
  }
}
