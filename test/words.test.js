import { beforeEach, describe, expect, test } from "bun:test";
import { DECKS, wordsIn } from "../public/js/decks.js";
import { LANGUAGES } from "../public/js/settings.js";
import { dealWord, forgetDealtWords, pickEnoughWords, pickWords, rememberWord } from "../public/js/words.js";
import { blockStorage, fakeStorage } from "./fake-storage.js";

const numbered = (prefix, count) => Array.from({ length: count }, (_, index) => `${prefix}${index}`);
const deal = (words, count) => Array.from({ length: count }, () => dealWord(words));

beforeEach(() => {
  fakeStorage();
  forgetDealtWords();
});

describe("dealing words", () => {
  test("goes through the whole deck before repeating any word", () => {
    const words = numbered("a", 40);
    expect(new Set(deal(words, 40)).size).toBe(40);
  });

  test("deals in random order", () => {
    const words = numbered("a", 50);
    expect(deal(words, 50)).not.toEqual(words);
  });

  test("a word seen in one deck does not come back in another", () => {
    dealWord(["Tiburón"]);
    expect(deal(["Tiburón", "Rocky", "Shrek"], 2).sort()).toEqual(["Rocky", "Shrek"]);
  });

  test("words seen before a reload stay out", () => {
    const words = numbered("a", 10);
    const before = deal(words, 6);
    fakeStorage(localStorage.dump());
    expect(deal(words, 4).filter((word) => before.includes(word))).toEqual([]);
  });

  test("in a finished deck, a word returns only after half the deck", () => {
    const shown = deal(numbered("a", 10), 60);
    const gaps = shown.map((word, index) => index - shown.lastIndexOf(word, index - 1)).slice(10);
    expect(Math.min(...gaps)).toBeGreaterThan(4);
  });

  test("finishing one deck does not bring back words from another", () => {
    const other = deal(numbered("b", 4), 2);
    deal(numbered("a", 4), 6);
    expect(deal(numbered("b", 4), 2).filter((word) => other.includes(word))).toEqual([]);
  });

  test("offers different words for a room, without using them up", () => {
    const words = numbered("a", 10);
    rememberWord("a0");
    const offered = pickWords(words, 5);
    expect(new Set(offered).size).toBe(5);
    expect(offered).not.toContain("a0");
    expect(new Set(deal(words, 9)).size).toBe(9);
  });

  test("fills up with the words seen longest ago when too few are new", () => {
    const words = numbered("a", 40);
    for (const word of words.slice(0, 38)) rememberWord(word);
    const picked = pickEnoughWords(words, 8);
    expect(picked.slice(0, 2).sort()).toEqual(["a38", "a39"]);
    expect(new Set(picked).size).toBe(8);
    expect(picked.slice(2).filter((word) => words.indexOf(word) >= 19)).toEqual([]);
  });

  test("still avoids repeats when the browser blocks storage", () => {
    blockStorage();
    expect(new Set(deal(numbered("a", 20), 20)).size).toBe(20);
  });
});

describe.each(LANGUAGES)("decks in %s", (language) => {
  const decks = DECKS.map((deck) => [deck.id, wordsIn(deck, language)]);

  test("Remix holds every word from the other decks", () => {
    const [[id, remix], ...themes] = decks;
    expect(id).toBe("remix");
    expect(new Set(remix)).toEqual(new Set(themes.flatMap(([, words]) => words)));
  });

  test.each(decks)("%s has no repeated words", (_, words) => {
    const normalized = words.map((word) => word.toLowerCase());
    expect(normalized.filter((word, index) => normalized.indexOf(word) !== index)).toEqual([]);
  });

  test.each(decks)("%s has enough words for several rounds", (_, words) => {
    expect(words.length).toBeGreaterThanOrEqual(80);
  });
});
