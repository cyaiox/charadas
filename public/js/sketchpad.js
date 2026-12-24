import { MOST_COORDINATES, MOST_STROKES, PAPER, PENS, simplify } from "./strokes.js";

const SVG = "http://www.w3.org/2000/svg";
const THIN = 12;
const WIDE = 50;

const placePoints = (shape, points) =>
  shape.setAttribute("points", points.length === 2 ? [...points, ...points] : points);

function shapeOf({ color, wide, points }) {
  const shape = document.createElementNS(SVG, "polyline");
  shape.setAttribute("stroke", PENS[color].color);
  shape.setAttribute("stroke-width", wide ? WIDE : THIN);
  placePoints(shape, points);
  return shape;
}

/** Shows a drawing on a sheet, which is an SVG of PAPER by PAPER units. */
export const showDrawing = (sheet, strokes) => sheet.replaceChildren(...strokes.map(shapeOf));

/** Lets a finger draw on a sheet until the signal aborts, with the pen in use at each stroke. */
export function openSketchpad(sheet, { signal, pen, onChange }) {
  const strokes = [];
  let current;
  sheet.replaceChildren();

  const roomLeft = () => MOST_COORDINATES - strokes.reduce((sum, { points }) => sum + points.length, 0);
  const addPoint = ({ clientX, clientY }) => {
    const { left, top, width, height } = sheet.getBoundingClientRect();
    const share = (value) => Math.round(Math.min(1, Math.max(0, value)) * PAPER);
    current.points.push(share((clientX - left) / width), share((clientY - top) / height));
  };
  const lift = () => {
    if (!current) return;
    const { shape, ...stroke } = current;
    stroke.points = simplify(stroke.points).slice(0, roomLeft());
    placePoints(shape, stroke.points);
    strokes.push(stroke);
    current = undefined;
    onChange(strokes.length);
  };
  const start = (event) => {
    if (!event.isPrimary || event.button > 0 || strokes.length === MOST_STROKES || roomLeft() === 0) return;
    lift();
    sheet.setPointerCapture(event.pointerId);
    current = { ...pen(), points: [] };
    addPoint(event);
    current.shape = shapeOf(current);
    sheet.append(current.shape);
  };
  const move = (event) => {
    if (!current || !event.isPrimary) return;
    const moves = event.getCoalescedEvents?.() ?? [];
    for (const point of moves.length > 0 ? moves : [event]) addPoint(point);
    placePoints(current.shape, current.points);
  };
  sheet.addEventListener("pointerdown", start, { signal });
  sheet.addEventListener("pointermove", move, { signal });
  for (const end of ["pointerup", "pointercancel"]) {
    sheet.addEventListener(end, (event) => event.isPrimary && lift(), { signal });
  }

  return {
    undo() {
      strokes.pop();
      sheet.lastChild?.remove();
      onChange(strokes.length);
    },
    finish() {
      lift();
      return strokes;
    },
  };
}
