import { runClock } from "./clock.js";
import { DECKS, wordsIn } from "./decks.js";
import { vibrate } from "./haptics.js";
import { t } from "./i18n.js";
import { byId } from "./screens.js";
import { getSettings } from "./settings.js";
import { openSketchpad, showDrawing } from "./sketchpad.js";
import { PENS } from "./strokes.js";
import { pickEnoughWords, rememberWord } from "./words.js";

const WORDS_OFFERED = 36;
const EASY_TO_DRAW = ["animals", "food", "objects", "jobs", "sports", "mime"];
const MOST_NAMES = 3;
const RETRY_MS = 2000;

const sheet = byId("sheet");
const guess = byId("guess-input");
const pens = byId("pens");

let setClock;
let pad;
let shown;

function deal() {
  const { language } = getSettings();
  const chosen = DECKS.find(({ id }) => id === byId("room-deck").value);
  const decks = chosen ? [chosen] : DECKS.filter(({ id }) => EASY_TO_DRAW.includes(id));
  const words = new Set(decks.flatMap((deck) => wordsIn(deck, language)));
  return { words: pickEnoughWords([...words], WORDS_OFFERED) };
}

const pen = () => ({
  color: Number(pens.elements.pen.value),
  wide: pens.elements.wide.checked,
});

function drawTools({ tool, isEmpty, canUndo }) {
  byId("swap-word").hidden = !isEmpty || !shown.maySwap;
  byId("undo").disabled = !canUndo;
  byId("page-done").disabled = isEmpty;
  for (const name of ["pencil", "bucket"]) byId(name).ariaPressed = tool === name;
}

/** Sends the page, and keeps trying without a connection until the page changes. */
async function hand(send, signal) {
  const button = byId("page-done");
  if (shown.done || button.dataset.sending) return;
  const action =
    shown.phase === "draw" ? { type: "draw", drawing: pad.finish() } : { type: "guess", text: guess.value };
  button.dataset.sending = true;
  button.disabled = true;
  while (!signal.aborted && !(await send(action))) await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
  delete button.dataset.sending;
}

function openPage({ detail, phase, playing }, signal, send) {
  const page = new AbortController();
  signal.addEventListener("abort", () => page.abort());
  shown = { phase, page, done: detail.done || !playing, maySwap: detail.maySwap };
  setClock = runClock(byId("day-clock"), signal, (left) => {
    if (left === 0) hand(send, signal);
  });
  byId("guess-form").reset();
  guess.placeholder = t("yourGuess");
  pens.reset();
  byId("page-done").disabled = false;
  if (phase === "draw" && !shown.done) {
    pad = openSketchpad(sheet, { signal: page.signal, pen, onChange: drawTools });
  }
  for (const name of ["pencil", "bucket"]) byId(name).onclick = () => pad.use(name);
  for (const button of byId("shapes").children) button.onclick = () => pad.addShape(button.value);
  pens.onchange = () => pad.repaint();
  byId("undo").onclick = () => pad.undo();
  byId("swap-word").onclick = () => send({ type: "swap" });
  byId("page-done").onclick = () => phase === "draw" && hand(send, signal);
  byId("guess-form").onsubmit = (event) => {
    event.preventDefault();
    guess.blur();
    hand(send, signal);
  };
  if (!shown.done) vibrate("turn");
}

function captionOf({ player, text, drawing }, index, nameOf) {
  if (index === 0) return t("albumWord");
  const name = nameOf(player);
  if (index % 2 === 1) return t(drawing.length > 0 ? "albumDrew" : "albumBlank", { name });
  return t(text ? "albumSaw" : "albumSilent", { name });
}

function albumPage(page, index, nameOf) {
  const item = byId("album-page").content.cloneNode(true);
  const [caption, text, understood] = item.querySelectorAll("p");
  const picture = item.querySelector("svg");
  caption.textContent = captionOf(page, index, nameOf);
  text.textContent = page.text;
  understood.textContent = t("understoodBadge");
  understood.hidden = !page.understood;
  if (page.drawing?.length > 0) {
    showDrawing(picture, page.drawing);
    picture.setAttribute("aria-label", caption.textContent);
  } else picture.remove();
  return item;
}

function drawAlbum({ number, pages }, { nameOf }) {
  if (shown.album === number) return;
  shown = { album: number };
  rememberWord(pages[0].text);
  byId("album").replaceChildren(...pages.map((page, index) => albumPage(page, index, nameOf)));
  scrollTo(0, 0);
}

function drawPage({ detail, phase, playing }) {
  setClock(detail.millisLeft);
  const isOpen = playing && !detail.done;
  if (!isOpen) shown.page.abort();
  Object.assign(shown, { done: !isOpen, maySwap: detail.maySwap });
  byId("sheet-frame").hidden = !playing;
  pens.hidden = !isOpen || phase !== "draw";
  byId("guess-form").hidden = !isOpen || phase !== "guess";
  byId("page-done").hidden = !isOpen;
  if (!isOpen || phase === "guess") {
    showDrawing(sheet, detail.drawing ?? []);
    byId("swap-word").hidden = true;
  } else byId("swap-word").hidden = !detail.maySwap || sheet.childElementCount > 0;
  sheet.setAttribute("aria-label", t(phase === "draw" ? "yourDrawing" : "someonesDrawing"));
}

function waitingStatus({ detail: { done, waiting }, playing }, { listed }) {
  if (playing && !done) return "";
  if (waiting.length > MOST_NAMES) return t("waitingForMany", { count: waiting.length });
  return waiting.length > 0 ? t("waitingFor", { names: listed(waiting) }) : "";
}

/** Words that change as people draw them and guess the drawings, as a room shows them. */
export const drawings = {
  image: "palette",
  minPlayers: 2,
  usesDeck: true,
  hostStep: { album: "next" },
  deal,
  heading({ detail, phase, playing }, { nameOf }) {
    if (phase === "album") return t("notebookOf", { name: nameOf(detail.album.pages[1].player) });
    if (phase === "result") return t(detail.understood === detail.drawn ? "telepathy" : "drawingsOver");
    if (!playing) return t("drawings");
    return phase === "draw" ? t("drawThis", { word: detail.word }) : t("whatIsThis");
  },
  note: () => "",
  status(view, names) {
    if (view.phase === "album") return names.isHost ? "" : t("waitForNext", { host: names.host });
    return waitingStatus(view, names);
  },
  enterPhase(view, signal, send) {
    if (["draw", "guess"].includes(view.phase)) openPage(view, signal, send);
    else shown = {};
  },
  render(view, names) {
    const { detail, phase } = view;
    if (phase === "result") return;
    const [number, total] = phase === "album" ? [detail.album.number, detail.album.total] : [detail.step, detail.steps];
    byId("progress").textContent = t("progress", { number, total });
    if (phase === "album") drawAlbum(detail.album, names);
    else drawPage(view);
  },
  result: ({ detail }) => ({
    lead: t(detail.understood === 1 ? "understoodOne" : "understoodMany", { count: detail.understood, total: detail.drawn }),
    note: t("understoodHelp"),
  }),
  playerDetail: () => "",
};

/** Puts one swatch for each pen, with the first one chosen. */
export function setUpPens() {
  byId("pen-colors").replaceChildren(
    ...PENS.map(({ id, color }, index) => {
      const swatch = byId("pen-swatch").content.cloneNode(true);
      const input = swatch.querySelector("input");
      input.value = index;
      input.defaultChecked = index === 0;
      swatch.querySelector("label").style.setProperty("--pen", color);
      swatch.querySelector("span").dataset.t = `pen-${id}`;
      return swatch;
    }),
  );
}
