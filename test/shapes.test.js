import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { BACKGROUND, cornersOf, gripAt, placeShape, pull, SHAPES } from "../public/js/shapes.js";
import { PAPER } from "../public/js/strokes.js";

const box = [300, 400, 700, 600];
const middle = [500, 500];
const cornerFor = (points, grip) => cornersOf(points).find((corner) => corner.grip.join() === grip.join());

test("every shape starts whole, near the middle of the paper", () => {
  for (const id of Object.keys(SHAPES)) {
    for (let count = 0; count < 9; count++) {
      const { points } = placeShape(id, count);
      const [x1, y1, x2, y2] = points;
      expect(points.every((value) => Number.isInteger(value) && value >= 0 && value <= PAPER)).toBe(true);
      expect([x1 < 500, 500 < x2, y1 < 500, 500 < y2]).toEqual([true, true, true, true]);
    }
  }
});

test("a square is as wide as it is tall, and a rectangle is not", () => {
  const sides = (id) => {
    const [x1, y1, x2, y2] = placeShape(id, 0).points;
    return [x2 - x1, y2 - y1];
  };
  expect(sides("square")[0]).toBe(sides("square")[1]);
  expect(sides("circle")[0]).toBe(sides("circle")[1]);
  expect(sides("rectangle")[0]).toBeGreaterThan(sides("rectangle")[1]);
});

test("two shapes in a row don’t hide each other", () => {
  expect(placeShape("circle", 0).points).not.toEqual(placeShape("circle", 1).points);
});

test("the server knows every kind of shape", () => {
  const rules = readFileSync(new URL("../server/drawings.go", import.meta.url), "utf8");
  const known = JSON.parse(`[${rules.match(/shapes += \[\]string\{(.+)\}/)[1]}]`);
  expect([...new Set([...Object.values(SHAPES), BACKGROUND].map(({ shape }) => shape))].sort()).toEqual(known.sort());
});

test("a finger inside a shape moves all of it", () => {
  expect(pull(box, gripAt(box, ...middle), 50, -100)).toEqual([350, 300, 750, 500]);
});

test("a finger on a corner stretches it and leaves the opposite corner in place", () => {
  const { x, y } = cornerFor(box, [2, 3]);
  expect(pull(box, gripAt(box, x, y), 100, 200)).toEqual([300, 400, 800, 800]);
  const first = cornerFor(box, [0, 1]);
  expect(pull(box, gripAt(box, first.x, first.y), 100, 50)).toEqual([400, 450, 700, 600]);
});

test("a finger far away holds nothing", () => {
  expect(gripAt(box, 100, 100)).toBeUndefined();
});

test("a shape stays on the paper, with its size", () => {
  const all = gripAt(box, ...middle);
  expect(pull(box, all, 900, 900)).toEqual([600, 800, 1000, 1000]);
  expect(pull(box, all, -900, -900)).toEqual([0, 0, 400, 200]);
});

test("a corner can cross to the other side, to turn a triangle upside down", () => {
  expect(pull(box, [2, 3], 0, -500)).toEqual([300, 400, 700, 100]);
});

test("a tiny shape can still be moved and stretched", () => {
  const dot = [500, 500, 500, 500];
  expect(gripAt(dot, 500, 500)).toHaveLength(4);
  const { x, y } = cornerFor(dot, [2, 3]);
  expect(gripAt(dot, x, y)).toEqual([2, 3]);
});

test("every corner can be reached when a shape fills the paper", () => {
  const whole = [0, 0, PAPER, PAPER];
  for (const { x, y, grip } of cornersOf(whole)) {
    expect(Math.min(x, y)).toBeGreaterThan(0);
    expect(Math.max(x, y)).toBeLessThan(PAPER);
    expect(gripAt(whole, x, y)).toEqual(grip);
  }
});
