import { beforeEach, describe, expect, test } from "bun:test";
import { gravityUp, isFaceDown, isFaceUp, isOnForehead, isUpright, stageTurn, trackTilt } from "../public/js/tilt.js";

const LANDSCAPE_LEFT = { beta: 0, gamma: -90 };
const LANDSCAPE_RIGHT = { beta: 0, gamma: 90 };
const PORTRAIT = { beta: 90, gamma: 0 };

describe("phone poses", () => {
  test("a sideways phone facing the friends is on the forehead", () => {
    expect(isOnForehead(gravityUp(LANDSCAPE_LEFT))).toBe(true);
    expect(isOnForehead(gravityUp(LANDSCAPE_RIGHT))).toBe(true);
  });

  test("a phone held upright for reading is not on the forehead", () => {
    expect(isOnForehead(gravityUp(PORTRAIT))).toBe(false);
  });

  test("nodding down shows the screen to the floor", () => {
    const nodDown = gravityUp({ beta: 180, gamma: -40 });
    expect(isFaceDown(nodDown)).toBe(true);
    expect(isFaceUp(nodDown)).toBe(false);
  });

  test("leaning back shows the screen to the ceiling", () => {
    const leanBack = gravityUp({ beta: 0, gamma: -40 });
    expect(isFaceUp(leanBack)).toBe(true);
    expect(isFaceDown(leanBack)).toBe(false);
  });

  test("a natural 15 degree head lean is upright and judges nothing", () => {
    for (const reading of [{ beta: 0, gamma: -75 }, { beta: 180, gamma: -75 }]) {
      const up = gravityUp(reading);
      expect(isUpright(up)).toBe(true);
      expect(isFaceUp(up) || isFaceDown(up)).toBe(false);
    }
  });

  test("both sides of the gamma flip at vertical read as the same pose", () => {
    const before = gravityUp({ beta: 0, gamma: -89 });
    const after = gravityUp({ beta: 180, gamma: 89 });
    expect(before.x).toBeCloseTo(after.x, 1);
    expect(before.z).toBeCloseTo(after.z, 1);
  });
});

describe("stage turn", () => {
  test("a portrait page on a sideways phone turns toward the raised edge", () => {
    expect(stageTurn(gravityUp(LANDSCAPE_LEFT), true)).toBe(90);
    expect(stageTurn(gravityUp(LANDSCAPE_RIGHT), true)).toBe(-90);
  });

  test("a page the phone already rotated stays put", () => {
    expect(stageTurn(gravityUp(LANDSCAPE_LEFT), false)).toBe(0);
  });

  test("a portrait phone stays put", () => {
    expect(stageTurn(gravityUp(PORTRAIT), true)).toBe(0);
  });
});

describe("tilt tracking", () => {
  const read = (reading) =>
    window.dispatchEvent(Object.assign(new Event("deviceorientation"), { beta: null, gamma: null, ...reading }));
  const outcome = (promise) => Promise.race([promise.then(() => "matched"), Bun.sleep(5).then(() => "waiting")]);

  beforeEach(() => {
    globalThis.window = new EventTarget();
  });

  test("a phone that is already still counts without a new reading", async () => {
    const tilt = trackTilt(new AbortController().signal);
    read(LANDSCAPE_LEFT);
    expect(await outcome(tilt.until(isUpright))).toBe("matched");
  });

  test("waits for a matching pose", async () => {
    const tilt = trackTilt(new AbortController().signal);
    read(LANDSCAPE_LEFT);
    const faceUp = tilt.until(isFaceUp);
    expect(await outcome(faceUp)).toBe("waiting");
    read({ beta: 0, gamma: 0 });
    expect(await outcome(faceUp)).toBe("matched");
  });

  test("ignores the empty reading sent by devices without a sensor", async () => {
    const tilt = trackTilt(new AbortController().signal);
    read({});
    expect(tilt.latest()).toBeNull();
    expect(await outcome(tilt.until(() => true))).toBe("waiting");
  });

  test("stops listening once the round ends", () => {
    const round = new AbortController();
    const tilt = trackTilt(round.signal);
    round.abort();
    read(LANDSCAPE_LEFT);
    expect(tilt.latest()).toBeNull();
  });
});
