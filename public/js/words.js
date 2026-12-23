import { readStored, writeStored } from "./storage.js";

const STORAGE_KEY = "charadas-dealt-words";
const RETURNING_SHARE = 0.5;

function readDealt() {
  const dealt = readStored(STORAGE_KEY);
  return Array.isArray(dealt) ? dealt : [];
}

function availableWords(words) {
  const dealt = readDealt();
  const seen = new Set(dealt);
  const fresh = words.filter((word) => !seen.has(word));
  if (fresh.length > 0) return fresh;
  const inDeck = new Set(words);
  return dealt.filter((word) => inDeck.has(word)).slice(0, Math.ceil(words.length * RETURNING_SHARE));
}

/** Picks random words not seen yet; in a finished deck, the ones seen longest ago. */
export function pickWords(words, count) {
  const available = availableWords(words);
  const picked = [];
  while (picked.length < count && available.length > 0) {
    picked.push(...available.splice(Math.floor(Math.random() * available.length), 1));
  }
  return picked;
}

/** Picks exactly that many words: new ones first, then the ones seen longest ago. */
export function pickEnoughWords(words, count) {
  const picked = pickWords(words, count);
  const others = words.filter((word) => !picked.includes(word));
  return [...picked, ...pickWords(others, count - picked.length)];
}

/** Marks a word as the latest one seen, in any deck. */
export const rememberWord = (word) =>
  writeStored(STORAGE_KEY, [...readDealt().filter((other) => other !== word), word]);

/** Picks one word and remembers it. */
export function dealWord(words) {
  const [word] = pickWords(words, 1);
  rememberWord(word);
  return word;
}

export const forgetDealtWords = () => writeStored(STORAGE_KEY, []);
