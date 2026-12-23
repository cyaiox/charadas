/** Shows a countdown until the signal aborts, and returns a function that sets the time left. */
export function runClock(element, signal, onSecond) {
  let endsAt = 0;
  let shown;
  const tick = () => {
    const left = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
    if (left === shown) return;
    const isRunning = shown !== undefined;
    shown = left;
    element.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
    if (isRunning) onSecond(left);
  };
  const ticking = setInterval(tick, 200);
  signal.addEventListener("abort", () => clearInterval(ticking));
  return (milliseconds) => {
    endsAt = Date.now() + milliseconds;
    tick();
  };
}
