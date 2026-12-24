import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { ACTIONS, COLORS } from "../public/js/card-faces.js";
import { DECKS } from "../public/js/decks.js";
import { MESSAGES } from "../public/js/messages.js";
import { LANGUAGES } from "../public/js/settings.js";
import { PENS } from "../public/js/strokes.js";

const html = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
const pageKeys = [...html.matchAll(/data-t="([^"]+)"/g)].map(([, key]) => key);

test("every language translates the same texts", () => {
  const [first, ...others] = LANGUAGES.map((language) => Object.keys(MESSAGES[language]).sort());
  for (const keys of others) expect(keys).toEqual(first);
});

test.each(LANGUAGES)("%s has every text the page and the decks use", (language) => {
  const used = [...pageKeys, ...DECKS.flatMap(({ id, rule }) => [`deck-${id}`, `rule-${rule}`])];
  expect(used.filter((key) => !MESSAGES[language][key])).toEqual([]);
});

test.each(LANGUAGES)("%s has every text the code asks for by name", (language) => {
  const code = ["cards", "charades", "culture", "drawings", "i18n", "impostor", "naval", "overshoot", "room-screen", "round", "wolf"]
    .map((name) => readFileSync(new URL(`../public/js/${name}.js`, import.meta.url), "utf8"))
    .join("\n");
  const direct = [...code.matchAll(/\bt\("([\w-]+)"/g)].map(([, key]) => key);
  const chosen = [...code.matchAll(/\bt\([^()]*\? "(\w+)" : "(\w+)"/g)].flatMap(([, yes, no]) => [yes, no]);
  const errors = [...readFileSync(new URL("../server/room.go", import.meta.url), "utf8").matchAll(/errors\.New\("(\w+)"\)/g)];
  const rules = readFileSync(new URL("../server/wolf.go", import.meta.url), "utf8");
  const clues = [...rules.matchAll(/\bclue\w+ += "(\w+)"/g)].map(([, clue]) => `clue-${clue}`);
  const roles = [...rules.matchAll(/\brole\w+ += "(\w+)"/g)].flatMap(([, role]) => [`role-${role}`, `you-${role}`, `night-${role}`]);
  const overshoot = readFileSync(new URL("../server/overshoot.go", import.meta.url), "utf8");
  const moves = [...overshoot.matchAll(/\bmove\w+ += "(\w+)"/g)].map(([, move]) => `move-${move}`);
  expect([clues.length, roles.length, moves.length]).toEqual([7, 9, 3]);
  const pens = PENS.map(({ id }) => `pen-${id}`);
  const cards = [
    ...COLORS.map((color) => `color-${color}`),
    ...Object.keys(ACTIONS).flatMap((face) => [`card-${face}`, `label-${face}`]),
    ...["two", "swap"].flatMap((face) => [`who-${face}`, `attack-${face}`, `attack-${face}-you`]),
    ...["took", "slow"].map((move) => `move-${move}`),
  ];
  const used = [...cards, ...direct, ...chosen, ...clues, ...roles, ...moves, ...pens, ...errors.map(([, key]) => `error-${key}`)];
  expect(used.length).toBeGreaterThan(30);
  expect(used.filter((key) => !MESSAGES[language][key])).toEqual([]);
});

test("the page has no text of its own outside the translations", () => {
  const body = html.slice(html.indexOf("<main>"), html.lastIndexOf("</dialog>"));
  const text = body.replace(/<[^>]+>/g, " ").split(/\s+/).filter(Boolean);
  expect(text).toEqual(["Taco", "Taco"]);
});
