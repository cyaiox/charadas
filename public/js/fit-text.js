const SMALLEST_PX = 16;
const PRECISION_PX = 1;

function fit(box) {
  const text = box.firstElementChild;
  const fitsAt = (size) => {
    text.style.fontSize = `${size}px`;
    return text.scrollWidth <= box.clientWidth && text.offsetHeight <= box.clientHeight;
  };
  let fits = SMALLEST_PX;
  let tooBig = Math.max(SMALLEST_PX, box.clientHeight) + PRECISION_PX;
  while (tooBig - fits > PRECISION_PX) {
    const middle = (fits + tooBig) / 2;
    if (fitsAt(middle)) fits = middle;
    else tooBig = middle;
  }
  text.style.fontSize = `${fits}px`;
}

const resizes = new ResizeObserver((entries) => {
  for (const { target } of entries) fit(target);
});

/** Shows text at the largest size that fits its box, now and on every resize. */
export function fitText(box, text) {
  box.replaceChildren(Object.assign(document.createElement("span"), { textContent: text }));
  fit(box);
  resizes.observe(box);
}
