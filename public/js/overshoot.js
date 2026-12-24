import { runClock } from "./clock.js";
import { playCue, unlockSound } from "./cues.js";
import { t } from "./i18n.js";
import { PERSONAL, TRIVIA } from "./questions.js";
import { raisesFrom, readNumber } from "./raises.js";
import { byId } from "./screens.js";
import { getSettings } from "./settings.js";
import { pickEnoughWords, rememberWord } from "./words.js";

const TRIVIA_OFFERED = 8;
const PERSONAL_OFFERED = 12;
const MOST_AIR = 8;
const LAST_SECONDS = 3;

const balloon = byId("balloon");
const form = byId("number-form");
const input = byId("number-input");
const row = byId("number-row");
const quickRaises = [...byId("quick-raises").children];

let setClock;
let shown = {};

function locale() {
  const { language } = getSettings();
  return navigator.languages.find((tag) => tag.startsWith(language)) ?? language;
}

const digits = (number, options) => new Intl.NumberFormat(locale(), options).format(number).replace("-", "−");
const signed = (number) => digits(number, { signDisplay: "exceptZero" });
const coins = (count) => t(Math.abs(count) === 1 ? "coinsOne" : "coinsMany", { count: digits(count) });
const fill = (question, name) => question.replace("{name}", () => name);

function deal() {
  const { language } = getSettings();
  const answers = new Map(TRIVIA.map((question) => [question[language], question.answer]));
  return {
    trivia: pickEnoughWords([...answers.keys()], TRIVIA_OFFERED).map((text) => ({ text, answer: answers.get(text) })),
    personal: pickEnoughWords(PERSONAL[language], PERSONAL_OFFERED),
  };
}

function roleOf({ detail, playing, you }) {
  if (!playing) return "late";
  if (you === detail.about) return "about";
  if (you === detail.captain) return "captain";
  return detail.off.includes(you) ? "off" : "aboard";
}

const isWriting = ({ detail, you }) => detail.writing.includes(you);

function outcome({ detail, you }, { nameOf }) {
  const { captain, reveal } = detail;
  if (!captain) return t("nobodyBid");
  if (captain === you) return t(reveal.over ? "youWentOver" : "youHeld");
  return t(reveal.over ? "wentOver" : "held", { name: nameOf(captain) });
}

const isMyTurn = ({ detail, phase, you }) => phase === "bid" && detail.turn === you;

function bidStatus(view, { nameOf }) {
  const role = roleOf(view);
  const { captain } = view.detail;
  if (role === "late") return "";
  if (role === "about") return t("aboutYou");
  if (isMyTurn(view)) return captain ? t("raiseOrGetOff", { name: nameOf(captain) }) : t("sayFirstNumber");
  if (!captain) return "";
  if (role === "captain") return t("youCommand");
  return t(role === "off" ? "youGotOff" : "youAreAboard");
}

function turnTitle(view, { nameOf }) {
  const { turn, lastLap } = view.detail;
  if (view.phase !== "bid") return "";
  if (isMyTurn(view)) return t(lastLap ? "yourLastTurn" : "yourTurn");
  return t(lastLap ? "lastTurnOf" : "turnOf", { name: nameOf(turn) });
}

function lastMove({ detail: { last, bid } }, { nameOf }) {
  return last ? t(`move-${last.kind}`, { name: nameOf(last.player), number: digits(bid) }) : "";
}

function seatState(id, { turn, captain, off }) {
  if (id === turn) return "now";
  if (id === captain) return "captain";
  return off.includes(id) ? "off" : "";
}

function turnSeat(id, { detail, you }, { nameOf }) {
  const seat = byId("turn-seat").content.cloneNode(true).firstElementChild;
  const [who, state] = seat.children;
  seat.dataset.state = seatState(id, detail);
  who.textContent = id === you ? t("you", { name: nameOf(id) }) : nameOf(id);
  state.textContent = seat.dataset.state ? `, ${t(`seat-${seat.dataset.state}`)}` : "";
  return seat;
}

function drawTurn(view, names) {
  byId("room").dataset.turn = isMyTurn(view) ? "mine" : "";
  byId("turn-title").textContent = turnTitle(view, names);
  byId("last-move").textContent = lastMove(view, names);
  byId("turn-order").replaceChildren(...view.detail.order.map((id) => turnSeat(id, view, names)));
}

async function say(send, action) {
  unlockSound();
  for (const control of form.elements) control.disabled = true;
  const isAccepted = await send(action);
  for (const control of form.elements) control.disabled = false;
  if (isAccepted) form.reset();
}

function drawControls(view) {
  const { detail, phase } = view;
  const isSecret = phase === "secrets";
  const canRaise = isMyTurn(view);
  const canGetOff = canRaise && detail.captain > 0;
  row.hidden = !(isSecret ? isWriting(view) : canRaise);
  input.placeholder = t(isSecret ? "yourAnswer" : "yourNumber");
  byId("number-label").textContent = input.placeholder;
  byId("number-submit").textContent = t(isSecret ? "keepSecret" : "raise");
  byId("swap-question").hidden = !(isSecret && isWriting(view));
  byId("get-off").hidden = !canGetOff;
  byId("quick-raises").hidden = !canGetOff;
  const raises = canGetOff ? raisesFrom(detail.bid) : [];
  quickRaises.forEach((button, index) => {
    button.hidden = raises[index] === undefined;
    button.value = raises[index];
    button.textContent = button.hidden ? "" : digits(raises[index]);
  });
}

function drawBalloon({ detail }, { nameOf }) {
  const { captain, bid, bids, reveal } = detail;
  const number = captain ? digits(bid) : "?";
  balloon.style.setProperty("--air", Math.min(bids, MOST_AIR));
  balloon.style.setProperty("--digits", number.length);
  balloon.toggleAttribute("data-burst", Boolean(reveal?.over));
  byId("balloon-number").textContent = number;
  byId("balloon-name").textContent = captain ? nameOf(captain) : "";
}

function coinRow({ id, name }, { detail: { reveal, coins: purse }, you }) {
  const row = byId("coin-row").content.cloneNode(true);
  const [who, change, total] = row.querySelectorAll("span");
  who.textContent = id === you ? t("you", { name }) : name;
  change.textContent = reveal.changes[id] ? signed(reveal.changes[id]) : "";
  change.dataset.lost = reveal.changes[id] < 0;
  total.textContent = digits(purse[id]);
  return row;
}

function drawAnswer(view) {
  const { detail, players } = view;
  const answer = byId("answer");
  answer.textContent = digits(detail.reveal.answer);
  answer.style.setProperty("--digits", answer.textContent.length);
  const richest = players.filter(({ playing }) => playing).sort((a, b) => detail.coins[b.id] - detail.coins[a.id]);
  byId("coin-rows").replaceChildren(...richest.map((player) => coinRow(player, view)));
}

/** Numbers to approach without going over, one person at a time, as a room shows them. */
export const overshoot = {
  image: "balloon",
  minPlayers: 3,
  hostStep: { reveal: "next" },
  deal,
  heading(view, names) {
    const { detail, phase, you } = view;
    if (phase === "secrets") return t(isWriting(view) ? "secretTitle" : "secretsTitle");
    if (phase === "bid") return fill(detail.question, names.nameOf(detail.about));
    if (phase === "reveal") return outcome(view, names);
    return t(detail.winners.includes(you) ? "overshootWon" : "overshootOver");
  },
  note({ detail, phase, you }, { nameOf }) {
    if (phase === "secrets") return detail.writing.includes(you) ? fill(detail.secret.question, nameOf(you)) : "";
    return phase === "reveal" ? fill(detail.question, nameOf(detail.about)) : "";
  },
  status(view, names) {
    if (view.phase === "bid") return bidStatus(view, names);
    if (view.phase === "reveal") return names.isHost ? "" : t("waitForNext", { host: names.host });
    return t(isWriting(view) ? "secretHelp" : "waitForSecrets", { names: names.listed(view.detail.writing) });
  },
  enterPhase({ phase, detail }, signal, send) {
    if (phase === "result") return;
    if (phase !== "reveal") {
      setClock = runClock(byId("day-clock"), signal, (left) => {
        if (left > 0 && left <= LAST_SECONDS && !row.hidden) playCue("tick");
      });
    }
    byId("answer-card").onanimationstart = () => playCue(balloon.hasAttribute("data-burst") ? "burst" : "correct");
    if (phase === "reveal") rememberWord(detail.question);
    input.oninput = () => (input.value = input.value.replace(/\D/g, ""));
    form.onsubmit = (event) => {
      event.preventDefault();
      say(send, { type: phase === "secrets" ? "secret" : "bid", number: readNumber(input.value) });
    };
    for (const button of quickRaises) button.onclick = () => say(send, { type: "bid", number: Number(button.value) });
    byId("get-off").onclick = () => say(send, { type: "getOff" });
    byId("swap-question").onclick = () => say(send, { type: "swap" });
  },
  render(view, names) {
    const { detail, phase } = view;
    if (phase === "result") return;
    if (phase !== "reveal") setClock(detail.millisLeft);
    const isMine = isMyTurn(view);
    if (isMine && !shown.isMine) {
      playCue("turn");
      scrollTo(0, 0);
    } else if (detail.number === shown.number && detail.bids > shown.bids) playCue("raise");
    if (!isMine && shown.isMine) form.reset();
    shown = { number: detail.number, bids: detail.bids, isMine };
    byId("progress").textContent = detail.number ? t("progress", { number: detail.number, total: detail.total }) : "";
    drawControls(view);
    drawBalloon(view, names);
    drawTurn(view, names);
    if (phase === "reveal") drawAnswer(view);
  },
  result({ detail }, { listed }) {
    const { winners } = detail;
    return {
      lead: t(winners.length === 1 ? "wonOne" : "wonMany", { names: listed(winners) }),
      note: t("withCoins", { coins: coins(detail.coins[winners[0]]) }),
    };
  },
  playerDetail: ({ detail, phase }, player) => (phase === "result" && player.playing ? coins(detail.coins[player.id]) : ""),
};
