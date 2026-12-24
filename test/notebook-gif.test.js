import { expect, test } from "bun:test";
import { partOf, scenesOf } from "../public/js/notebook-gif.js";

const line = (count) => ({ color: 0, points: Array.from({ length: count * 2 }, (_, index) => index) });
const circle = { shape: "circle", color: 1, points: [0, 0, 9, 9] };

test("a drawing grows from its first point to the whole of it", () => {
  const strokes = [line(6), circle, line(2)];
  const sizes = Array.from({ length: 12 }, (_, step) => partOf(strokes, (step + 1) / 12).flatMap(({ points }) => points).length);
  expect(sizes).toEqual(sizes.toSorted((a, b) => a - b));
  expect(sizes[0]).toBe(2);
  expect(partOf(strokes, 1)).toEqual(strokes);
});

test("a shape appears whole", () => {
  expect(partOf([circle], 0.1)).toEqual([circle]);
});

test("the notebook goes from the first word to the last drawing, and ends with both", () => {
  const pages = [
    { text: "gato" },
    { text: "", drawing: [line(3)] },
    { text: "un oso" },
    { text: "", drawing: [circle] },
  ];
  const scenes = scenesOf(pages, (_, index) => `page ${index}`);
  expect(scenes.filter(({ text }) => text).map(({ caption, text }) => [caption, text])).toEqual([
    ["page 0", "gato"],
    ["page 2", "un oso"],
  ]);
  expect(scenes.at(-1)).toMatchObject({ caption: "gato", drawing: [circle] });
});

test("pages that never came don’t break it", () => {
  const scenes = scenesOf([{ text: "gato" }, { text: "", drawing: [] }, { text: "" }], (_, index) => `page ${index}`);
  expect(scenes.map(({ caption, text }) => [caption, text])).toEqual([["page 0", "gato"], ["page 1", ""], ["page 2", ""]]);
});
