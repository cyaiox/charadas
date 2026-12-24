import { runClock } from "./clock.js";
import { DECKS, wordsIn } from "./decks.js";
import { vibrate } from "./haptics.js";
import { t } from "./i18n.js";
import { gifOf } from "./notebook-gif.js";
import { byId } from "./screens.js";
import { getSettings } from "./settings.js";
import { openSketchpad, showDrawing } from "./sketchpad.js";
import { PENS } from "./strokes.js";
import { pickEnoughWords, rememberWord } from "./words.js";

const WORDS_OFFERED = 36;
const EASY_TO_DRAW = ["animals", "food", "objects", "jobs", "sports", "mime"];
const MOST_NAMES = 3;
const RETRY_MS = 2000;
const LONG_WORD = 24;
const OPEN_PHASES = ["write", "draw", "guess"];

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
  const content = shown.phase === "draw" ? { drawing: pad.finish() } : { text: guess.value };
  button.dataset.sending = true;
  button.disabled = true;
  while (!signal.aborted && !(await send({ type: shown.phase, ...content }))) await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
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
  guess.placeholder = t(phase === "write" ? "yourIdea" : "yourGuess");
  for (const idea of byId("ideas").querySelectorAll("button")) idea.onclick = () => (guess.value = idea.textContent);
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
  const name = nameOf(player);
  if (index === 0) return name ? t("albumWrote", { name }) : t("albumWord");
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

async function showGif({ number, pages }, nameOf) {
  const picture = byId("gif");
  const share = byId("share-gif");
  URL.revokeObjectURL(picture.src);
  picture.removeAttribute("src");
  share.hidden = true;
  const file = await gifOf(
    pages,
    (page, index) => captionOf(page, index, nameOf),
    () => shown.album === number,
  );
  if (!file) return;
  picture.src = URL.createObjectURL(file);
  Object.assign(share, { href: picture.src, download: file.name, hidden: false });
  share.onclick = (event) => {
    if (!navigator.canShare?.({ files: [file] })) return;
    event.preventDefault();
    navigator.share({ files: [file] }).catch(() => {});
  };
}

const startedBy = ([first, second]) => first.player || second.player;

function drawAlbum(album, { nameOf }) {
  const { number, pages } = album;
  if (shown.album === number) return;
  shown = { album: number };
  rememberWord(pages[0].text);
  byId("gif").alt = t("gifOf", { name: nameOf(startedBy(pages)) });
  showGif(album, nameOf);
  byId("album").replaceChildren(...pages.map((page, index) => albumPage(page, index, nameOf)));
  scrollTo(0, 0);
}

function drawPage({ detail, phase, playing }) {
  setClock(detail.millisLeft);
  const isOpen = playing && !detail.done;
  if (!isOpen) shown.page.abort();
  Object.assign(shown, { done: !isOpen, maySwap: detail.maySwap });
  byId("sheet-frame").hidden = !playing || phase === "write";
  pens.hidden = !isOpen || phase !== "draw";
  byId("guess-form").hidden = !isOpen || phase === "draw";
  byId("ideas").hidden = !detail.ideas;
  byId("ideas")
    .querySelectorAll("button")
    .forEach((idea, index) => (idea.textContent = detail.ideas?.[index] ?? ""));
  byId("page-done").hidden = !isOpen;
  if (!isOpen || phase !== "draw") {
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
    if (phase === "album") return t("notebookOf", { name: nameOf(startedBy(detail.album.pages)) });
    if (phase === "result") return t(detail.understood === detail.drawn ? "telepathy" : "drawingsOver");
    if (!playing) return t("drawings");
    if (phase === "guess") return t("whatIsThis");
    if (phase === "draw") return t("drawThis", { word: detail.word });
    return detail.done ? t("youWrote", { word: detail.word }) : t("writeSomething");
  },
  note: ({ detail, phase, playing }) => (phase === "write" && playing && !detail.done ? t("writeHelp") : ""),
  status(view, names) {
    if (view.phase === "album") return names.isHost ? "" : t("waitForNext", { host: names.host });
    return waitingStatus(view, names);
  },
  enterPhase(view, signal, send) {
    if (OPEN_PHASES.includes(view.phase)) return openPage(view, signal, send);
    shown = {};
    for (const id of ["guess-form", "ideas", "pens"]) byId(id).hidden = true;
  },
  render(view, names) {
    const { detail, phase } = view;
    byId("room-title").classList.toggle("text-xl!", phase === "draw" && detail.word.length > LONG_WORD);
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

/** Puts one swatch for each pen, and closes the GIF for people who prefer less motion. */
export function setUpDrawings() {
  byId("notebook-gif").open = !matchMedia("(prefers-reduced-motion: reduce)").matches;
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
