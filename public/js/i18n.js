import { MESSAGES } from "./messages.js";
import { getSettings } from "./settings.js";

/** Returns a text in the player's language, filling in its {placeholders}. */
export const t = (key, values = {}) =>
  MESSAGES[getSettings().language][key]?.replace(/\{(\w+)\}/g, (_, name) => values[name]);

/** Puts the player's language on every element that has a data-t key. */
export function translatePage() {
  document.documentElement.lang = getSettings().language;
  document.title = t("title");
  for (const element of document.querySelectorAll("[data-t]")) element.textContent = t(element.dataset.t);
}
