import { runClock } from "./clock.js";
import { playCue, unlockSound } from "./cues.js";
import { t } from "./i18n.js";
import { byId } from "./screens.js";
import { cellName, lastSalvo, readSea, SEA_SIZE } from "./sea.js";

const LAST_SECONDS = 3;
const LARGEST_TEAM = 6;
const MOST_NAMES = 2;
const STEPS = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -SEA_SIZE, ArrowDown: SEA_SIZE };

const enemySea = byId("enemy-sea");
const ownSea = byId("own-sea");

const unconfirmed = new Map();

let setClock;
let shownSalvo;
let drawEnemySea;

const create = (tag, properties) => Object.assign(document.createElement(tag), properties);
const initial = (name) => [...name][0].toUpperCase();

function moveFocus(event) {
  const cells = [...enemySea.querySelectorAll("button")];
  const next = cells[cells.indexOf(document.activeElement) + STEPS[event.key]];
  if (!next) return;
  event.preventDefault();
  document.activeElement.tabIndex = -1;
  next.tabIndex = 0;
  next.focus();
}

async function aim(target, state, send) {
  unconfirmed.set(target, state === "aim" ? "water" : "aim");
  drawEnemySea();
  const isConfirmed = await send({ type: "aim", target });
  unconfirmed.delete(target);
  if (!isConfirmed) drawEnemySea();
}

function buildEnemySea(canAim, send) {
  const label = (textContent) => create("span", { className: "sea-label", textContent, ariaHidden: "true" });
  const cells = Array.from({ length: SEA_SIZE ** 2 }, (_, target) => {
    const cell = create("button", { className: "cell", tabIndex: target === 0 ? 0 : -1, disabled: !canAim });
    cell.onclick = () => {
      unlockSound();
      if (cell.ariaDisabled !== "true") aim(target, cell.dataset.state, send);
    };
    return cell;
  });
  if (!canAim) return enemySea.replaceChildren(...cells);
  const columns = [label(""), ...cells.slice(0, SEA_SIZE).map((_, column) => label(cellName(column)[0]))];
  const rows = cells.flatMap((cell, index) => (index % SEA_SIZE ? [cell] : [label(index / SEA_SIZE + 1), cell]));
  enemySea.replaceChildren(...columns, ...rows);
  enemySea.onkeydown = moveFocus;
}

function drawSea(sea, fleet, { aims, you, nameOf }) {
  const cells = sea.querySelectorAll(".cell");
  readSea(fleet, aims, you).forEach(({ state: confirmed, owner }, index) => {
    const cell = cells[index];
    const state = (sea === enemySea && unconfirmed.get(index)) || confirmed;
    const name = owner ? nameOf(owner) : "";
    cell.dataset.state = state;
    cell.toggleAttribute("data-fresh", fleet.fresh.includes(index));
    cell.textContent = state.startsWith("mate-") ? initial(name) : "";
    if (cell.tagName !== "BUTTON") return;
    cell.ariaLabel = `${cellName(index)}, ${t(`sea-${state}`, { name })}`;
    cell.ariaDisabled = String(!["water", "aim"].includes(state));
  });
}

const afloat = ({ ships }) => ships.filter(({ sunk }) => !sunk).length;

function shipRow({ captain, length, sunk }, nameOf) {
  const row = create("li", { className: "ship-row" });
  row.toggleAttribute("data-sunk", sunk);
  row.append(create("span", { className: "ship-captain", textContent: nameOf(captain) }));
  row.append(...Array.from({ length }, () => create("span", { className: "ship-part" })));
  if (sunk) row.append(create("span", { className: "sr-only", textContent: t("sea-sunk") }));
  return row;
}

function drawTeams({ detail: { own, enemy, shots } }, { nameOf }) {
  const lines = ({ captains }) => captains.map((id) => create("li", { textContent: nameOf(id) }));
  byId("naval-own-team").replaceChildren(...lines(own));
  byId("naval-enemy-team").replaceChildren(...lines(enemy));
  byId("naval-switch").hidden = own.captains.length === 1 || enemy.captains.length === LARGEST_TEAM;
  byId("naval-move").textContent = t(shots === 1 ? "moveShipsOne" : "moveShipsMany");
}

function news({ detail: { own, enemy } }, { listed }) {
  const ours = lastSalvo(enemy);
  const theirs = lastSalvo(own);
  const count = ({ hits }, key) => t(`${key}${["None", "One"][hits] ?? "Many"}`, { count: hits });
  return [
    count(ours, "hits"),
    ours.sunk.length > 0 && t("sankShip", { names: listed(ours.sunk) }),
    count(theirs, "received"),
    theirs.sunk.length > 0 && t("lostShip", { names: listed(theirs.sunk) }),
  ]
    .filter(Boolean)
    .join(" ");
}

function aimStatus({ detail, you }, { listed }) {
  const left = detail.shots - Object.values(detail.aims).filter((player) => player === you).length;
  if (left > 0) return t(left === 1 ? "shotsLeftOne" : "shotsLeftMany", { count: left });
  const { waiting } = detail;
  if (waiting.length === 0) return t("fire");
  if (waiting.length > MOST_NAMES) return t("waitingForMany", { count: waiting.length });
  return t("waitingFor", { names: listed(waiting) });
}

function outcome({ detail: { own, result } }) {
  if (result.winners.length === 0) return "navalDraw";
  if (!own) return "navalOver";
  return result.winners.includes(own.captains[0]) ? "navalWon" : "navalLost";
}

/** Sea battle, as a room shows it: two teams that fire at the same time. */
export const naval = {
  image: "ship",
  minPlayers: 2,
  hostStep: { fleet: "battle" },
  deal: () => ({}),
  heading(view) {
    if (view.phase === "fleet") return t("fleetTitle");
    return view.phase === "aim" ? t("aimTitle") : t(outcome(view));
  },
  note(view, names) {
    if (view.phase === "fleet") return t("fleetNote");
    if (!view.playing) return "";
    return view.detail.salvo === 0 ? t("aimNote") : news(view, names);
  },
  status(view, names) {
    if (view.phase === "aim") return view.playing ? aimStatus(view, names) : "";
    return names.isHost ? "" : t("waitForBattle", { host: names.host });
  },
  enterPhase(view, signal, send) {
    byId("naval").hidden = !view.playing;
    shownSalvo = view.phase === "result" ? shownSalvo : view.detail.salvo;
    unconfirmed.clear();
    if (view.phase === "aim") {
      setClock = runClock(byId("day-clock"), signal, (left) => {
        if (left > 0 && left <= LAST_SECONDS) playCue("tick");
      });
    }
    if (!view.playing) return;
    buildEnemySea(view.phase === "aim", send);
    ownSea.replaceChildren(...Array.from({ length: SEA_SIZE ** 2 }, () => create("span", { className: "cell" })));
    byId("naval-switch").onclick = () => send({ type: "switchTeam" });
    byId("naval-move").onclick = () => send({ type: "moveShips" });
  },
  render(view, names) {
    const { detail, you } = view;
    if (view.phase === "aim") setClock(detail.millisLeft);
    if (!view.playing) return;
    drawTeams(view, names);
    if (detail.salvo !== shownSalvo) unconfirmed.clear();
    drawEnemySea = () => drawSea(enemySea, detail.enemy, { aims: detail.aims, you, nameOf: names.nameOf });
    drawEnemySea();
    drawSea(ownSea, detail.own, { aims: {}, you, nameOf: names.nameOf });
    ownSea.ariaLabel = t("shipsAfloat", { count: afloat(detail.own) });
    byId("enemy-ships").replaceChildren(...detail.enemy.ships.map((ship) => shipRow(ship, names.nameOf)));
    if (shownSalvo !== undefined && detail.salvo > shownSalvo) {
      playCue(lastSalvo(detail.enemy).hits > 0 ? "correct" : "pass");
    }
    shownSalvo = detail.salvo;
  },
  result({ detail: { result } }, { listed }) {
    if (result.winners.length === 0) return { lead: t("drawLead") };
    return { lead: t(result.winners.length === 1 ? "wonOne" : "wonMany", { names: listed(result.winners) }) };
  },
  playerDetail({ detail }, player) {
    if (!detail.result || !player.playing) return "";
    const count = detail.result.hits[player.id] ?? 0;
    return t(count === 1 ? "playerHitsOne" : "playerHitsMany", { count });
  },
};
