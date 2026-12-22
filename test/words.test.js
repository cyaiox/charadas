import { describe, expect, test } from "bun:test";
import { DECKS } from "../public/js/decks.js";
import { createWordQueue } from "../public/js/words.js";

describe("word queue", () => {
  test("deals every word once before repeating any", () => {
    const words = ["a", "b", "c", "d", "e"];
    const queue = createWordQueue(words);
    const deal = () => words.map(() => queue.next()).sort();
    expect(deal()).toEqual(words);
    expect(deal()).toEqual(words);
  });

  test("shuffles instead of dealing in deck order", () => {
    const words = Array.from({ length: 50 }, (_, index) => index);
    const queue = createWordQueue(words);
    expect(words.map(() => queue.next())).not.toEqual(words);
  });
});

describe("decks", () => {
  test.each(DECKS.map((deck) => [deck.name, deck.words]))("%s has no repeated words", (_, words) => {
    const normalized = words.map((word) => word.toLowerCase());
    expect(normalized.filter((word, index) => normalized.indexOf(word) !== index)).toEqual([]);
  });

  test.each(DECKS.map((deck) => [deck.name, deck.words]))("%s lasts at least two fast rounds", (_, words) => {
    expect(words.length).toBeGreaterThanOrEqual(40);
  });
});
