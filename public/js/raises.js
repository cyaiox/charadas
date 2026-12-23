/** The largest number a player can say. */
export const MOST = 999_999_999;

const STEPS = [1, 5, 10];

/** Three higher numbers to say with one tap, in steps that fit the size of the current one. */
export function raisesFrom(number) {
  const unit = 10 ** Math.max(0, String(number).length - 2);
  return STEPS.map((step) => number + step * unit).filter((raise) => raise <= MOST);
}

/** Reads a typed number, whichever thousands separator it has; NaN without digits. */
export const readNumber = (text) => Number.parseInt(text.replace(/\D/g, ""), 10);
