import { leaveCharades, setUpCharades, showDecks } from "./charades.js";
import { leaveCulture, setUpCulture, showPlayers } from "./culture.js";
import { translatePage } from "./i18n.js";
import { enterRoom, leaveRoom, setUpRooms } from "./room-screen.js";
import { useOffline } from "./offline.js";
import { byId, show } from "./screens.js";
import { setUpSettings } from "./settings-screen.js";

const SCREENS = {
  hub: () => show("hub"),
  charades: showDecks,
  play: showDecks,
  culture: showPlayers,
  room: enterRoom,
};

const RELOADABLE = ["hub", "charades", "join", "room"];

function showCurrent() {
  leaveCharades();
  leaveCulture();
  leaveRoom();
  (SCREENS[history.state?.screen] ?? SCREENS.hub)();
}

function open(state) {
  history.pushState(state, "");
  showCurrent();
}

function putHubBehindInvitation() {
  const invitation = location.search;
  if (history.state || !invitation.includes("room=")) return;
  history.replaceState({ screen: "hub" }, "", location.pathname);
  history.pushState({ screen: "room" }, "", invitation);
}

window.addEventListener("popstate", showCurrent);
byId("open-charades").onclick = () => open({ screen: "charades" });
byId("open-culture").onclick = () => open({ screen: "culture" });
byId("open-impostor").onclick = () => open({ screen: "room", mode: "create", game: "impostor" });
byId("open-wolf").onclick = () => open({ screen: "room", mode: "create", game: "wolf" });
byId("open-naval").onclick = () => open({ screen: "room", mode: "create", game: "naval" });
byId("open-code").onclick = () => open({ screen: "room", mode: "enter" });
for (const button of document.querySelectorAll("[data-back]")) button.onclick = () => history.back();
for (const button of document.querySelectorAll("[data-settings]")) {
  button.onclick = () => byId("settings").showModal();
}

setUpCharades();
setUpCulture();
setUpRooms();
setUpSettings();
translatePage();
putHubBehindInvitation();
showCurrent();
useOffline(() => RELOADABLE.some((id) => !byId(id).hidden));
