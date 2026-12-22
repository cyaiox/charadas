import { expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { DECKS } from "../public/js/decks.js";

const css = readFileSync(new URL("../styles/app.css", import.meta.url), "utf8");
const ink = css.match(/--color-ink: (#\w{6})/)[1];
const ENHANCED_CONTRAST = 7;

function luminance(hex) {
  const [red, green, blue] = [1, 3, 5]
    .map((start) => parseInt(hex.slice(start, start + 2), 16) / 255)
    .map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrast(first, second) {
  const [dark, light] = [luminance(first), luminance(second)].sort((a, b) => a - b);
  return (light + 0.05) / (dark + 0.05);
}

test.each(DECKS)("$name has a picture and a color that keeps words readable", ({ image, color }) => {
  expect(existsSync(new URL(`../public/img/${image}.webp`, import.meta.url))).toBe(true);
  expect(contrast(color, ink)).toBeGreaterThanOrEqual(ENHANCED_CONTRAST);
});
