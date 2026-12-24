import { DECKS, wordsIn } from "./decks.js";
import { t } from "./i18n.js";
import { byId } from "./screens.js";
import { getSettings } from "./settings.js";
import { pickWords, rememberWord } from "./words.js";

const WORDS_OFFERED = 10;

export const impostorDecks = DECKS.filter((deck) => deck.rule === "describe");

const randomDeck = () => impostorDecks[Math.floor(Math.random() * impostorDecks.length)];

function deal() {
  const deck = impostorDecks.find(({ id }) => id === byId("room-deck").value) ?? randomDeck();
  return { deck: deck.id, words: pickWords(wordsIn(deck, getSettings().language), WORDS_OFFERED) };
}

/** Impostor, as a room shows it: everyone but one player knows the word. */
export const impostor = {
  image: "disguised",
  minPlayers: 3,
  usesDeck: true,
  hostStep: { clues: "openVote" },
  voteTitle: "voteTitle",
  deal,
  heading: ({ phase, detail }) =>
    phase === "clues" ? t(`deck-${detail.deck}`) : t(detail.result.caught ? "caught" : "escaped"),
  note: ({ detail }, { nameOf }) => t("starter", { name: nameOf(detail.starter) }),
  status: (_, { isHost, host }) => (isHost ? t("hostOpensVote") : t("waitForVote", { host })),
  coveredHelp: "showSecret",
  secret: ({ detail }) =>
    detail.impostor
      ? { title: t("youAreTheImpostor"), help: t("impostorHelp") }
      : { title: t("yourWord"), word: detail.word, help: t("wordHelp") },
  result({ detail }, { nameOf }) {
    rememberWord(detail.result.word);
    return {
      lead: t("itWas", { name: nameOf(detail.result.impostor) }),
      note: t("wordWas"),
      word: detail.result.word,
    };
  },
  playerDetail: () => "",
};
