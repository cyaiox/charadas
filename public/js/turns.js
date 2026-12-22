const FIRST_TURN_SECONDS = 8;
const SHORTEST_TURN_SECONDS = 3;
const FASTER_BY_SECONDS = 0.25;

/** Seconds for the next turn; each answer makes it a little shorter. */
export const turnSeconds = (answers) =>
  Math.max(SHORTEST_TURN_SECONDS, FIRST_TURN_SECONDS - answers * FASTER_BY_SECONDS);

/** Seats players in order around the table, with one of them to start. */
export function seatPlayers(names, first) {
  const playing = [...names];
  let turn = first;
  return {
    current: () => playing[turn],
    next: () => playing[(turn + 1) % playing.length],
    left: () => [...playing],
    pass() {
      turn = (turn + 1) % playing.length;
    },
    dropCurrent() {
      playing.splice(turn, 1);
      turn %= playing.length;
    },
  };
}
