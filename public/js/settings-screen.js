import { canVibrate, vibrate } from "./haptics.js";
import { ROUND_OPTIONS, getSettings, saveSettings } from "./settings.js";

const byId = (id) => document.getElementById(id);

function roundOption(seconds) {
  const option = byId("round-option").content.cloneNode(true);
  const input = option.querySelector("input");
  input.value = seconds;
  input.checked = seconds === getSettings().seconds;
  input.onchange = () => saveSettings({ seconds });
  option.querySelector("span").textContent = seconds;
  return option;
}

export function setUpSettings() {
  byId("round-options").append(...ROUND_OPTIONS.map(roundOption));
  byId("vibration-setting").hidden = !canVibrate();
  byId("no-vibration").hidden = canVibrate();
  const toggle = byId("vibration");
  toggle.checked = getSettings().vibration;
  toggle.onchange = () => {
    saveSettings({ vibration: toggle.checked });
    vibrate("correct");
  };
}
