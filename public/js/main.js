import { unlockSound } from "./cues.js";
import { DECKS, wordsIn } from "./decks.js";
import { t, translatePage } from "./i18n.js";
import { chooseControls, playRound } from "./round.js";
import { setUpSettings } from "./settings-screen.js";
import { getSettings } from "./settings.js";
import { requestTiltAccess } from "./tilt.js";

const LEFT = "left";

const byId = (id) => document.getElementById(id);
const screens = document.querySelectorAll(".screen");
const themeColor = document.querySelector("meta[name=theme-color]");

let round;
let chosenCard;

function show(id) {
  for (const screen of screens) screen.hidden = screen.id !== id;
  const { backgroundColor } = getComputedStyle(byId(id));
  themeColor.content = backgroundColor;
  document.documentElement.style.backgroundColor = backgroundColor;
  window.scrollTo(0, 0);
  byId(id).focus();
}

function openReady(deck) {
  document.documentElement.style.setProperty("--deck", deck.color);
  byId("ready-image").src = `img/${deck.image}.webp`;
  byId("ready-title").textContent = t(`deck-${deck.id}`);
  byId("ready-rule").textContent = t(`rule-${deck.rule}`);
  byId("ready-seconds").textContent = getSettings().seconds;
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
  byId("score").textContent = `${score} ${t(score === 1 ? "scoreOne" : "scoreMany")}`;
  byId("score-phone").textContent = score;
  byId("results-deck").textContent = t(`deck-${deck.id}`);
  byId("no-words").hidden = judged.length > 0;
  byId("again").onclick = () => play(deck);
  show("results");
}

async function play(deck) {
  unlockSound();
  openReady(deck);
  const current = new AbortController();
  const { signal } = current;
  round = current;
  await requestTiltAccess();
  const screenLock = await navigator.wakeLock?.request("screen").catch(() => null);
  const controls = await chooseControls(signal);
  if (controls) {
    show("stage");
    const { language, seconds } = getSettings();
    const judged = await playRound(wordsIn(deck, language), controls, seconds, signal);
    if (signal.reason !== LEFT) openResults(deck, judged);
  }
  current.abort();
  screenLock?.release();
}

function deckCard(deck) {
  const card = byId("deck-card").content.cloneNode(true);
  const button = card.querySelector("button");
  button.style.setProperty("--deck", deck.color);
  button.querySelector("img").src = `img/${deck.image}.webp`;
  button.querySelector("span").dataset.t = `deck-${deck.id}`;
  button.onclick = () => {
    chosenCard = button;
    history.pushState(null, "");
    play(deck);
  };
  return card;
}

window.addEventListener("popstate", () => {
  round?.abort(LEFT);
  show("home");
  chosenCard?.focus();
});

byId("decks").append(...DECKS.map(deckCard));
byId("leave").onclick = () => history.back();
byId("change-deck").onclick = () => history.back();
byId("finish").onclick = () => round.abort();
byId("open-settings").onclick = () => byId("settings").showModal();
setUpSettings();
translatePage();
