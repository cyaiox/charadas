import { beforeEach, describe, expect, mock, test } from "bun:test";
import { vibrate } from "../public/js/haptics.js";
import { getSettings, saveSettings } from "../public/js/settings.js";
import { blockStorage, fakeStorage } from "./fake-storage.js";

const DEFAULTS = { language: "es", seconds: 60, vibration: true };

function browserSpeaks(...languages) {
  Object.defineProperty(navigator, "languages", { value: languages, configurable: true });
}

beforeEach(() => {
  browserSpeaks("es-AR");
  fakeStorage();
  saveSettings(DEFAULTS);
});

describe("settings", () => {
  test("a saved choice survives a reload and keeps the other choices", () => {
    saveSettings({ seconds: 90 });
    saveSettings({ vibration: false });
    fakeStorage(localStorage.dump());
    expect(getSettings()).toEqual({ language: "es", seconds: 90, vibration: false });
  });

  test.each(["not json", "{}", '{"seconds":7}', '{"seconds":"60","vibration":"yes","language":"fr"}'])(
    "falls back to the defaults when %p is stored",
    (value) => {
      fakeStorage({ "charadas-settings": value });
      expect(getSettings()).toEqual(DEFAULTS);
    },
  );

  test("still applies for this visit when the browser blocks storage", () => {
    blockStorage();
    saveSettings({ seconds: 30 });
    expect(getSettings().seconds).toBe(30);
  });
});

describe("language", () => {
  test.each([
    [["en-US", "es"], "en"],
    [["fr-FR", "en-GB"], "en"],
    [["es-419"], "es"],
    [["fr-FR"], "es"],
  ])("a browser set to %p starts in %s", (languages, expected) => {
    fakeStorage({ "charadas-settings": "{}" });
    browserSpeaks(...languages);
    expect(getSettings().language).toBe(expected);
  });

  test("a chosen language wins over the browser's", () => {
    saveSettings({ language: "en" });
    expect(getSettings().language).toBe("en");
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
