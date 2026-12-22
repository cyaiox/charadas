import { isFaceDown, isFaceUp, isUpright } from "./tilt.js";

/** Resolves with the value of the first button clicked inside the container. */
export function untilButton(container, signal) {
  return new Promise((resolve) => {
    const onClick = (event) => {
      const button = event.target.closest("button");
      if (!button) return;
      container.removeEventListener("click", onClick);
      resolve(button.value);
    };
    container.addEventListener("click", onClick, { signal });
  });
}

export const tiltControls = (tilt) => ({
  settled: () => tilt.until(isUpright),
  async verdict() {
    const up = await tilt.until((pose) => isFaceDown(pose) || isFaceUp(pose));
    return isFaceDown(up) ? "correct" : "pass";
  },
});

export const buttonControls = (judgeBar, signal) => ({
  settled: async () => {},
  verdict: () => untilButton(judgeBar, signal),
});
