import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { PERSONAL, TRIVIA } from "../public/js/questions.js";
import { LANGUAGES } from "../public/js/settings.js";

const rules = readFileSync(new URL("../server/overshoot.go", import.meta.url), "utf8");
const limit = (name) => Number(rules.match(new RegExp(`${name} += ([\\d_]+)`))[1].replaceAll("_", ""));

const isQuestion = { es: /^¿.+\?$/, en: /^[A-Z].+\?$/ };

test.each(LANGUAGES)("trivia in %s fits the server and never repeats", (language) => {
  const texts = TRIVIA.map((question) => question[language]);
  expect(texts.length).toBeGreaterThanOrEqual(80);
  expect(new Set(texts).size).toBe(texts.length);
  expect(texts.filter((text) => !isQuestion[language].test(text) || text.length > limit("maxQuestionLength"))).toEqual([]);
});

test("every trivia answer is a whole number the server accepts", () => {
  const isValid = ({ answer }) => Number.isInteger(answer) && answer >= 0 && answer <= limit("maxNumber");
  expect(TRIVIA.filter((question) => !isValid(question))).toEqual([]);
});

test.each(LANGUAGES)("personal questions in %s name the player once", (language) => {
  const texts = PERSONAL[language];
  expect(texts.length).toBeGreaterThanOrEqual(40);
  expect(new Set(texts).size).toBe(texts.length);
  expect(texts.filter((text) => !isQuestion[language].test(text) || text.split("{name}").length !== 2)).toEqual([]);
});
