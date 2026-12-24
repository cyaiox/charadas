import { ACTIONS, COLORS, sortHand } from "./card-faces.js";
import { runClock } from "./clock.js";
import { vibrate } from "./haptics.js";
import { t } from "./i18n.js";
import { byId } from "./screens.js";

const SYMBOLS = { two: "+2", eight: "8" };
const ATTACKS = ["two", "swap"];

let setClock;
let chosen;
let isSending;
let shown = {};

const isMine = ({ detail, phase, you }) => phase === "play" && detail.turn === you;
const cardsLeft = (count) => t(count === 1 ? "cardsOne" : "cardsMany", { count });

function nameOfCard({ color, face }) {
  const name = face in ACTIONS ? t(`card-${face}`) : face;
  return color ? t("cardName", { face: name, color: t(`color-${color}`) }) : name;
}

function drawCard(element, card) {
  const [symbol, label, name] = element.querySelectorAll("span");
  const picture = element.querySelector("svg");
  const icon = ACTIONS[card.face];
  element.dataset.color = card.color;
  symbol.textContent = icon ? "" : (SYMBOLS[card.face] ?? card.face);
  picture.toggleAttribute("hidden", !icon);
  if (icon) picture.firstElementChild.setAttribute("href", `#icon-${icon}`);
  label.textContent = card.face in ACTIONS ? t(`label-${card.face}`) : "";
  name.textContent = nameOfCard(card);
}

function moveText({ detail: { last, color }, you }, { nameOf }) {
  if (!last) return t("cardsStart");
  const { player, kind, card, target } = last;
  const values = { name: nameOf(player), target: nameOf(target) };
  if (kind !== "played") return t(`move-${kind}`, values);
  if (target) return t(`attack-${card.face}${target === you ? "-you" : ""}`, values);
  if (card.face === "eight") return t("playedEight", { ...values, color: t(`color-${color}`) });
  return t("playedCard", { ...values, card: nameOfCard(card) });
}

function status(view, { nameOf }) {
  const { detail, playing } = view;
  if (isMine(view)) {
    if (detail.mayPass) return t("playOrPass");
    return t(detail.hand.some(({ fits }) => fits) ? "playSomething" : "nothingFits");
  }
  if (playing && detail.counts[view.you] === 1) return t("youHaveOne");
  const closest = detail.order.filter((id) => detail.counts[id] === 1);
  return closest.length > 0 ? t("someoneHasOne", { name: nameOf(closest[0]) }) : "";
}

function seat(id, { detail, you }, { nameOf }) {
  const item = byId("card-seat").content.cloneNode(true).firstElementChild;
  const [who, count, state] = item.children;
  item.dataset.state = id === detail.turn ? "now" : "";
  who.textContent = id === you ? t("you", { name: nameOf(id) }) : nameOf(id);
  count.textContent = detail.counts[id];
  state.textContent = `${cardsLeft(detail.counts[id])}${id === detail.turn ? `, ${t("seat-now")}` : ""}`;
  return item;
}

function choice(text, color, onclick) {
  const button = byId("card-option").content.cloneNode(true).firstElementChild;
  button.textContent = text;
  if (color) button.dataset.color = color;
  button.onclick = onclick;
  return button;
}

function drawChoice(view, { nameOf }, play) {
  const { detail, you } = view;
  const card = detail.hand.find(({ id }) => id === chosen);
  byId("card-choice").hidden = !card;
  byId("card-table").hidden = Boolean(card);
  byId("card-move").hidden = Boolean(card);
  if (!card) return;
  byId("card-question").textContent = t(card.face === "eight" ? "whichColor" : `who-${card.face}`);
  const options =
    card.face === "eight"
      ? COLORS.map((color) => choice(t(`color-${color}`), color, () => play(card, { color })))
      : detail.order
          .filter((id) => id !== you)
          .map((id) => choice(`${nameOf(id)}, ${cardsLeft(detail.counts[id])}`, "", () => play(card, { target: id })));
  byId("card-options").replaceChildren(...options);
}

/** A race to play every card, matching the color or the face of the last one, as a room shows it. */
export const cards = {
  image: "joker",
  minPlayers: 2,
  hostStep: {},
  deal: () => ({}),
  heading(view, { nameOf }) {
    const { detail, phase, you } = view;
    if (phase === "result") return t(detail.winner === you ? "overshootWon" : "overshootOver");
    return isMine(view) ? t("yourTurn") : t("turnOf", { name: nameOf(detail.turn) });
  },
  note: () => "",
  status,
  enterPhase({ phase }, signal) {
    shown = {};
    chosen = undefined;
    isSending = false;
    if (phase === "play") setClock = runClock(byId("day-clock"), signal, () => {});
  },
  render(view, names, send) {
    const { detail, phase, you } = view;
    const mine = isMine(view);
    byId("room").dataset.turn = mine ? "mine" : "";
    if (phase !== "play") return;
    setClock(detail.millisLeft);
    const isAttack = detail.last?.target === you && detail.last.card.id !== shown.attack;
    if (isAttack) vibrate("burst");
    else if (mine && !shown.mine) vibrate("turn");
    if (mine && !shown.mine) scrollTo(0, 0);
    if (!mine) chosen = undefined;
    shown = { mine, attack: isAttack ? detail.last.card.id : shown.attack };

    const act = async (action) => {
      if (isSending) return;
      isSending = true;
      chosen = undefined;
      await send(action);
      isSending = false;
    };
    const play = (card, choices = {}) => act({ type: "play", number: card.id, ...choices });
    const tap = (card) => {
      const others = detail.order.filter((id) => id !== you);
      const isChoice = card.face === "eight" || ATTACKS.includes(card.face);
      if (!isChoice || detail.hand.length === 1) return play(card);
      if (ATTACKS.includes(card.face) && others.length === 1) return play(card, { target: others[0] });
      chosen = card.id;
      return drawChoice(view, names, play);
    };

    drawChoice(view, names, play);
    byId("card-move").textContent = moveText(view, names);
    byId("card-order").replaceChildren(...detail.order.map((id) => seat(id, view, names)));
    byId("card-direction").dataset.reversed = detail.reversed;
    byId("card-direction-name").textContent = t(detail.reversed ? "goesBack" : "goesForward");
    drawCard(byId("top-card"), { ...detail.top, color: detail.color });
    byId("take-card").disabled = !mine || detail.mayPass;
    byId("take-card").onclick = () => act({ type: "take" });
    byId("pass-turn").hidden = !detail.mayPass;
    byId("pass-turn").onclick = () => act({ type: "pass" });
    byId("cancel-card").onclick = () => {
      chosen = undefined;
      drawChoice(view, names, play);
    };
    byId("hand").replaceChildren(
      ...sortHand(detail.hand).map((card) => {
        const item = byId("hand-card").content.cloneNode(true);
        const button = item.querySelector("button");
        drawCard(button, card);
        button.disabled = !mine || !card.fits;
        button.dataset.useless = mine && !card.fits;
        button.onclick = () => tap(card);
        return item;
      }),
    );
  },
  result: ({ detail }, { nameOf }) => ({ lead: t("wonOne", { names: nameOf(detail.winner) }) }),
  playerDetail: ({ detail, phase }, player) =>
    phase === "result" && player.playing && player.id !== detail.winner ? cardsLeft(detail.counts[player.id]) : "",
};
