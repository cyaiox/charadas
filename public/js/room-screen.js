import { DECKS, wordsIn } from "./decks.js";
import { t } from "./i18n.js";
import { act, createRoom, followRoom, joinRoom, seatExists } from "./rooms-api.js";
import { byId, keepScreenOn, show } from "./screens.js";
import { getSettings } from "./settings.js";
import { readStored, writeStored } from "./storage.js";
import { pickWords, rememberWord } from "./words.js";

const SEAT_KEY = "charadas-seat";
const NAME_KEY = "charadas-name";
const ROOMS_SITE = "https://charadas.fly.dev/";
const MIN_PLAYERS = 3;
const WORDS_OFFERED = 10;
const HOST_ACTIONS = { lobby: "start", clues: "openVote", vote: "closeVote", result: "start" };
const HOST_LABELS = { lobby: "start", clues: "openVote", vote: "closeVote", result: "again" };

const room = byId("room");
const secret = byId("secret");
const impostorDecks = DECKS.filter((deck) => deck.rule === "describe");

let session;
let seat;
let view;

const codeInAddress = () => new URLSearchParams(location.search).get("room")?.toUpperCase() ?? "";
const nameOf = (id) => view.players.find((player) => player.id === id)?.name ?? "";
const isHost = () => view.you === view.host;

function showError(id, error) {
  byId(id).textContent = error ? t(`error-${error.message}`) ?? t("error-unknown") : "";
}

function showJoin(error) {
  const code = codeInAddress();
  const entering = Boolean(code) || history.state?.mode === "enter";
  byId("join").dataset.mode = entering ? "enter" : "create";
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
  } catch (error) {
    showError("room-error", error);
  }
}

function hostAction() {
  if (HOST_ACTIONS[view.phase] !== "start") return send({ type: HOST_ACTIONS[view.phase] });
  const deck =
    impostorDecks.find(({ id }) => id === byId("room-deck").value) ??
    impostorDecks[Math.floor(Math.random() * impostorDecks.length)];
  return send({
    type: "start",
    deck: deck.id,
    words: pickWords(wordsIn(deck, getSettings().language), WORDS_OFFERED),
  });
}

function heading() {
  const { phase, code, deck, result } = view;
  if (phase === "lobby") return t("roomName", { code });
  if (phase === "clues") return t(`deck-${deck}`);
  if (phase === "vote") return t("voteTitle");
  return t(result.caught ? "caught" : "escaped");
}

function status() {
  const host = nameOf(view.host);
  const missing = MIN_PLAYERS - view.players.filter((player) => player.connected).length;
  if (view.phase === "vote") return t("voted", { count: view.voted, total: view.voters });
  if (view.phase === "clues") return isHost() ? t("hostOpensVote") : t("waitForVote", { host });
  if (missing > 0) return t(missing === 1 ? "missingOne" : "missingMany", { count: missing });
  return isHost() ? "" : t("waitForHost", { host });
}

function playerRow(player) {
  const row = byId("player-row").content.cloneNode(true);
  const [name, detail, score] = row.querySelectorAll("span");
  name.textContent = player.id === view.you ? t("you", { name: player.name }) : player.name;
  const target = view.result?.votes[player.id];
  if (target) detail.textContent = t("votedFor", { name: nameOf(target) });
  else if (!player.connected) detail.textContent = t("disconnected");
  else if (player.id === view.host && view.phase === "lobby") detail.textContent = t("host");
  score.textContent = view.round > 0 ? t(player.score === 1 ? "pointsOne" : "pointsMany", { count: player.score }) : "";
  return row;
}

function voteOption(player) {
  const option = byId("vote-option").content.cloneNode(true);
  const input = option.querySelector("input");
  input.value = player.id;
  input.checked = player.id === view.yourVote;
  input.onchange = () => send({ type: "vote", target: player.id });
  option.querySelector("span").textContent = player.name;
  return option;
}

function coverSecret(covered) {
  secret.dataset.covered = covered;
  byId("secret-title").textContent = covered ? "" : t(view.impostor ? "youAreTheImpostor" : "yourWord");
  byId("secret-word").textContent = covered || view.impostor ? "" : view.word;
  byId("secret-help").textContent = covered ? t("showSecret") : t(view.impostor ? "impostorHelp" : "wordHelp");
}

function startPhase() {
  byId("room-title").textContent = heading();
  if (view.phase === "lobby") byId("room-qr").src = `api/rooms/${view.code}/qr.svg`;
  if (view.phase === "clues") {
    secret.hidden = !view.playing;
    byId("late").hidden = view.playing;
    byId("starter").textContent = t("starter", { name: nameOf(view.starter) });
    coverSecret(true);
  }
  if (view.phase === "vote") {
    const others = view.players.filter((player) => player.playing && player.id !== view.you);
    byId("vote-options").replaceChildren(...(view.playing ? others.map(voteOption) : []));
  }
  if (view.phase === "result") {
    byId("result-impostor").textContent = t("itWas", { name: nameOf(view.result.impostor) });
    byId("result-word").textContent = view.result.word;
    rememberWord(view.result.word);
  }
}

function render(newView) {
  const isNewPhase = view?.phase !== newView.phase || view?.round !== newView.round;
  view = newView;
  room.dataset.phase = view.phase;
  room.dataset.host = isHost();
  if (isNewPhase) startPhase();
  byId("room-players").replaceChildren(
    ...[...view.players].sort((a, b) => b.score - a.score).map(playerRow),
  );
  byId("room-status").textContent = status();
  const action = byId("room-action");
  action.textContent = t(HOST_LABELS[view.phase]);
  action.disabled =
    HOST_ACTIONS[view.phase] === "start" &&
    view.players.filter((player) => player.connected).length < MIN_PLAYERS;
  if (room.hidden || isNewPhase) show("room");
}

const shareRoom = () => navigator.share({ url: location.href }).catch(() => {});

/** Opens the room in the address, or asks for a name first. */
export function enterRoom() {
  if (location.hostname.endsWith(".github.io")) {
    const newRoom = history.state?.mode === "enter" ? "" : "?room=";
    location.href = ROOMS_SITE + (location.search || newRoom);
    return;
  }
  const saved = readStored(SEAT_KEY);
  if (saved && saved.code === codeInAddress()) sitDown(saved);
  else showJoin();
}

export const leaveRoom = () => session?.abort();

export function setUpRooms() {
  byId("join-form").onsubmit = join;
  byId("room-action").onclick = hostAction;
  byId("room-share").onclick = shareRoom;
  byId("room-share").hidden = !navigator.share;
  secret.onclick = () => coverSecret(secret.dataset.covered !== "true");
  for (const deck of impostorDecks) {
    const option = Object.assign(document.createElement("option"), { value: deck.id });
    option.dataset.t = `deck-${deck.id}`;
    byId("room-deck").append(option);
  }
}
