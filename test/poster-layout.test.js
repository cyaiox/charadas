import { describe, expect, test } from "bun:test";
import { layoutPoster } from "../public/js/poster-layout.js";

const SPACE = { narrow: 0.2, wide: 0.3 };
const word = (text) => ({ text, narrow: text.length * 0.4, wide: text.length * 0.8 });
const layout = (text, width, height) => layoutPoster(text.split(" ").map(word), SPACE, width, height);

describe("poster layout", () => {
  test("a short word on a wide screen fills the height on one line", () => {
    const [line, ...rest] = layout("OSO", 800, 200);
    expect(rest).toEqual([]);
    expect(line.size).toBeGreaterThan(200);
  });

  test("a long title breaks into lines that all fit", () => {
    const text = "EL SEÑOR DE LOS ANILLOS";
    const lines = layout(text, 800, 300);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.map((line) => line.text).join(" ")).toBe(text);
    for (const line of lines) {
      const spaces = line.text.split(" ").length - 1;
      const narrowestEms = (line.text.length - spaces) * 0.4 + spaces * SPACE.narrow;
      expect(narrowestEms * line.size).toBeLessThanOrEqual(800.001);
    }
  });

  test("letters widen to reach the edge when there is room", () => {
    const [tight] = layout("ELEFANTE", 300, 200);
    const [roomy] = layout("ELEFANTE", 1000, 200);
    expect(tight.stretch).toBe(62);
    expect(roomy.stretch).toBeGreaterThan(62);
    expect(layout("OSO", 5000, 200)[0].stretch).toBe(125);
  });

  test("accented capitals leave headroom so the accent is not cut off", () => {
    const [plain] = layout("OSO", 5000, 200);
    const [accented] = layout("BÚHO", 5000, 200);
    expect(accented.size * (0.86 + 0.12)).toBeLessThanOrEqual(200);
    expect(accented.size).toBeLessThan(plain.size);
    expect(accented.headroom).toBeGreaterThan(0);
    expect(plain.headroom).toBe(0);
  });

  test("breaks where the smallest line ends up largest", () => {
    expect(layout("UNO DOS TRES CUATRO", 400, 400).map((line) => line.text)).not.toContain("UNO DOS TRES");
  });
});
