# Charadas

Heads-up charades for the phone. Pick a deck, hold the phone sideways on your
forehead, and guess the word from your friends' clues. Rounds last 60
seconds; change that under Ajustes.

- Tilt down: correct.
- Tilt up: pass.
- No motion sensor, or motion access denied: use the on-screen buttons.

Play it at <https://cyaiox.github.io/charadas/> or <https://charadas.fly.dev>.

## Commands

```bash
bun install      # install Tailwind
bun run dev      # serve public/ locally and rebuild the styles on change
bun run build    # build public/styles.css
bun test         # run the tests
bun run deploy   # deploy to Fly.io
```

Every push to `main` runs the tests, builds the styles, and publishes `public/`
to GitHub Pages.
Fly.io only updates when you run `bun run deploy`. Keep paths in `public/`
relative, because Pages serves the site under `/charadas/`.

Motion sensors only work over HTTPS or on `localhost`, so test tilting on a real
phone against the deployed site.

## Layout

The site is static HTML and ES modules in `public/`. Tailwind builds
`styles/app.css` into `public/styles.css`, which is not committed.

| File                         | Purpose                                             |
| ---------------------------- | --------------------------------------------------- |
| `public/js/decks.js`         | Decks: color, picture, and rule                     |
| `public/js/decks/`           | Words of every deck, one file per language          |
| `public/js/messages.js`      | Texts of the interface in every language            |
| `public/js/words.js`         | Deals words without repeating them                  |
| `public/js/tilt.js`          | Turns sensor readings into poses                    |
| `public/js/controls.js`      | Tilt and button controls, with the same interface   |
| `public/js/round.js`         | Countdown, clock, and the word loop                 |
| `public/js/settings.js`      | Round length and vibration, saved in the browser    |
| `public/js/haptics.js`       | Vibration patterns for each cue                     |
| `public/js/fit-text.js`      | Shows a word as large as its box allows             |
| `styles/app.css`             | Colors, font, and the shared button and face styles |

## Words

- A word that has been shown does not come back, in any deck, even after a
  reload. The browser remembers the words, so each phone keeps its own list.
- When a deck runs out, the half that was shown longest ago returns.
- Remix is built from every other deck, so new words join it automatically.

## Languages

- The game is in Spanish and English. It starts in the browser's language, or in
  Spanish if the browser uses neither. Players can change it under Ajustes.
- Each language has its own word lists, because sayings, songs, and celebrities
  do not translate.
- `index.html` has no text of its own: a `data-t` key points to `messages.js`. The
  tests fail when a text is missing in one language.

## Design

- To add a deck, add it to `decks.js` with one of the colors at the top of the
  file, put a 256 px picture in `public/img/`, and add its name and words in every
  language. The tests check that the
  picture exists and that the color has at least 7:1 contrast with the text.
- The face with a phone on its forehead is the `.player` style. It appears on
  the home, instructions, and results screens.
- Browser Back always returns to the deck list and stops the round.

## Motion

- Poses come from the gravity vector, not from raw `beta` and `gamma`. Those
  angles jump when the phone is vertical, which is where it sits on a forehead.
- A tilt counts past about 40 degrees. The next word appears once the phone is
  back within about 20 degrees of vertical. Both limits are at the top of
  `tilt.js`.
- Browsers can stay silent while the phone is still, so the tracker keeps the
  latest reading and checks it first.
- With rotation lock on, the page stays portrait. The game reads gravity and
  turns the stage itself.

## Vibration

Vibration works in Chrome and Samsung Internet on Android. Firefox and Safari
have no vibration support, so the settings screen shows a note there and the
game relies on sound.

## Credits

- Font: [Fredoka](https://github.com/hafontia/Fredoka-One), SIL Open Font
  License, in `public/fonts/LICENSE.txt`.
- Pictures: [Fluent Emoji](https://github.com/microsoft/fluentui-emoji) by
  Microsoft, MIT License, in `public/img/LICENSE-fluent-emoji.txt`.
- Icons: [Lucide](https://lucide.dev), ISC License, in
  `public/img/LICENSE-lucide.txt`.
