import { beforeEach, describe, expect, mock, test } from "bun:test";
import { vibrate } from "../public/js/haptics.js";
import { getSettings, loadSettings, saveSettings } from "../public/js/settings.js";

const DEFAULTS = { seconds: 60, vibration: true };
let stored;

beforeEach(() => {
  stored = null;
  globalThis.localStorage = {
    getItem: () => stored,
    setItem: (_, value) => {
      stored = value;
    },
  };
  saveSettings(DEFAULTS);
});

describe("settings", () => {
  test("a saved choice survives a reload and keeps the other choices", () => {
    saveSettings({ seconds: 90 });
    saveSettings({ vibration: false });
    expect(loadSettings()).toEqual({ seconds: 90, vibration: false });
  });

  test.each([null, "not json", "{}", '{"seconds":7}', '{"seconds":"60","vibration":"yes"}'])(
    "falls back to the defaults when %p is stored",
    (value) => {
      stored = value;
      expect(loadSettings()).toEqual(DEFAULTS);
    },
  );

  test("still applies for this visit when the browser blocks storage", () => {
    globalThis.localStorage = {
      getItem() {
        throw new Error("blocked");
      },
      setItem() {
        throw new Error("blocked");
      },
    };
    expect(loadSettings()).toEqual(DEFAULTS);
    saveSettings({ seconds: 30 });
    expect(getSettings().seconds).toBe(30);
  });
});

describe("vibration", () => {
  const vibrationsFor = (cue) => {
    navigator.vibrate = mock(() => true);
    vibrate(cue);
    return navigator.vibrate.mock.calls.map(([pattern]) => pattern);
  };

  test("correct, pass, and time up each feel different", () => {
    const patterns = ["correct", "pass", "timeUp"].map((cue) => JSON.stringify(vibrationsFor(cue)));
    expect(new Set(patterns).size).toBe(3);
    expect(patterns).not.toContain("[]");
  });

  test("the countdown stays still", () => {
    expect(vibrationsFor("tick")).toEqual([]);
  });

  test("stays still when turned off", () => {
    saveSettings({ vibration: false });
    expect(vibrationsFor("pass")).toEqual([]);
  });

  test("does nothing on browsers that cannot vibrate", () => {
    delete navigator.vibrate;
    expect(() => vibrate("pass")).not.toThrow();
  });
});
