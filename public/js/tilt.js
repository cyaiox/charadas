const JUDGE_TILT = 0.65;
const UPRIGHT_TILT = 0.35;

const radians = (degrees) => (degrees * Math.PI) / 180;

/** World "up" expressed in the phone's own axes: x right, y top, z out of the screen. */
export function gravityUp({ beta, gamma }) {
  const pitch = radians(beta);
  const roll = radians(gamma);
  return {
    x: -Math.cos(pitch) * Math.sin(roll),
    y: Math.sin(pitch),
    z: Math.cos(pitch) * Math.cos(roll),
  };
}

const isSideways = (up) => Math.abs(up.x) > Math.abs(up.y);

export const isFaceDown = (up) => up.z < -JUDGE_TILT;
export const isFaceUp = (up) => up.z > JUDGE_TILT;
export const isUpright = (up) => Math.abs(up.z) < UPRIGHT_TILT;
export const isOnForehead = (up) => isUpright(up) && isSideways(up);

/** Degrees the stage must turn to read level on a sideways phone. */
export function stageTurn(up, isPagePortrait) {
  if (!isPagePortrait || !isSideways(up)) return 0;
  return up.x > 0 ? 90 : -90;
}

/** Asks iOS for motion access; must run inside a tap. */
export async function requestTiltAccess() {
  await globalThis.DeviceOrientationEvent?.requestPermission?.().catch(() => {});
}

/** Follows the phone's tilt until the signal aborts. */
export function trackTilt(signal) {
  const watchers = new Set();
  let latest = null;

  const onReading = (reading) => {
    if (reading.beta === null || reading.gamma === null) return;
    latest = gravityUp(reading);
    for (const watcher of watchers) watcher(latest);
  };
  window.addEventListener("deviceorientation", onReading, { signal });

  return {
    latest: () => latest,
    watch: (watcher) => watchers.add(watcher),
    /** Resolves with the current tilt if it matches, or the first later one that does. */
    until(matches) {
      if (latest && matches(latest)) return Promise.resolve(latest);
      return new Promise((resolve) => {
        const watcher = (up) => {
          if (!matches(up)) return;
          watchers.delete(watcher);
          resolve(up);
        };
        watchers.add(watcher);
      });
    },
  };
}
