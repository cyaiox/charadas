import { playCue, unlockSound } from "./cues.js";
import { t } from "./i18n.js";
import { byId, keepScreenOn, show } from "./screens.js";
import { getSettings } from "./settings.js";
import { TOPICS, turnSeconds } from "./topics.js";
import { dealWord } from "./words.js";

const DOUBLE_TAP_MS = 400;

let game;
let answers;
let turnStartedAt;
let stopTurn = () => {};

function setPhase(phase, title) {
  byId("culture").dataset.phase = phase;
  byId("culture-title").textContent = title;
  show("culture");
}

function startTurn() {
  turnStartedAt = performance.now();
  const clock = byId("culture-time").animate(
    { transform: ["scaleX(1)", "scaleX(0)"] },
    { duration: turnSeconds(answers) * 1000, fill: "forwards" },
  );
  const ticking = setInterval(() => playCue("tick"), 1000);
  clock.onfinish = lose;
  stopTurn = () => {
    clock.cancel();
    clearInterval(ticking);
  };
}

function start() {
  unlockSound();
  game = new AbortController();
  keepScreenOn(game.signal);
  answers = 0;
  const topic = byId("culture-title").textContent;
  byId("culture-facing").textContent = topic;
  setPhase("turns", topic);
  byId("culture-next").focus();
  startTurn();
}

function next() {
  if (performance.now() - turnStartedAt < DOUBLE_TAP_MS) return;
  stopTurn();
  answers++;
  playCue("correct");
  startTurn();
}

function lose() {
  leaveCulture();
  playCue("timeUp");
  byId("culture-score").textContent = t(answers === 1 ? "answersOne" : "answersMany", { count: answers });
  setPhase("over", t("youLost"));
}

/** Shows a topic this phone has not seen yet. */
export const showTopic = () => setPhase("topic", dealWord(TOPICS[getSettings().language]));

export function leaveCulture() {
  stopTurn();
  game?.abort();
}

export function setUpCulture() {
  byId("culture-start").onclick = start;
  byId("culture-next").onclick = next;
  byId("culture-wrong").onclick = lose;
  for (const button of document.querySelectorAll("[data-topic]")) button.onclick = showTopic;
}
