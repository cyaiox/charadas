import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { isClosed, MOST_COORDINATES, MOST_STROKES, PAPER, PENS, simplify } from "../public/js/strokes.js";

const rules = readFileSync(new URL("../server/drawings.go", import.meta.url), "utf8");
const limit = (name) => Number(rules.match(new RegExp(`${name} += (\\d+)`))[1]);

function distanceTo([x, y], points) {
  let nearest = Infinity;
  for (let at = 0; at + 3 < points.length; at += 2) {
    const [ax, ay, bx, by] = points.slice(at, at + 4);
    const [dx, dy] = [bx - ax, by - ay];
    const along = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    nearest = Math.min(nearest, Math.hypot(x - ax - along * dx, y - ay - along * dy));
  }
  return nearest;
}

test("a straight line keeps only its ends", () => {
  expect(simplify([0, 0, 10, 10, 20, 20, 500, 500])).toEqual([0, 0, 500, 500]);
});

test("corners stay", () => {
  expect(simplify([0, 0, 50, 0, 100, 0, 100, 50, 100, 100])).toEqual([0, 0, 100, 0, 100, 100]);
});

test("a dot stays a dot", () => {
  expect(simplify([7, 8])).toEqual([7, 8]);
});

test("a closed shape does not collapse", () => {
  expect(simplify([0, 0, 100, 0, 100, 100, 0, 100, 0, 0])).toEqual([0, 0, 100, 0, 100, 100, 0, 100, 0, 0]);
});

test("a circle needs far fewer points and still looks the same", () => {
  const circle = Array.from({ length: 721 }, (_, step) => (step * Math.PI) / 360).flatMap((angle) => [
    Math.round(500 + 400 * Math.cos(angle)),
    Math.round(500 + 400 * Math.sin(angle)),
  ]);
  const simple = simplify(circle);
  expect(simple.length).toBeLessThan(circle.length / 8);
  for (let at = 0; at < circle.length; at += 2) {
    expect(distanceTo(circle.slice(at, at + 2), simple)).toBeLessThanOrEqual(2);
  }
});

test("a very long stroke does not run out of stack", () => {
  const zigzag = Array.from({ length: 8_000 }, (_, step) => [step % 1000, (step % 2) * 500]).flat();
  expect(simplify(zigzag).length).toBeGreaterThan(1000);
});

test("a hand-drawn circle is closed even if its ends don’t quite meet", () => {
  const arc = (degrees) =>
    Array.from({ length: 25 }, (_, step) => (step * degrees * Math.PI) / 180 / 24).flatMap((angle) => [
      Math.round(500 + 300 * Math.cos(angle)),
      Math.round(500 + 300 * Math.sin(angle)),
    ]);
  expect([360, 345, 380].map((degrees) => isClosed(arc(degrees)))).toEqual([true, true, true]);
  expect([90, 180, 270].map((degrees) => isClosed(arc(degrees)))).toEqual([false, false, false]);
});

test("a dot, a line, and a line drawn there and back are not closed", () => {
  expect(isClosed([5, 5])).toBe(false);
  expect(isClosed([0, 0, 9, 9])).toBe(false);
  expect(isClosed([0, 0, 900, 900])).toBe(false);
});

test("the paper has the limits of the server", () => {
  expect([PAPER, PENS.length, MOST_STROKES, MOST_COORDINATES]).toEqual(
    ["paperSize", "penColors", "maxStrokes", "maxCoordinates"].map(limit),
  );
});
