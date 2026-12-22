import { canVibrate, vibrate } from "./haptics.js";
import { translatePage } from "./i18n.js";
import { LANGUAGES, ROUND_OPTIONS, getSettings, saveSettings } from "./settings.js";

const LANGUAGE_NAMES = { es: "Español", en: "English" };

const byId = (id) => document.getElementById(id);

function choice(name, value, label, onChoose) {
  const option = byId("choice").content.cloneNode(true);
  const input = option.querySelector("input");
  input.name = name;
  input.value = value;
  input.checked = value === getSettings()[name];
  input.onchange = () => {
    saveSettings({ [name]: value });
    onChoose?.();
  };
  option.querySelector("span").textContent = label;
  return option;
}

function languageChoice(language) {
  const option = choice("language", language, LANGUAGE_NAMES[language], translatePage);
  option.querySelector("label").lang = language;
  return option;
}

export function setUpSettings() {
  byId("language-options").append(...LANGUAGES.map(languageChoice));
  byId("round-options").append(...ROUND_OPTIONS.map((seconds) => choice("seconds", seconds, seconds)));
  byId("vibration-setting").hidden = !canVibrate();
  byId("no-vibration").hidden = canVibrate();
  const toggle = byId("vibration");
  toggle.checked = getSettings().vibration;
  toggle.onchange = () => {
    saveSettings({ vibration: toggle.checked });
    vibrate("correct");
  };
}
