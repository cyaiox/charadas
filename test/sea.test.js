import { expect, test } from "bun:test";
import { MESSAGES } from "../public/js/messages.js";
import { cellName, lastSalvo, readSea } from "../public/js/sea.js";
import { LANGUAGES } from "../public/js/settings.js";

const YOU = 1;
const MATE = 2;
const fleet = {
  ships: [
    { captain: YOU, length: 2, sunk: false, cells: [0, 1] },
    { captain: MATE, length: 2, sunk: true, cells: [16, 24] },
    { captain: MATE, length: 3, sunk: false },
  ],
  hits: [0, 16, 24],
  misses: [40],
  fresh: [24, 40],
};
const states = (cells, ...wanted) => wanted.map((cell) => cells[cell].state);

test("cells are named by column and row, as friends say them out loud", () => {
  expect([0, 7, 8, 63].map(cellName)).toEqual(["A1", "H1", "A2", "H8"]);
});

test("a hit covers the ship, and a sunk ship covers its hits", () => {
  const cells = readSea(fleet, {}, YOU);
  expect(cells).toHaveLength(64);
  expect(states(cells, 0, 1, 16, 24, 40, 63)).toEqual(["hit", "ship", "sunk", "sunk", "miss", "water"]);
  expect(cells[16].owner).toBe(MATE);
});

test("your targets look different from your teammates' targets", () => {
  const cells = readSea({ ships: [], hits: [], misses: [] }, { 5: YOU, 6: MATE }, YOU);
  expect(states(cells, 5, 6)).toEqual(["aim", "mate-aim"]);
  expect(cells[6].owner).toBe(MATE);
});

test("the last salvo counts its own hits and the ships it sank", () => {
  expect(lastSalvo(fleet)).toEqual({ hits: 1, sunk: [MATE] });
  expect(lastSalvo({ ...fleet, fresh: [40] })).toEqual({ hits: 0, sunk: [] });
});

test("a captain who loses two ships at once is named once", () => {
  const ships = [[0, 1], [16, 17]].map((cells) => ({ captain: MATE, length: 2, sunk: true, cells }));
  expect(lastSalvo({ ships, hits: [0, 1, 16, 17], fresh: [1, 17] }).sunk).toEqual([MATE]);
});

test.each(LANGUAGES)("%s names every cell, every salvo, and every ending", (language) => {
  const cells = ["water", "miss", "hit", "sunk", "aim", "mate-aim", "ship", "mate-ship"].map((state) => `sea-${state}`);
  const salvos = ["hits", "received"].flatMap((key) => ["None", "One", "Many"].map((count) => key + count));
  const endings = ["navalWon", "navalLost", "navalDraw", "navalOver"];
  expect([...cells, ...salvos, ...endings].filter((key) => !MESSAGES[language][key])).toEqual([]);
});
