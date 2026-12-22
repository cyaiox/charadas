import { readStored, writeStored } from "./storage.js";

const STORAGE_KEY = "charadas-dealt-words";
const RETURNING_SHARE = 0.5;

const pickRandom = (items) => items[Math.floor(Math.random() * items.length)];

function readDealt() {
  const dealt = readStored(STORAGE_KEY);
  return Array.isArray(dealt) ? dealt : [];
}

/** Picks a random word not yet dealt from any deck; a finished deck gets its oldest words back. */
export function dealWord(words) {
  const dealt = new Set(readDealt());
  let fresh = words.filter((word) => !dealt.has(word));
  if (fresh.length === 0) {
    const inDeck = new Set(words);
    const oldestFirst = [...dealt].filter((word) => inDeck.has(word));
    fresh = oldestFirst.slice(0, Math.ceil(words.length * RETURNING_SHARE));
    for (const word of fresh) dealt.delete(word);
  }
  const word = pickRandom(fresh);
  writeStored(STORAGE_KEY, [...dealt, word]);
  return word;
}

export const forgetDealtWords = () => writeStored(STORAGE_KEY, []);
