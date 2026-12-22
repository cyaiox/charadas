import { canVibrate, vibrate } from "./haptics.js";
import { ROUND_OPTIONS, getSettings, saveSettings } from "./settings.js";

const roundOptions = document.getElementById("round-options");
const vibrationToggle = document.getElementById("vibration");
const homeSeconds = document.getElementById("home-seconds");

function showSeconds() {
  homeSeconds.textContent = getSettings().seconds;
}

function roundOption(seconds) {
  const input = Object.assign(document.createElement("input"), {
    type: "radio",
    name: "seconds",
    value: seconds,
    checked: seconds === getSettings().seconds,
  });
  input.onchange = () => {
    saveSettings({ seconds });
    showSeconds();
  };
  const label = document.createElement("label");
  label.append(input, String(seconds));
  return label;
}

export function setUpSettings() {
  roundOptions.append(...ROUND_OPTIONS.map(roundOption));
  showSeconds();
  document.getElementById("vibration-setting").hidden = !canVibrate();
  document.getElementById("no-vibration").hidden = canVibrate();
  vibrationToggle.checked = getSettings().vibration;
  vibrationToggle.onchange = () => {
    saveSettings({ vibration: vibrationToggle.checked });
    vibrate("correct");
  };
}
