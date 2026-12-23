import { expect, test } from "bun:test";
import { MOST, raisesFrom, readNumber } from "../public/js/raises.js";

test.each([
  [0, [1, 5, 10]],
  [9, [10, 14, 19]],
  [57, [58, 62, 67]],
  [330, [340, 380, 430]],
  [40075, [41075, 45075, 50075]],
])("quick raises from %i grow with the number", (number, raises) => {
  expect(raisesFrom(number)).toEqual(raises);
});

test("quick raises stop at the largest number", () => {
  expect(raisesFrom(MOST - 1)).toEqual([]);
  expect(raisesFrom(MOST - 60_000_000)).toEqual([MOST - 50_000_000, MOST - 10_000_000]);
});

test.each([
  ["1.204", 1204],
  ["1,204", 1204],
  [" 57 ", 57],
  ["0", 0],
])("a number typed as %p is %i", (text, number) => {
  expect(readNumber(text)).toBe(number);
});

test("text without digits is not a number", () => {
  expect(readNumber("")).toBeNaN();
  expect(readNumber("abc")).toBeNaN();
});
