import { playCue, unlockSound } from "./cues.js";
import { t } from "./i18n.js";
import { byId, keepScreenOn, show } from "./screens.js";
import { getSettings } from "./settings.js";
import { readStored, writeStored } from "./storage.js";
import { TOPICS } from "./topics.js";
import { seatPlayers, turnSeconds } from "./turns.js";
import { dealWord } from "./words.js";

const NAMES_KEY = "charadas-players";
const MIN_PLAYERS = 2;
const MAX_PLAYERS = 12;
const DOUBLE_TAP_MS = 400;

const nameInput = byId("culture-name");

let table;
let game;
let answers;
let turnStartedAt;
let stopTurn = () => {};

const savedNames = () => readStored(NAMES_KEY) ?? [];
const listed = (names) => new Intl.ListFormat(getSettings().language).format(names);

function setPhase(phase, title) {
  byId("culture").dataset.phase = phase;
  byId("culture-title").textContent = title;
  show("culture");
}

function nameRow(name) {
  const row = byId("name-row").content.cloneNode(true);
  const remove = row.querySelector("button");
  row.querySelector("span").textContent = name;
  remove.setAttribute("aria-label", t("removePlayer", { name }));
  remove.onclick = () => {
    saveNames(savedNames().filter((other) => other !== name));
    nameInput.focus();
  };
  return row;
}

function saveNames(names) {
  writeStored(NAMES_KEY, names);
  byId("culture-names").replaceChildren(...names.map(nameRow));
  byId("culture-add").disabled = names.length === MAX_PLAYERS;
  byId("culture-ready").disabled = names.length < MIN_PLAYERS;
}

function addTypedName() {
  const name = nameInput.value.trim();
  const names = savedNames();
  const isRepeated = names.some((other) => other.toLowerCase() === name.toLowerCase());
  byId("culture-name-error").textContent = isRepeated ? t("nameRepeated") : "";
  if (isRepeated) return false;
  if (name && names.length < MAX_PLAYERS) saveNames([...names, name]);
  nameInput.value = "";
  return true;
}

/** Asks who is playing, starting from the names of the last game. */
export function showPlayers() {
  setPhase("players", t("whoPlays"));
  byId("culture-name-error").textContent = "";
  saveNames(savedNames());
}

function startGame() {
  if (!addTypedName()) return;
  const names = savedNames();
  table = seatPlayers(names, Math.floor(Math.random() * names.length));
  showTopic();
}

function showTopic() {
  setPhase("topic", dealWord(TOPICS[getSettings().language]));
  byId("culture-starter").textContent = t("goesFirst", { name: table.current() });
}

function startTurn() {
  const name = table.current();
  for (const element of document.querySelectorAll("[data-player]")) element.textContent = name;
  byId("culture-up-next").textContent = t("upNext", { name: table.next() });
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

function startTurns() {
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

function pass() {
  if (performance.now() - turnStartedAt < DOUBLE_TAP_MS) return;
  stopTurn();
  answers++;
  table.pass();
  playCue("correct");
  startTurn();
}

function lose() {
  leaveCulture();
  playCue("timeUp");
  const name = table.current();
  table.dropCurrent();
  const left = table.left();
  if (left.length === 1) return setPhase("winner", t("winner", { name: left[0] }));
  byId("culture-left").textContent = t("stillPlaying", { names: listed(left) });
  return setPhase("over", t("out", { name }));
}

export function leaveCulture() {
  stopTurn();
  game?.abort();
}

export function setUpCulture() {
  byId("culture-form").onsubmit = (event) => {
    event.preventDefault();
    addTypedName();
    nameInput.focus();
  };
  byId("culture-ready").onclick = startGame;
  byId("culture-start").onclick = startTurns;
  byId("culture-next").onclick = pass;
  byId("culture-wrong").onclick = lose;
  byId("culture-again").onclick = startGame;
  byId("culture-players").onclick = showPlayers;
  for (const button of document.querySelectorAll("[data-topic]")) button.onclick = showTopic;
}
