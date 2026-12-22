import { buttonControls, tiltControls, untilButton } from "./controls.js";
import { playCue } from "./cues.js";
import { setPoster } from "./poster-text.js";
import { isOnForehead, isUpright, stageTurn, trackTilt } from "./tilt.js";
import { dealWord } from "./words.js";

const COUNTDOWN_SECONDS = 3;
const HURRY_SECONDS = 10;
const VERDICT_HOLD_MS = 450;
const TIME_UP_HOLD_MS = 1500;
const VERDICT_LABELS = { correct: "Correcto", pass: "Paso" };

const stage = document.getElementById("stage");
const wordPoster = document.getElementById("word");
const verdictPoster = document.getElementById("verdict");
const clock = document.getElementById("clock");
const judgeBar = document.getElementById("judge-bar");
const readyBar = document.getElementById("ready-bar");
const portrait = matchMedia("(orientation: portrait)");

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Resolves with the controls the player starts with, or null if they go back. */
export async function chooseControls(signal) {
  const tilt = trackTilt(signal);
  const start = await Promise.race([
    tilt.until(isOnForehead).then(() => "tilt"),
    untilButton(readyBar, signal),
  ]);
  if (start === "back") return null;
  judgeBar.hidden = start === "tilt";
  if (start === "buttons") return buttonControls(judgeBar, signal);
  keepStageLevel(tilt, signal);
  return tiltControls(tilt);
}

function keepStageLevel(tilt, signal) {
  const level = () => {
    const up = tilt.latest();
    if (isUpright(up)) stage.dataset.turn = stageTurn(up, portrait.matches);
  };
  level();
  tilt.watch(level);
  portrait.addEventListener("change", level, { signal });
  signal.addEventListener("abort", () => delete stage.dataset.turn);
}

async function countDown() {
  for (let left = COUNTDOWN_SECONDS; left > 0; left--) {
    setPoster(wordPoster, String(left));
    playCue("tick");
    await sleep(1000);
  }
}

function runClock(seconds) {
  const deadline = Date.now() + seconds * 1000;
  return new Promise((resolve) => {
    const tick = () => {
      const left = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      clock.textContent = left;
      clock.classList.toggle("hurry", left <= HURRY_SECONDS);
      if (left > 0) return;
      clearInterval(ticking);
      resolve();
    };
    const ticking = setInterval(tick, 200);
    tick();
  });
}

function showVerdict(verdict) {
  verdictPoster.hidden = false;
  verdictPoster.dataset.verdict = verdict;
  setPoster(verdictPoster, VERDICT_LABELS[verdict]);
  playCue(verdict);
}

async function untilNextTurn(controls) {
  await sleep(VERDICT_HOLD_MS);
  await controls.settled();
  return true;
}

/** Plays one timed round and resolves with every judged word. */
export async function playRound(words, controls, seconds) {
  const judged = [];
  clock.textContent = seconds;
  clock.classList.remove("hurry");
  await countDown();
  await controls.settled();
  playCue("start");
  const timeUp = runClock(seconds);
  let playing = true;
  while (playing) {
    const word = dealWord(words);
    setPoster(wordPoster, word);
    const verdict = await Promise.race([timeUp, controls.verdict()]);
    if (!verdict) break;
    judged.push({ word, verdict });
    showVerdict(verdict);
    playing = await Promise.race([timeUp, untilNextTurn(controls)]);
    verdictPoster.hidden = true;
  }
  setPoster(wordPoster, "¡Tiempo!");
  playCue("timeUp");
  await sleep(TIME_UP_HOLD_MS);
  return judged;
}
