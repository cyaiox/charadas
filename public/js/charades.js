import { unlockSound } from "./cues.js";
import { DECKS, wordsIn } from "./decks.js";
import { t } from "./i18n.js";
import { chooseControls, playRound } from "./round.js";
import { byId, keepScreenOn, show } from "./screens.js";
import { getSettings } from "./settings.js";
import { requestTiltAccess } from "./tilt.js";

const LEFT = "left";

let round;
let chosenCard;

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
  keepScreenOn(signal);
  const controls = await chooseControls(signal);
  if (controls) {
    show("stage");
    const { language, seconds } = getSettings();
    const judged = await playRound(wordsIn(deck, language), controls, seconds, signal);
    if (signal.reason !== LEFT) openResults(deck, judged);
  }
  current.abort();
}

function deckCard(deck) {
  const card = byId("deck-card").content.cloneNode(true);
  const button = card.querySelector("button");
  button.style.setProperty("--deck", deck.color);
  button.querySelector("img").src = `img/${deck.image}.webp`;
  button.querySelector("span").dataset.t = `deck-${deck.id}`;
  button.onclick = () => {
    chosenCard = button;
    history.pushState({ screen: "play" }, "");
    play(deck);
  };
  return card;
}

export function showDecks() {
  show("charades");
  chosenCard?.focus();
}

/** Stops the round in progress without showing its results. */
export const leaveCharades = () => round?.abort(LEFT);

export function setUpCharades() {
  byId("decks").append(...DECKS.map(deckCard));
  byId("finish").onclick = () => round.abort();
}
