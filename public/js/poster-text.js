import { NARROWEST, WIDEST, layoutPoster } from "./poster-layout.js";

const PROBE_SIZE = 100;

const probe = document.createElement("span");
probe.className = "poster-probe";
probe.setAttribute("aria-hidden", "true");
probe.style.fontSize = `${PROBE_SIZE}px`;
document.body.append(probe);

function widthInEms(text, stretch) {
  probe.textContent = text;
  probe.style.fontStretch = `${stretch}%`;
  return probe.getBoundingClientRect().width / PROBE_SIZE;
}

const measure = (text) => ({
  text,
  narrow: widthInEms(text, NARROWEST),
  wide: widthInEms(text, WIDEST),
});

function renderLine({ text, size, headroom, stretch }) {
  const line = document.createElement("span");
  line.className = "poster-line";
  line.textContent = `${text} `;
  line.style.fontSize = `${size}px`;
  line.style.fontStretch = `${stretch}%`;
  line.style.paddingTop = `${headroom}em`;
  return line;
}

function trimToWidth(line, width) {
  if (line.scrollWidth <= width) return;
  line.style.fontSize = `${(parseFloat(line.style.fontSize) * width) / line.scrollWidth}px`;
}

function render(element) {
  const words = element.dataset.poster.split(" ").map(measure);
  const lines = layoutPoster(words, measure("\u00a0"), element.clientWidth, element.clientHeight);
  element.replaceChildren(...lines.map(renderLine));
  for (const line of element.children) trimToWidth(line, element.clientWidth);
}

const resizes = new ResizeObserver((entries) => {
  for (const { target } of entries) render(target);
});

/** Fills the element with text set as large as its box allows, now and on every resize. */
export function setPoster(element, text) {
  element.dataset.poster = text;
  render(element);
  resizes.observe(element);
}
