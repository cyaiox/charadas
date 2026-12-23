import { playCue } from "./cues.js";
import { t } from "./i18n.js";
import { byId } from "./screens.js";

const ROLE_IMAGES = { wolf: "wolf", seer: "crystal-ball", villager: "house" };

const otherWolves = ({ detail, you }) => (detail.pack ?? []).filter((id) => id !== you);

function nightHelp(view, { listed }) {
  const pack = otherWolves(view);
  const task = t(`night-${view.detail.role}`);
  return pack.length > 0 ? `${t("yourPack", { names: listed(pack) })} ${task}` : task;
}

function dayHelp(view, { nameOf, listed }) {
  const { clue, yourPick } = view.detail;
  const pack = otherWolves(view);
  const learned = t(`clue-${clue}`, { name: nameOf(yourPick) });
  return pack.length > 0 ? `${learned} ${t("yourPack", { names: listed(pack) })}` : learned;
}

function runDayClock(secondsLeft, signal) {
  const clock = byId("day-clock");
  const deadline = Date.now() + secondsLeft * 1000;
  let ticking;
  const tick = () => {
    const left = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
    clock.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
    if (left > 0) return;
    clearInterval(ticking);
    if (secondsLeft > 0) playCue("timeUp");
  };
  ticking = setInterval(tick, 250);
  signal.addEventListener("abort", () => clearInterval(ticking));
  tick();
}

/** Werewolf, as a room shows it: one night, one talk, and one vote. */
export const wolf = {
  image: "wolf",
  minPlayers: 4,
  hostStep: { night: "endNight", day: "openVote" },
  voteTitle: "wolfVoteTitle",
  deal: () => ({}),
  heading({ phase, detail }) {
    if (phase === "night") return t("nightTitle");
    if (phase === "day") return t("dayTitle");
    return t(detail.result.villageWon ? "villageWon" : "wolvesWon");
  },
  note: ({ phase }) => t(phase === "night" ? "nightNote" : "dayNote"),
  status({ phase, detail, voters }, { isHost, host }) {
    if (phase === "night") return t("picked", { count: detail.picked, total: voters });
    return isHost ? t("hostEndsDay") : t("waitForDayVote", { host });
  },
  coveredHelp: "showRole",
  secret: (view, names) => ({
    image: ROLE_IMAGES[view.detail.role],
    title: t(`you-${view.detail.role}`),
    help: view.phase === "night" ? nightHelp(view, names) : dayHelp(view, names),
  }),
  nightTargets: ({ players, detail, you }) =>
    players.filter(({ id, playing }) => playing && id !== you && !detail.pack?.includes(id)),
  enterPhase({ phase, detail }, signal) {
    if (phase === "day") runDayClock(detail.secondsLeft, signal);
  },
  result({ detail }, { listed }) {
    const wolves = Object.entries(detail.result.roles).filter(([, role]) => role === "wolf");
    const names = listed(wolves.map(([id]) => Number(id)));
    return { lead: t(wolves.length === 1 ? "wolfWas" : "wolvesWere", { names }) };
  },
  playerDetail: ({ detail }, player) => {
    const role = detail.result?.roles[player.id];
    return role ? t(`role-${role}`) : "";
  },
};
