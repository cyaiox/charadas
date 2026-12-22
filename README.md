# Charadas

Heads-up charades for the phone. Pick a deck, hold the phone sideways on your
forehead, and guess the word from your friends' clues. A round lasts 60 seconds.

- Tilt down: correct.
- Tilt up: pass.
- No motion sensor, or motion access denied: use the on-screen buttons.

Play it at <https://cyaiox.github.io/charadas/> or <https://charadas.fly.dev>.

## Commands

```bash
bun run dev      # serve public/ locally
bun test         # run the tests
bun run deploy   # deploy to Fly.io
```

Every push to `main` runs the tests and publishes `public/` to GitHub Pages.
Fly.io only updates when you run `bun run deploy`. Keep paths in `public/`
relative, because Pages serves the site under `/charadas/`.

Motion sensors only work over HTTPS or on `localhost`, so test tilting on a real
phone against the deployed site.

## Layout

The site is static HTML, CSS, and ES modules in `public/`, with no build step.

| File                         | Purpose                                             |
| ---------------------------- | --------------------------------------------------- |
| `public/js/decks.js`         | Decks and words. Add a deck here; nothing else changes. |
| `public/js/tilt.js`          | Turns sensor readings into poses                    |
| `public/js/controls.js`      | Tilt and button controls, with the same interface   |
| `public/js/round.js`         | Countdown, clock, and the word loop                 |
| `public/js/poster-layout.js` | Breaks and sizes words to fill the screen           |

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

The font is [Archivo](https://github.com/Omnibus-Type/Archivo), under the SIL
Open Font License in `public/fonts/LICENSE.txt`.
