function shuffle(items) {
  const shuffled = [...items];
  for (let last = shuffled.length - 1; last > 0; last--) {
    const pick = Math.floor(Math.random() * (last + 1));
    [shuffled[last], shuffled[pick]] = [shuffled[pick], shuffled[last]];
  }
  return shuffled;
}

/** Deals a deck in random order and reshuffles once it runs out. */
export function createWordQueue(words) {
  let remaining = [];
  return {
    next() {
      if (remaining.length === 0) remaining = shuffle(words);
      return remaining.pop();
    },
  };
}
