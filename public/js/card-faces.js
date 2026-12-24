/** Card colors, in the order a hand shows them. */
export const COLORS = ["yellow", "pink", "green", "blue"];

/** Cards that do something, with their picture if they have one. */
export const ACTIONS = { skip: "ban", reverse: "reverse", swap: "swap", two: "", eight: "" };

const FACES = ["1", "2", "3", "4", "5", "6", "7", "9", ...Object.keys(ACTIONS)];
/** Sorts a hand by color and then by face, with the eights at the end. */
export const sortHand = (hand) => {
  const place = ({ color, face }) => (COLORS.indexOf(color) + 1 || COLORS.length + 1) * FACES.length + FACES.indexOf(face);
  return [...hand].sort((a, b) => place(a) - place(b));
};
