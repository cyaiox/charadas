import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { ACTIONS, COLORS, sortHand } from "../public/js/card-faces.js";

const rules = readFileSync(new URL("../server/cards.go", import.meta.url), "utf8");

test("the phone and the server use the same colors and special cards", () => {
  expect(COLORS).toEqual(JSON.parse(`[${rules.match(/cardColors += \[\]string\{(.+)\}/)[1]}]`));
  const faces = [...rules.matchAll(/\bface\w+ += "(\w+)"/g)].map(([, face]) => face);
  expect(Object.keys(ACTIONS).sort()).toEqual(faces.sort());
});

test("a hand goes by color, then numbers before special cards, and eights last", () => {
  const card = (color, face) => ({ color, face });
  const sorted = [card("yellow", "2"), card("yellow", "9"), card("yellow", "skip"), card("pink", "1"), card("blue", "two"), card("", "eight")];
  expect(sortHand([sorted[5], sorted[2], sorted[4], sorted[1], sorted[3], sorted[0]])).toEqual(sorted);
});
