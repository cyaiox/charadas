import { describe, expect, test } from "bun:test";
import { seatPlayers, turnSeconds } from "../public/js/turns.js";

describe("turn length", () => {
  const turns = Array.from({ length: 100 }, (_, answers) => turnSeconds(answers));

  test("starts with time to think and never gets slower", () => {
    expect(turns[0]).toBe(8);
    expect(turns).toEqual([...turns].sort((a, b) => b - a));
    expect(turns[10]).toBeLessThan(turns[0]);
  });

  test("always leaves time to say a word and tap", () => {
    expect(Math.min(...turns)).toBe(3);
  });
});

describe("players around the table", () => {
  const names = ["Ana", "Luis", "Eva"];

  test("take turns in seating order, again and again", () => {
    const table = seatPlayers(names, 1);
    const order = Array.from({ length: 5 }, () => {
      const name = table.current();
      expect(table.pass()).toBe(undefined);
      return name;
    });
    expect(order).toEqual(["Luis", "Eva", "Ana", "Luis", "Eva"]);
  });

  test("know who comes next", () => {
    expect(seatPlayers(names, 2).next()).toBe("Ana");
  });

  test("whoever is out leaves the order and the next one continues", () => {
    const table = seatPlayers(names, 0);
    table.dropCurrent();
    expect([table.current(), table.next(), table.left()]).toEqual(["Luis", "Eva", ["Luis", "Eva"]]);
  });

  test("when the last seat is out, the first one continues", () => {
    const table = seatPlayers(names, 2);
    table.dropCurrent();
    expect(table.current()).toBe("Ana");
    table.dropCurrent();
    expect(table.left()).toEqual(["Luis"]);
  });

  test("everyone is back for the next game", () => {
    seatPlayers(names, 0).dropCurrent();
    expect(seatPlayers(names, 0).left()).toEqual(names);
  });
});
