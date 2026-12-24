/** Width and height of a drawing, whatever the size of the screen. */
export const PAPER = 1000;

export const MOST_STROKES = 300;
export const MOST_COORDINATES = 6000;

/** Colors of the pens, in the order a drawing stores them. */
export const PENS = [
  { id: "ink", color: "#0b1647" },
  { id: "red", color: "#e02f44" },
  { id: "yellow", color: "#f5b400" },
  { id: "green", color: "#1f9d55" },
  { id: "blue", color: "#2f7bff" },
  { id: "brown", color: "#8a5230" },
];

const TOLERANCE = 2;

function distance(points, at, from, to) {
  const [x, y] = [points[at] - points[from], points[at + 1] - points[from + 1]];
  const [dx, dy] = [points[to] - points[from], points[to + 1] - points[from + 1]];
  const along = Math.min(1, Math.max(0, (x * dx + y * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - along * dx, y - along * dy);
}

/** Removes the points of a stroke that do not change its shape (Ramer–Douglas–Peucker). */
export function simplify(points) {
  const last = points.length - 2;
  const kept = new Set([0, last]);
  const pending = [[0, last]];
  while (pending.length > 0) {
    const [from, to] = pending.pop();
    let farthest = from;
    let most = TOLERANCE;
    for (let at = from + 2; at < to; at += 2) {
      const away = distance(points, at, from, to);
      if (away > most) [farthest, most] = [at, away];
    }
    if (farthest === from) continue;
    kept.add(farthest);
    pending.push([from, farthest], [farthest, to]);
  }
  return [...kept].sort((a, b) => a - b).flatMap((at) => [points[at], points[at + 1]]);
}
