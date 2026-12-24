import { cards } from "./cards.js";
import { unlockSound } from "./cues.js";
import { drawings, setUpDrawings } from "./drawings.js";
import { t } from "./i18n.js";
import { impostor, impostorDecks } from "./impostor.js";
import { naval } from "./naval.js";
import { overshoot } from "./overshoot.js";
import { act, createRoom, followRoom, joinRoom, seatExists } from "./rooms-api.js";
import { byId, keepScreenOn, show } from "./screens.js";
import { getSettings } from "./settings.js";
import { readStored, writeStored } from "./storage.js";
import { wolf } from "./wolf.js";

const SEAT_KEY = "charadas-seat";
const NAME_KEY = "charadas-name";
const ROOMS_SITE = "https://charadas.fly.dev/";
const GAMES = { impostor, wolf, naval, overshoot, drawings, cards };
const CAN_START = ["lobby", "result"];

const room = byId("room");
const secret = byId("secret");

let session;
let phaseSession;
let seat;
let view;

const inAddress = (key) => new URLSearchParams(location.search).get(key) ?? "";
const codeInAddress = () => inAddress("room").toUpperCase();
const nameOf = (id) => view.players.find((player) => player.id === id)?.name ?? "";
const listed = (ids) => new Intl.ListFormat(getSettings().language).format(ids.map(nameOf));
const isHost = () => view.you === view.host;
const game = () => GAMES[view.game];
const names = () => ({ nameOf, listed, isHost: isHost(), host: nameOf(view.host) });

function showError(id, error) {
  byId(id).textContent = error ? t(`error-${error.message}`) ?? t("error-unknown") : "";
}

function showJoin(error) {
  const code = codeInAddress();
  const entering = Boolean(code) || history.state?.mode === "enter";
  const wanted = history.state?.game ?? inAddress("game");
  const id = wanted in GAMES ? wanted : "impostor";
  byId("room-game").value = id;
  byId("join").dataset.mode = entering ? "enter" : "create";
  byId("join-image").src = `img/${entering ? "party" : GAMES[id].image}.webp`;
  byId("join-title").textContent = t(entering ? "enterTitle" : id);
  byId("join-pitch").textContent = t(entering ? "enterPitch" : `${id}Pitch`);
  byId("join-code").disabled = !entering;
  byId("join-code").value = code;
  byId("join-name").value = readStored(NAME_KEY) ?? "";
  byId("join-submit").textContent = t(entering ? "enterRoom" : "createRoom");
  showError("join-error", error);
  show("join");
  offerOldSeat();
}

async function offerOldSeat() {
  const old = readStored(SEAT_KEY);
  const button = byId("rejoin");
  button.hidden = true;
  if (!old || !(await seatExists(old))) return;
  button.textContent = t("rejoin", { code: old.code });
  button.onclick = () => sitDown(old);
  button.hidden = false;
}

async function join(event) {
  event.preventDefault();
  const name = byId("join-name").value.trim();
  const button = byId("join-submit");
  writeStored(NAME_KEY, name);
  button.disabled = true;
  try {
    const entering = byId("join").dataset.mode === "enter";
    sitDown(await (entering ? joinRoom(byId("join-code").value.trim().toUpperCase(), name) : createRoom(name)));
  } catch (error) {
    showError("join-error", error);
  }
  button.disabled = false;
}

function sitDown(newSeat) {
  seat = newSeat;
  writeStored(SEAT_KEY, seat);
  history.replaceState({ screen: "room" }, "", `?room=${seat.code}`);
  leaveRoom();
  session = new AbortController();
  view = undefined;
  const { signal } = session;
  keepScreenOn(signal);
  followRoom(seat, {
    signal,
    onView: render,
    onOffline: () => (byId("room-status").textContent = t("reconnecting")),
    onGone() {
      leaveRoom();
      writeStored(SEAT_KEY, null);
      showJoin(new Error("roomNotFound"));
    },
  });
}

async function send(action) {
  try {
    await act(seat, action);
    showError("room-error");
    return true;
  } catch (error) {
    showError("room-error", error);
    return false;
  }
}

const chosenGame = () => byId("room-game").value;
const missingPlayers = () =>
  GAMES[chosenGame()].minPlayers - view.players.filter((player) => player.connected).length;

function hostStep() {
  if (CAN_START.includes(view.phase)) return "start";
  return view.phase === "vote" ? "closeVote" : game().hostStep[view.phase];
}

function takeHostStep() {
  const type = hostStep();
  if (type !== "start") return send({ type });
  return send({ type, game: chosenGame(), ...GAMES[chosenGame()].deal() });
}

function heading() {
  if (view.phase === "lobby") return t("roomName", { code: view.code });
  if (view.phase === "vote") return t(game().voteTitle);
  return game().heading(view, names());
}

function status() {
  if (view.phase === "vote") return t("voted", { count: view.voted, total: view.voters });
  if (!CAN_START.includes(view.phase)) return game().status(view, names());
  if (!isHost()) return t("waitForHost", { host: nameOf(view.host) });
  const missing = missingPlayers();
  if (missing <= 0) return "";
  return t(missing === 1 ? "missingOne" : "missingMany", { count: missing });
}

function rowDetail(player) {
  const target = view.votes?.[player.id];
  const parts = view.game ? [game().playerDetail(view, player)] : [];
  if (target) parts.push(t("votedFor", { name: nameOf(target) }));
  if (!player.connected) parts.push(t("disconnected"));
  if (player.id === view.host && view.phase === "lobby") parts.push(t("host"));
  return parts.filter(Boolean).join(", ");
}

function playerRow(player) {
  const row = byId("player-row").content.cloneNode(true);
  const [name, detail, score] = row.querySelectorAll("span");
  name.textContent = player.id === view.you ? t("you", { name: player.name }) : player.name;
  detail.textContent = rowDetail(player);
  score.textContent = view.round > 0 ? t(player.score === 1 ? "pointsOne" : "pointsMany", { count: player.score }) : "";
  return row;
}

function playerChoice(type, chosen, player) {
  const option = byId("player-choice").content.cloneNode(true);
  const input = option.querySelector("input");
  input.name = type;
  input.checked = player.id === chosen;
  input.onchange = () => send({ type, target: player.id });
  option.querySelector("span").textContent = player.name;
  return option;
}

function coverSecret(covered) {
  const face = covered ? { help: t(game().coveredHelp) } : game().secret(view, names());
  secret.dataset.covered = covered;
  byId("secret-image").hidden = !face.image;
  if (face.image) byId("secret-image").src = `img/${face.image}.webp`;
  byId("secret-title").textContent = face.title ?? "";
  byId("secret-word").textContent = face.word ?? "";
  byId("secret-help").textContent = face.help;
  byId("night-choices").hidden = covered || view.phase !== "night";
}

function enterTalk() {
  secret.hidden = !view.playing || !game().secret;
  byId("late").hidden = view.playing;
  byId("night-choices").hidden = true;
  if (secret.hidden) return;
  coverSecret(true);
  if (view.phase !== "night") return;
  const targets = game().nightTargets(view);
  byId("night-choices").replaceChildren(
    ...targets.map((player) => playerChoice("pick", view.detail.yourPick, player)),
  );
}

function enterVote() {
  const others = view.players.filter((player) => player.playing && player.id !== view.you);
  byId("vote-choices").replaceChildren(
    ...(view.playing ? others.map((player) => playerChoice("vote", view.yourVote, player)) : []),
  );
}

function enterResult() {
  const { lead, note = "", word = "" } = game().result(view, names());
  byId("result-image").src = `img/${game().image}.webp`;
  byId("result-lead").textContent = lead;
  byId("result-note").textContent = note;
  byId("result-word").textContent = word;
}

function enterPhase() {
  phaseSession?.abort();
  phaseSession = new AbortController();
  session.signal.addEventListener("abort", () => phaseSession.abort());
  showError("room-error");
  room.dataset.game = view.game ?? "";
  room.dataset.turn = "";
  room.dataset.phase = view.phase;
  room.dataset.stage = ["lobby", "vote", "result"].includes(view.phase) ? view.phase : "talk";
  if (view.phase === "lobby") byId("room-qr").src = `api/rooms/${view.code}/qr.svg`;
  if (view.game && view.phase === "result") byId("room-game").value = view.game;
  if (room.dataset.stage === "talk") enterTalk();
  if (view.phase === "vote") enterVote();
  if (view.phase === "result") enterResult();
  if (view.game) game().enterPhase?.(view, phaseSession.signal, send);
}

function renderHostPanel() {
  const step = hostStep();
  const action = byId("room-action");
  action.hidden = !step;
  action.textContent = t(step === "start" && view.phase === "result" ? "again" : step);
  action.disabled = step === "start" && missingPlayers() > 0;
  action.dataset.quiet = ["endNight", "closeVote"].includes(step);
  byId("room-deck-field").hidden = !GAMES[chosenGame()].usesDeck;
  byId("room-status").textContent = status();
}

const momentOf = ({ round, phase, detail }) => [round, phase, detail?.step].join();

function render(newView) {
  const isNewPhase = !view || momentOf(view) !== momentOf(newView);
  view = newView;
  room.dataset.host = isHost();
  if (isNewPhase) enterPhase();
  byId("room-title").textContent = heading();
  if (room.dataset.stage === "talk") byId("room-note").textContent = game().note(view, names());
  if (view.game) game().render?.(view, names(), send);
  const coins = view.detail?.coins ?? {};
  byId("room-players").replaceChildren(
    ...[...view.players].sort((a, b) => b.score - a.score || (coins[b.id] ?? 0) - (coins[a.id] ?? 0)).map(playerRow),
  );
  renderHostPanel();
  if (room.hidden || isNewPhase) show("room");
}

const shareRoom = () => navigator.share({ url: location.href }).catch(() => {});

function goToRoomsSite() {
  const newRoom = history.state?.mode === "enter" ? "" : `?room=&game=${history.state?.game ?? ""}`;
  location.href = ROOMS_SITE + (location.search || newRoom);
}

/** Opens the room in the address, or asks for a name first. */
export function enterRoom() {
  if (location.hostname.endsWith(".github.io")) return goToRoomsSite();
  const saved = readStored(SEAT_KEY);
  if (saved && saved.code === codeInAddress()) return sitDown(saved);
  return showJoin();
}

export const leaveRoom = () => session?.abort();

function translatedOption(value, key) {
  const option = Object.assign(document.createElement("option"), { value });
  option.dataset.t = key;
  return option;
}

export function setUpRooms() {
  setUpDrawings();
  byId("join-form").onsubmit = join;
  byId("room-action").onclick = takeHostStep;
  byId("room-share").onclick = shareRoom;
  byId("room-share").hidden = !navigator.share;
  byId("room-game").append(...Object.keys(GAMES).map((id) => translatedOption(id, id)));
  byId("room-game").onchange = renderHostPanel;
  byId("room-deck").append(...impostorDecks.map(({ id }) => translatedOption(id, `deck-${id}`)));
  secret.onclick = () => {
    unlockSound();
    coverSecret(secret.dataset.covered !== "true");
  };
}
