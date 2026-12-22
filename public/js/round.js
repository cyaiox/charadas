import { buttonControls, tiltControls, untilButton } from "./controls.js";
import { playCue } from "./cues.js";
import { fitText } from "./fit-text.js";
import { isOnForehead, isUpright, stageTurn, trackTilt } from "./tilt.js";
import { dealWord } from "./words.js";

const COUNTDOWN_SECONDS = 3;
const HURRY_SECONDS = 10;
const SENSOR_WAIT_MS = 1000;
const VERDICT_HOLD_MS = 450;
const TIME_UP_HOLD_MS = 1500;
const VERDICT_LABELS = { correct: "Correcto", pass: "Paso", timeUp: "¡Tiempo!" };

const byId = (id) => document.getElementById(id);
const stage = byId("stage");
const word = byId("word");
const verdictPanel = byId("verdict");
const clock = byId("clock");
const judgeBar = byId("judge-bar");
const readyBar = byId("ready-bar");
const portrait = matchMedia("(orientation: portrait)");
const touch = matchMedia("(pointer: coarse)");

const untilAborted = (signal) =>
  new Promise((resolve) => {
    if (signal.aborted) resolve();
    signal.addEventListener("abort", () => resolve());
  });

const sleep = (ms, signal) =>
  Promise.race([new Promise((resolve) => setTimeout(resolve, ms)), untilAborted(signal)]);

function explainControls(controls) {
  byId("ready").dataset.controls = controls;
  byId("use-buttons").textContent = controls === "buttons" ? "Empezar" : "Jugar con botones";
}

async function explainAvailableControls(tilt, signal) {
  explainControls(touch.matches ? "tilt" : "buttons");
  tilt.until(() => true).then(() => explainControls("tilt"));
  await sleep(SENSOR_WAIT_MS, signal);
  if (!tilt.latest()) explainControls("buttons");
}

/** Resolves with the controls the player starts with, or nothing if they leave. */
export async function chooseControls(signal) {
  const tilt = trackTilt(signal);
  explainAvailableControls(tilt, signal);
  const start = await Promise.race([
    tilt.until(isOnForehead).then(() => "tilt"),
    untilButton(readyBar, signal),
    untilAborted(signal),
  ]);
  if (!start) return undefined;
  stage.dataset.controls = start;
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

async function countDown(signal) {
  for (let left = COUNTDOWN_SECONDS; left > 0 && !signal.aborted; left--) {
    fitText(word, String(left));
    playCue("tick");
    await sleep(1000, signal);
  }
}

function runClock(seconds, signal) {
  const deadline = Date.now() + seconds * 1000;
  const bar = byId("time-left").animate(
    { transform: ["scaleX(1)", "scaleX(0)"] },
    { duration: seconds * 1000, fill: "forwards" },
  );
  return new Promise((resolve) => {
    const tick = () => {
      const left = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      clock.textContent = left;
      clock.toggleAttribute("data-hurry", left <= HURRY_SECONDS);
      if (left > 0) return;
      clearInterval(ticking);
      resolve();
    };
    const ticking = setInterval(tick, 200);
    signal.addEventListener("abort", () => {
      clearInterval(ticking);
      bar.cancel();
    });
    tick();
  });
}

function showVerdict(verdict) {
  verdictPanel.dataset.verdict = verdict;
  byId("verdict-label").textContent = VERDICT_LABELS[verdict];
  playCue(verdict);
}

function hideVerdict() {
  delete verdictPanel.dataset.verdict;
  byId("verdict-label").textContent = "";
}

async function untilNextTurn(controls, signal) {
  await sleep(VERDICT_HOLD_MS, signal);
  await controls.settled();
  return true;
}

/** Plays one timed round and resolves with every judged word; aborting ends it early. */
export async function playRound(words, controls, seconds, signal) {
  const judged = [];
  const stopped = untilAborted(signal);
  clock.textContent = seconds;
  clock.removeAttribute("data-hurry");
  await countDown(signal);
  await Promise.race([controls.settled(), stopped]);
  if (signal.aborted) return judged;
  playCue("start");
  const over = Promise.race([runClock(seconds, signal), stopped]);
  let playing = true;
  while (playing) {
    const dealt = dealWord(words);
    fitText(word, dealt);
    const verdict = await Promise.race([over, controls.verdict()]);
    if (!verdict) break;
    judged.push({ word: dealt, verdict });
    showVerdict(verdict);
    playing = await Promise.race([over, untilNextTurn(controls, signal)]);
    hideVerdict();
  }
  if (signal.aborted) return judged;
  showVerdict("timeUp");
  await sleep(TIME_UP_HOLD_MS, signal);
  hideVerdict();
  return judged;
}
