import { beforeEach, describe, expect, test } from "bun:test";
import { DECKS } from "../public/js/decks.js";
import { dealWord, forgetDealtWords } from "../public/js/words.js";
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

  test("a finished deck brings back its oldest words first", () => {
    const words = numbered("a", 10);
    const firstPass = deal(words, 10);
    const secondPass = deal(words, 5);
    expect(secondPass.sort()).toEqual(firstPass.slice(0, 5).sort());
  });

  test("finishing one deck does not bring back words from another", () => {
    const other = deal(numbered("b", 4), 2);
    deal(numbered("a", 4), 6);
    expect(deal(numbered("b", 4), 2).filter((word) => other.includes(word))).toEqual([]);
  });

  test("still avoids repeats when the browser blocks storage", () => {
    blockStorage();
    expect(new Set(deal(numbered("a", 20), 20)).size).toBe(20);
  });
});

describe("decks", () => {
  const decks = DECKS.map((deck) => [deck.name, deck.words]);

  test("have different names", () => {
    expect(new Set(DECKS.map((deck) => deck.name)).size).toBe(DECKS.length);
  });

  test("Remix holds every word from the other decks", () => {
    const [remix, ...themes] = DECKS;
    expect(remix.name).toBe("Remix");
    expect(new Set(remix.words)).toEqual(new Set(themes.flatMap((deck) => deck.words)));
  });

  test("include a Disney deck", () => {
    expect(DECKS.map((deck) => deck.name)).toContain("Disney");
  });

  test.each(decks)("%s has no repeated words", (_, words) => {
    const normalized = words.map((word) => word.toLowerCase());
    expect(normalized.filter((word, index) => normalized.indexOf(word) !== index)).toEqual([]);
  });

  test.each(decks)("%s has enough words for several rounds", (_, words) => {
    expect(words.length).toBeGreaterThanOrEqual(80);
  });
});
