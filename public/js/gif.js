const COLOR_BITS = 6;
const CLEAR = 1 << COLOR_BITS;
const END = CLEAR + 1;
const MOST_CODES = 4096;
const BLOCK = 255;

const pair = (number) => [number & 255, number >> 8];

function compress(pixels) {
  const bytes = [];
  const table = new Uint16Array(MOST_CODES << COLOR_BITS);
  let next = END + 1;
  let size = COLOR_BITS + 1;
  let held = 0;
  let bits = 0;
  const emit = (code) => {
    held |= code << bits;
    bits += size;
    while (bits >= 8) {
      bytes.push(held & 255);
      held >>>= 8;
      bits -= 8;
    }
  };
  emit(CLEAR);
  let prefix = pixels[0];
  for (let at = 1; at < pixels.length; at++) {
    const key = (prefix << COLOR_BITS) | pixels[at];
    if (table[key]) {
      prefix = table[key];
      continue;
    }
    emit(prefix);
    if (next === MOST_CODES) {
      emit(CLEAR);
      table.fill(0);
      next = END + 1;
      size = COLOR_BITS + 1;
    } else {
      if (next === 1 << size) size++;
      table[key] = next++;
    }
    prefix = pixels[at];
  }
  emit(prefix);
  emit(END);
  if (bits > 0) bytes.push(held & 255);
  return bytes;
}

function inBlocks(bytes) {
  const blocks = [];
  for (let at = 0; at < bytes.length; at += BLOCK) {
    const block = bytes.slice(at, at + BLOCK);
    blocks.push(block.length, ...block);
  }
  return [...blocks, 0];
}

/** Makes an animated GIF that repeats, from pictures whose pixels are positions in a palette of 64 colors. */
export function encodeGif({ width, height, palette, frames }) {
  const letters = (text) => [...text].map((letter) => letter.charCodeAt(0));
  const parts = [
    [...letters("GIF89a"), ...pair(width), ...pair(height), 0x80 | (COLOR_BITS - 1), 0, 0, ...palette.flat()],
    [0x21, 0xff, 11, ...letters("NETSCAPE2.0"), 3, 1, 0, 0, 0],
  ];
  for (const { pixels, milliseconds } of frames) {
    parts.push(
      [0x21, 0xf9, 4, 0, ...pair(Math.round(milliseconds / 10)), 0, 0],
      [0x2c, 0, 0, 0, 0, ...pair(width), ...pair(height), 0, COLOR_BITS],
      inBlocks(compress(pixels)),
    );
  }
  parts.push([0x3b]);
  return Uint8Array.from(parts.flat());
}
