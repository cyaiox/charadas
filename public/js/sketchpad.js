import { BACKGROUND, cornersOf, gripAt, placeShape, pull } from "./shapes.js";
import { isClosed, MOST_COORDINATES, MOST_STROKES, PAPER, PENS, simplify } from "./strokes.js";

const SVG = "http://www.w3.org/2000/svg";
const THIN = 12;
const WIDE = 50;
const HANDLE = 26;

function element(name, attributes) {
  const made = document.createElementNS(SVG, name);
  for (const [key, value] of Object.entries(attributes)) made.setAttribute(key, value);
  return made;
}

const boxOf = ([x1, y1, x2, y2]) => ({
  x: Math.min(x1, x2),
  y: Math.min(y1, y2),
  width: Math.abs(x2 - x1),
  height: Math.abs(y2 - y1),
});

const FIGURES = {
  background: ({ points }) => ["rect", boxOf(points)],
  circle({ points }) {
    const { x, y, width, height } = boxOf(points);
    return ["ellipse", { cx: x + width / 2, cy: y + height / 2, rx: width / 2, ry: height / 2 }];
  },
  rectangle: ({ points }) => ["rect", boxOf(points)],
  triangle: ({ points: [x1, y1, x2, y2] }) => ["polygon", { points: [(x1 + x2) / 2, y1, x2, y2, x1, y2] }],
};

const line = ({ points }) => ["polyline", { points: points.length === 2 ? [...points, ...points] : points }];

function figure(stroke) {
  const { shape, color, fill, wide } = stroke;
  const [name, place] = (FIGURES[shape] ?? line)(stroke);
  return element(name, {
    ...place,
    stroke: shape === BACKGROUND.shape ? "none" : PENS[color].color,
    "stroke-width": wide ? WIDE : THIN,
    fill: PENS[fill]?.color ?? "none",
  });
}

function frame(points) {
  const group = element("g", { class: "frame" });
  const corners = cornersOf(points);
  const [first, , , last] = corners;
  group.append(
    element("rect", boxOf([first.x, first.y, last.x, last.y])),
    ...corners.map(({ x, y }) => element("circle", { cx: x, cy: y, r: HANDLE })),
  );
  return group;
}

/** Shows a drawing on a sheet, which is an SVG of PAPER by PAPER units. */
export const showDrawing = (sheet, strokes) => sheet.replaceChildren(...strokes.map(figure));

/** Lets a finger draw, fill, or move and stretch shapes on a sheet until the signal aborts. */
export function openSketchpad(sheet, { signal, pen, onChange }) {
  const history = [];
  let strokes = [];
  let tool = "pencil";
  let selected = -1;
  let gesture;

  const show = (shown = strokes) => {
    showDrawing(sheet, shown);
    if (selected >= 0) sheet.append(frame(shown[selected].points));
  };
  const changed = () => {
    show();
    onChange({ tool, isEmpty: strokes.length === 0, canUndo: history.length > 0 });
  };
  const keep = (next) => {
    history.push(strokes);
    strokes = next;
  };
  const alter = (target, change) =>
    strokes.map((stroke, index) => (index === target ? { ...stroke, ...change } : stroke));
  const roomLeft = () => MOST_COORDINATES - strokes.reduce((sum, { points }) => sum + points.length, 0);
  const isFull = () => strokes.length === MOST_STROKES || roomLeft() < BACKGROUND.points.length;
  const findLast = (test) => strokes.findLastIndex((stroke, index) => stroke.shape !== BACKGROUND.shape && test(stroke, index));
  const place = ({ clientX, clientY }) => {
    const { left, top, width, height } = sheet.getBoundingClientRect();
    const share = (value) => Math.round(Math.min(1, Math.max(0, value)) * PAPER);
    return [share((clientX - left) / width), share((clientY - top) / height)];
  };

  const drawLine = (event) => {
    const stroke = { ...pen(), points: place(event) };
    let shape = figure(stroke);
    sheet.append(shape);
    return {
      move(moves) {
        stroke.points.push(...moves.flatMap(place));
        const next = figure(stroke);
        shape.replaceWith(next);
        shape = next;
      },
      end: () => keep([...strokes, { ...stroke, points: simplify(stroke.points).slice(0, roomLeft()) }]),
    };
  };
  const fillInside = (event) => {
    const point = sheet.createSVGPoint();
    [point.x, point.y] = place(event);
    const { color } = pen();
    const target = findLast(
      ({ shape, points }, index) => (shape || isClosed(points)) && sheet.children[index].isPointInFill(point),
    );
    if (target >= 0) return keep(alter(target, { fill: color }));
    const others = strokes.filter(({ shape }) => shape !== BACKGROUND.shape);
    return keep([{ ...BACKGROUND, color, fill: color }, ...others]);
  };
  const holdShape = (event) => {
    const [x, y] = place(event);
    const isHeld = ({ shape, points }) => shape && gripAt(points, x, y);
    if (selected < 0 || !isHeld(strokes[selected])) selected = findLast(isHeld);
    changed();
    if (selected < 0) return undefined;
    const { points } = strokes[selected];
    const grip = gripAt(points, x, y);
    let moved;
    return {
      move(moves) {
        const [toX, toY] = place(moves.at(-1));
        moved = alter(selected, { points: pull(points, grip, toX - x, toY - y) });
        show(moved);
      },
      end: () => moved && keep(moved),
    };
  };
  const TOOLS = { pencil: drawLine, bucket: fillInside, shapes: holdShape };

  const lift = () => {
    gesture?.end();
    gesture = undefined;
    changed();
  };
  const start = (event) => {
    if (!event.isPrimary || event.button > 0 || (tool !== "shapes" && isFull())) return;
    lift();
    sheet.setPointerCapture(event.pointerId);
    gesture = TOOLS[tool](event);
  };
  const move = (event) => {
    if (!gesture || !event.isPrimary) return;
    const moves = event.getCoalescedEvents?.() ?? [];
    gesture.move(moves.length > 0 ? moves : [event]);
  };
  sheet.addEventListener("pointerdown", start, { signal });
  sheet.addEventListener("pointermove", move, { signal });
  for (const end of ["pointerup", "pointercancel"]) {
    sheet.addEventListener(end, (event) => event.isPrimary && lift(), { signal });
  }
  changed();

  return {
    use(name) {
      tool = name;
      selected = -1;
      changed();
    },
    addShape(id) {
      tool = "shapes";
      if (!isFull()) {
        keep([...strokes, { ...pen(), ...placeShape(id, strokes.filter(({ shape }) => shape).length) }]);
        selected = strokes.length - 1;
      }
      changed();
    },
    repaint() {
      if (selected >= 0) keep(alter(selected, pen()));
      changed();
    },
    undo() {
      strokes = history.pop() ?? [];
      selected = -1;
      changed();
    },
    finish() {
      lift();
      selected = -1;
      show();
      return strokes;
    },
  };
}
