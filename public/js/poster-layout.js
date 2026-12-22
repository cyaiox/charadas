export const NARROWEST = 62;
export const WIDEST = 125;
const LINE_HEIGHT = 0.86;
const ACCENT_HEADROOM = 0.13;
const ACCENTED = /[áéíóúüñ]/i;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const sum = (values) => values.reduce((total, value) => total + value, 0);

function* lineBreaks(words, count) {
  if (count === 1) {
    yield [words];
    return;
  }
  for (let end = 1; end <= words.length - count + 1; end++) {
    for (const rest of lineBreaks(words.slice(end), count - 1)) {
      yield [words.slice(0, end), ...rest];
    }
  }
}

function fitLine(words, space, maxWidth, maxHeight) {
  const widthAt = (cut) => sum(words.map((word) => word[cut])) + space[cut] * (words.length - 1);
  const narrow = widthAt("narrow");
  const wide = widthAt("wide");
  const text = words.map((word) => word.text).join(" ");
  const headroom = ACCENTED.test(text) ? ACCENT_HEADROOM : 0;
  const size = Math.min(maxHeight / (LINE_HEIGHT + headroom), maxWidth / narrow);
  const room = clamp((maxWidth / size - narrow) / (wide - narrow), 0, 1);
  return {
    text,
    size,
    headroom,
    stretch: NARROWEST + room * (WIDEST - NARROWEST),
  };
}

/** Breaks and sizes words so the smallest line is as large as possible; widths are in ems. */
export function layoutPoster(words, space, width, height) {
  let best = { smallest: 0, lines: [] };
  for (let count = 1; count <= words.length; count++) {
    for (const lineWords of lineBreaks(words, count)) {
      const lines = lineWords.map((line) => fitLine(line, space, width, height / count));
      const smallest = Math.min(...lines.map((line) => line.size));
      if (smallest > best.smallest) best = { smallest, lines };
    }
  }
  return best.lines;
}
