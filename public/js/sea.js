export const SEA_SIZE = 8;

export const cellName = (cell) => `${"ABCDEFGH"[cell % SEA_SIZE]}${Math.floor(cell / SEA_SIZE) + 1}`;

/** Says what each cell of a fleet's sea shows, and whose ship or target it is. */
export function readSea({ ships, hits, misses }, aims, you) {
  const sea = Array.from({ length: SEA_SIZE ** 2 }, () => ({ state: "water" }));
  const mark = (cells, state, owner) => {
    for (const cell of cells) sea[cell] = { state, owner };
  };
  for (const [cell, player] of Object.entries(aims)) mark([cell], player === you ? "aim" : "mate-aim", player);
  for (const { captain, cells = [] } of ships) mark(cells, captain === you ? "ship" : "mate-ship", captain);
  mark(misses, "miss");
  mark(hits, "hit");
  for (const { captain, cells } of ships.filter(({ sunk }) => sunk)) mark(cells, "sunk", captain);
  return sea;
}

/** Sums up what the last salvo did to a fleet: hits, and captains who lost a ship. */
export function lastSalvo({ ships, hits, fresh }) {
  const isFresh = (cell) => fresh.includes(cell);
  const sunk = ships.filter((ship) => ship.sunk && ship.cells.some(isFresh));
  return { hits: hits.filter(isFresh).length, sunk: [...new Set(sunk.map(({ captain }) => captain))] };
}
