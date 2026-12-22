const screens = document.querySelectorAll(".screen");
const themeColor = document.querySelector("meta[name=theme-color]");

export const byId = (id) => document.getElementById(id);

/** Shows one screen, matches the browser's colors to it, and moves focus there. */
export function show(id) {
  for (const screen of screens) screen.hidden = screen.id !== id;
  const { backgroundColor } = getComputedStyle(byId(id));
  themeColor.content = backgroundColor;
  document.documentElement.style.backgroundColor = backgroundColor;
  window.scrollTo(0, 0);
  byId(id).focus();
}

/** Keeps the phone's screen on until the signal aborts. */
export function keepScreenOn(signal) {
  let lock;
  const hold = async () => {
    if (document.visibilityState !== "visible") return;
    lock = await navigator.wakeLock?.request("screen").catch(() => null);
    if (signal.aborted) lock?.release();
  };
  document.addEventListener("visibilitychange", hold, { signal });
  signal.addEventListener("abort", () => lock?.release());
  hold();
}
