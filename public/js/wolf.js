import { runClock } from "./clock.js";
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
    if (phase !== "day") return;
    const setClock = runClock(byId("day-clock"), signal, (left) => left === 0 && playCue("timeUp"));
    setClock(detail.secondsLeft * 1000);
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
