import { expect, test } from "bun:test";
import { encodeGif } from "../public/js/gif.js";

const PALETTE = Array.from({ length: 64 }, (_, index) => [index, 255 - index, index * 4]);
const text = (bytes, from, length) => String.fromCharCode(...bytes.subarray(from, from + length));

function decompress(data, minimumSize) {
  const pixels = [];
  const clear = 1 << minimumSize;
  let [size, table, previous, held, bits] = [minimumSize + 1, [], undefined, 0, 0];
  const reset = () => {
    table = Array.from({ length: clear + 2 }, (_, code) => [code]);
    [size, previous] = [minimumSize + 1, undefined];
  };
  for (const byte of data) {
    held |= byte << bits;
    bits += 8;
    while (bits >= size) {
      const code = held & ((1 << size) - 1);
      held >>>= size;
      bits -= size;
      if (code === clear) reset();
      else if (code === clear + 1) return pixels;
      else {
        const entry = table[code] ?? [...previous, previous[0]];
        if (previous && table.length < 4096) table.push([...previous, entry[0]]);
        if (table.length === 1 << size && size < 12) size++;
        pixels.push(...entry);
        previous = entry;
      }
    }
  }
  throw new Error("the image has no end");
}

function decodeGif(bytes) {
  const frames = [];
  let at = 13 + 64 * 3;
  let delay;
  const blocks = () => {
    const data = [];
    while (bytes[at] !== 0) {
      data.push(...bytes.subarray(at + 1, at + 1 + bytes[at]));
      at += bytes[at] + 1;
    }
    at++;
    return data;
  };
  while (bytes[at] !== 0x3b) {
    if (bytes[at] === 0x21) {
      const isDelay = bytes[at + 1] === 0xf9;
      at += 2;
      const data = blocks();
      if (isDelay) delay = data[1] + data[2] * 256;
    } else {
      expect(bytes[at]).toBe(0x2c);
      at += 10;
      const minimumSize = bytes[at++];
      frames.push({ delay, pixels: decompress(blocks(), minimumSize) });
    }
  }
  expect(at).toBe(bytes.length - 1);
  return frames;
}

function encodeAndDecode(width, height, pictures) {
  const frames = pictures.map((pixels, index) => ({ pixels: Uint8Array.from(pixels), milliseconds: 100 * (index + 1) }));
  const bytes = encodeGif({ width, height, palette: PALETTE, frames });
  expect(text(bytes, 0, 6)).toBe("GIF89a");
  expect([bytes[6] + bytes[7] * 256, bytes[8] + bytes[9] * 256]).toEqual([width, height]);
  expect([...bytes.subarray(13, 19)]).toEqual([0, 255, 0, 1, 254, 4]);
  return decodeGif(bytes);
}

test("every frame comes back as it was, with its time", () => {
  const pictures = [Array(12).fill(0), Array.from({ length: 12 }, (_, index) => index * 5)];
  const frames = encodeAndDecode(4, 3, pictures);
  expect(frames.map(({ pixels }) => pixels)).toEqual(pictures);
  expect(frames.map(({ delay }) => delay)).toEqual([10, 20]);
});

test("a flat picture is tiny", () => {
  const bytes = encodeGif({
    width: 400,
    height: 400,
    palette: PALETTE,
    frames: [{ pixels: new Uint8Array(160_000).fill(7), milliseconds: 100 }],
  });
  expect(bytes.length).toBeLessThan(1500);
});

test("a noisy picture fills the code table more than once", () => {
  let seed = 7;
  const noise = Array.from({ length: 40_000 }, () => (seed = (seed * 16807) % 2147483647) % 64);
  expect(encodeAndDecode(200, 200, [noise])[0].pixels).toEqual(noise);
});

test("long runs of every length survive", () => {
  const runs = Array.from({ length: 200 }, (_, length) => Array(length).fill(length % 64)).flat();
  expect(encodeAndDecode(100, 199, [runs])[0].pixels).toEqual(runs);
});
