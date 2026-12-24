import { PAPER } from "./strokes.js";

/** The shapes to choose from, with their size when they appear. */
export const SHAPES = {
  circle: { shape: "circle", width: 360, height: 360 },
  square: { shape: "rectangle", width: 340, height: 340 },
  rectangle: { shape: "rectangle", width: 520, height: 260 },
  triangle: { shape: "triangle", width: 380, height: 340 },
};

/** A sheet of color behind the whole drawing. */
export const BACKGROUND = { shape: "background", points: [0, 0, PAPER, PAPER] };

const STEP = 45;
const STEPS = 3;
const MARGIN = 50;
const REACH = 65;
const EDGE = 30;

const EVERYTHING = [0, 1, 2, 3];
const CORNERS = [
  [0, 1],
  [2, 1],
  [0, 3],
  [2, 3],
];

/** A new shape near the middle of the paper, a little away from the one before. */
export function placeShape(id, count) {
  const { shape, width, height } = SHAPES[id];
  const center = PAPER / 2 + ((count % STEPS) - 1) * STEP;
  return {
    shape,
    points: [center - width / 2, center - height / 2, center + width / 2, center + height / 2],
  };
}

function outside(points, index) {
  const opposite = (index + 2) % 4;
  const isLower = points[index] === points[opposite] ? index < opposite : points[index] < points[opposite];
  return Math.min(PAPER - EDGE, Math.max(EDGE, points[index] + (isLower ? -MARGIN : MARGIN)));
}

/** Where a finger can stretch a shape, and which of its coordinates each corner moves. */
export const cornersOf = (points) =>
  CORNERS.map((grip) => ({ grip, x: outside(points, grip[0]), y: outside(points, grip[1]) }));

/** The coordinates that a finger at x, y would move: a corner, the whole shape, or nothing. */
export function gripAt(points, x, y) {
  const away = (corner) => Math.hypot(corner.x - x, corner.y - y);
  const [nearest] = cornersOf(points).sort((a, b) => away(a) - away(b));
  if (away(nearest) < REACH) return nearest.grip;
  const isWithin = (value, a, b) => value > Math.min(a, b) - MARGIN && value < Math.max(a, b) + MARGIN;
  return isWithin(x, points[0], points[2]) && isWithin(y, points[1], points[3]) ? EVERYTHING : undefined;
}

/** Moves the coordinates under a finger, as far as the paper allows. */
export function pull(points, grip, dx, dy) {
  const limited = (side, distance) => {
    const moving = grip.filter((index) => index % 2 === side).map((index) => points[index]);
    return Math.min(PAPER - Math.max(...moving), Math.max(-Math.min(...moving), distance));
  };
  const steps = [limited(0, dx), limited(1, dy)];
  return points.map((value, index) => (grip.includes(index) ? value + steps[index % 2] : value));
}
