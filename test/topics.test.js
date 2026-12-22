import { expect, test } from "bun:test";
import { LANGUAGES } from "../public/js/settings.js";
import { TOPICS } from "../public/js/topics.js";

test.each(LANGUAGES)("topics in %s last many games without repeating", (language) => {
  const topics = TOPICS[language].map((topic) => topic.toLowerCase());
  expect(topics.length).toBeGreaterThanOrEqual(100);
  expect(new Set(topics).size).toBe(topics.length);
});
