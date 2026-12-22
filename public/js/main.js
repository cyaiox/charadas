import { unlockSound } from "./cues.js";
import { DECKS } from "./decks.js";
import { setPoster } from "./poster-text.js";
import { chooseControls, playRound } from "./round.js";
import { setUpSettings } from "./settings-screen.js";
import { getSettings } from "./settings.js";
import { requestTiltAccess } from "./tilt.js";
import { createWordQueue } from "./words.js";

const byId = (id) => document.getElementById(id);
const screens = document.querySelectorAll(".screen");
const queues = new Map(DECKS.map((deck) => [deck, createWordQueue(deck.words)]));

function show(id) {
  for (const screen of screens) screen.hidden = screen.id !== id;
  window.scrollTo(0, 0);
  byId(id).focus();
}

function openReady(deck) {
  document.documentElement.style.setProperty("--slice", DECKS.indexOf(deck) / (DECKS.length - 1));
  byId("ready-deck").textContent = deck.name;
  byId("ready-rule").textContent = deck.rule;
  byId("stage-deck").textContent = deck.name;
  show("ready");
}

function fillWords(verdict, judged) {
  const words = judged.filter((entry) => entry.verdict === verdict);
  byId(`${verdict}-words`).replaceChildren(
    ...words.map(({ word }) => Object.assign(document.createElement("li"), { textContent: word })),
  );
  byId(`${verdict}-section`).hidden = words.length === 0;
  return words.length;
}

function openResults(deck, judged) {
  const score = fillWords("correct", judged);
  fillWords("pass", judged);
  byId("again").onclick = () => play(deck);
  show("results");
  setPoster(byId("score"), score === 1 ? "1 correcta" : `${score} correctas`);
}

async function play(deck) {
  unlockSound();
  openReady(deck);
  await requestTiltAccess();
  const screenLock = await navigator.wakeLock?.request("screen").catch(() => null);
  const round = new AbortController();
  const controls = await chooseControls(round.signal);
  if (controls) {
    show("stage");
    openResults(deck, await playRound(queues.get(deck), controls, getSettings().seconds));
  } else {
    show("home");
  }
  round.abort();
  screenLock?.release();
}

function deckButton(deck) {
  const button = document.createElement("button");
  button.className = "deck poster";
  button.onclick = () => play(deck);
  setPoster(button, deck.name);
  const item = document.createElement("li");
  item.append(button);
  return item;
}

await document.fonts.load("900 100px Archivo");
setPoster(byId("title"), "Charadas");
setPoster(byId("settings-title"), "Ajustes");
setPoster(byId("ready-title"), "Ponte el teléfono en la frente");
byId("decks").append(...DECKS.map(deckButton));
byId("change-deck").onclick = () => show("home");
byId("open-settings").onclick = () => show("settings");
byId("close-settings").onclick = () => show("home");
setUpSettings();
