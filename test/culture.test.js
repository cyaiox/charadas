import { describe, expect, test } from "bun:test";
import { LANGUAGES } from "../public/js/settings.js";
import { TOPICS, turnSeconds } from "../public/js/topics.js";

describe("turns", () => {
  const turns = Array.from({ length: 100 }, (_, answers) => turnSeconds(answers));

  test("start with time to think and never get slower", () => {
    expect(turns[0]).toBe(8);
    expect(turns).toEqual([...turns].sort((a, b) => b - a));
    expect(turns[10]).toBeLessThan(turns[0]);
  });

  test("always leave time to say a word and tap", () => {
    expect(Math.min(...turns)).toBe(3);
  });
});

describe.each(LANGUAGES)("topics in %s", (language) => {
  test("last many games without repeating", () => {
    const topics = TOPICS[language].map((topic) => topic.toLowerCase());
    expect(topics.length).toBeGreaterThanOrEqual(100);
    expect(new Set(topics).size).toBe(topics.length);
  });
});
