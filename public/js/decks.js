import en from "./decks/en.js";
import es from "./decks/es.js";

const SUN = "#ffd84d";
const ROSE = "#ff9ec4";
const AQUA = "#7fe3de";
const PEACH = "#ffb273";
const SKY = "#a9d6ff";
const LILAC = "#cdb8ff";

const WORDS = { en, es };

export const DECKS = [
  { id: "remix", image: "mirror-ball", color: LILAC, rule: "anything" },
  { id: "animals", image: "lion", color: AQUA, rule: "describe" },
  { id: "food", image: "taco", color: ROSE, rule: "describe" },
  { id: "movies", image: "popcorn", color: SUN, rule: "describe" },
  { id: "disney", image: "castle", color: SKY, rule: "describe" },
  { id: "series", image: "television", color: PEACH, rule: "describe" },
  { id: "mime", image: "masks", color: LILAC, rule: "mime" },
  { id: "celebrities", image: "star-struck", color: AQUA, rule: "describe" },
  { id: "songs", image: "microphone", color: SUN, rule: "hum" },
  { id: "characters", image: "superhero", color: SKY, rule: "describe" },
  { id: "cartoons", image: "crayon", color: ROSE, rule: "describe" },
  { id: "games", image: "video-game", color: PEACH, rule: "describe" },
  { id: "sports", image: "soccer-ball", color: SUN, rule: "describe" },
  { id: "objects", image: "umbrella", color: AQUA, rule: "describe" },
  { id: "jobs", image: "helmet", color: SKY, rule: "describe" },
  { id: "places", image: "globe", color: LILAC, rule: "describe" },
  { id: "sayings", image: "parrot", color: PEACH, rule: "saying" },
  { id: "christmas", image: "christmas-tree", color: ROSE, rule: "describe" },
];

/** Lists a deck's words in one language; Remix holds the words of every deck. */
export const wordsIn = (deck, language) =>
  deck.id === "remix"
    ? [...new Set(Object.values(WORDS[language]).flat())]
    : WORDS[language][deck.id];
