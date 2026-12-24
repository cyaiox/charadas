import { encodeGif } from "./gif.js";
import { showDrawing } from "./sketchpad.js";
import { PAPER, PENS } from "./strokes.js";

const WIDTH = 400;
const HEADER = 84;
const HEIGHT = WIDTH + HEADER;
const MARGIN = 20;
const STAGES = 12;
const STAGE_MS = 130;
const TEXT_MS = 2000;
const DRAWING_MS = 1800;
const ENDING_MS = 3500;

const BACKGROUND = "#cdb8ff";
const INK = "#0b1647";
const PAPER_COLOR = "#ffffff";

const channels = (hex) => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));

function mixedPalette() {
  const flat = [BACKGROUND, ...PENS.map(({ color }) => color)].map(channels);
  const mixes = flat.flatMap((one, index) =>
    flat.slice(index + 1).map((other) => one.map((value, at) => Math.round((value + other[at]) / 2))),
  );
  return Array.from({ length: 64 }, (_, index) => [...flat, ...mixes][index] ?? [0, 0, 0]);
}

const PALETTE = mixedPalette();
const nearest = new Uint8Array(1 << 15).fill(255);

function paletteIndex(red, green, blue) {
  const key = ((red >> 3) << 10) | ((green >> 3) << 5) | (blue >> 3);
  if (nearest[key] === 255) {
    const away = ([r, g, b]) => (r - red) ** 2 + (g - green) ** 2 + (b - blue) ** 2;
    nearest[key] = PALETTE.reduce((best, color, index) => (away(color) < away(PALETTE[best]) ? index : best), 0);
  }
  return nearest[key];
}

function pixelsOf(context) {
  const { data } = context.getImageData(0, 0, WIDTH, HEIGHT);
  const pixels = new Uint8Array(WIDTH * HEIGHT);
  for (let at = 0; at < pixels.length; at++) {
    pixels[at] = paletteIndex(data[at * 4], data[at * 4 + 1], data[at * 4 + 2]);
  }
  return pixels;
}

function linesOf(context, text, width) {
  const lines = [];
  for (const word of text.split(/\s+/)) {
    const longer = lines.length > 0 ? `${lines.at(-1)} ${word}` : word;
    if (lines.length > 0 && context.measureText(longer).width <= width) lines[lines.length - 1] = longer;
    else lines.push(word);
  }
  return lines;
}

function write(context, text, { middle, height, largest }) {
  const width = WIDTH - 2 * MARGIN;
  let size = largest + 2;
  let lines;
  do {
    size -= 2;
    context.font = `700 ${size}px Fredoka, sans-serif`;
    lines = linesOf(context, text, width);
  } while (size > 16 && (lines.length * size * 1.15 > height || lines.some((line) => context.measureText(line).width > width)));
  lines.forEach((line, index) => {
    context.fillText(line, WIDTH / 2, middle + (index - (lines.length - 1) / 2) * size * 1.15, width);
  });
}

async function pictureOf(strokes) {
  const sheet = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const attributes = { viewBox: `0 0 ${PAPER} ${PAPER}`, width: WIDTH, height: WIDTH, "stroke-linecap": "round", "stroke-linejoin": "round" };
  for (const [key, value] of Object.entries(attributes)) sheet.setAttribute(key, value);
  showDrawing(sheet, strokes);
  const picture = new Image();
  picture.src = `data:image/svg+xml,${encodeURIComponent(new XMLSerializer().serializeToString(sheet))}`;
  await picture.decode();
  return picture;
}

/** The part of a drawing that was ready after a share of the work, from 0 to 1. */
export function partOf(strokes, share) {
  const work = strokes.map(({ shape, points }) => (shape ? 4 : points.length / 2));
  let left = Math.ceil(share * work.reduce((sum, amount) => sum + amount, 0));
  return strokes.flatMap((stroke, index) => {
    const done = Math.min(left, work[index]);
    left -= done;
    if (done === 0) return [];
    return [stroke.shape ? stroke : { ...stroke, points: stroke.points.slice(0, done * 2) }];
  });
}

/** The pictures of a notebook in order: each text, each drawing as it was made, and the first word with the last drawing. */
export function scenesOf(pages, captionOf) {
  const scenes = pages.flatMap((page, index) => {
    const caption = captionOf(page, index);
    if (!page.drawing?.length) return [{ caption, text: page.text, milliseconds: TEXT_MS }];
    return Array.from({ length: STAGES }, (_, stage) => ({
      caption,
      drawing: partOf(page.drawing, (stage + 1) / STAGES),
      milliseconds: stage === STAGES - 1 ? DRAWING_MS : STAGE_MS,
    }));
  });
  const last = pages.findLast(({ drawing }) => drawing?.length > 0);
  return last ? [...scenes, { caption: pages[0].text, drawing: last.drawing, milliseconds: ENDING_MS }] : scenes;
}

async function paint(context, { caption, text, drawing }) {
  context.fillStyle = BACKGROUND;
  context.fillRect(0, 0, WIDTH, HEIGHT);
  context.fillStyle = INK;
  write(context, caption, { middle: HEADER / 2, height: HEADER - 16, largest: 30 });
  if (!drawing) return write(context, text, { middle: HEADER + WIDTH / 2 - HEADER / 2, height: WIDTH - HEADER, largest: 60 });
  context.fillStyle = PAPER_COLOR;
  context.fillRect(0, HEADER, WIDTH, WIDTH);
  return context.drawImage(await pictureOf(drawing), 0, HEADER);
}

/** Makes a GIF of a notebook, or nothing if it stops being wanted halfway. */
export async function gifOf(pages, captionOf, isWanted) {
  const context = Object.assign(document.createElement("canvas"), { width: WIDTH, height: HEIGHT }).getContext("2d", {
    willReadFrequently: true,
  });
  Object.assign(context, { textAlign: "center", textBaseline: "middle" });
  await document.fonts.load("700 40px Fredoka");
  const frames = [];
  for (const scene of scenesOf(pages, captionOf)) {
    await paint(context, scene);
    frames.push({ pixels: pixelsOf(context), milliseconds: scene.milliseconds });
    await new Promise((resolve) => setTimeout(resolve));
    if (!isWanted()) return undefined;
  }
  const bytes = encodeGif({ width: WIDTH, height: HEIGHT, palette: PALETTE, frames });
  return new File([bytes], "dibujo-descompuesto.gif", { type: "image/gif" });
}
