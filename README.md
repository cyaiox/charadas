# Charadas

Quick party games for the phone, in Spanish and English. Open the page, pick a
game, and play:

- **Charadas**, one phone for everyone, 2 or more people. Hold the phone sideways
  on your forehead and guess the word from your friends' clues. Tilt down for
  correct and up to pass, or use the on-screen buttons.
- **Cultura chupística** (Categories in English), one phone in the middle, 2 or more
  people. Add the names in seating order, and the game gives a topic. On their turn,
  each player names something from it and taps their name. Anyone who is slow,
  repeats, or gets it wrong is out, and the last one left wins. Turns start at 8
  seconds and shrink to 3.
- **Impostor**, everyone on their own phone, 3 to 12 people. Everyone sees the
  word except one person. Each player says one word as a clue, then all vote.
- **Hombre lobo** (Werewolf), everyone on their own phone, 4 to 12 people. One
  night, three minutes of talk, and one vote. At night everyone picks someone:
  wolves scare a person so they see nothing, the seer learns if a person is a
  wolf, and villagers learn if a person left home. Only wolves and the seer leave
  home.

- **Batalla naval** (Sea Battle), everyone on their own phone, 2 to 12 people in two
  teams. Everyone captains at least one ship, and every ship fires once per round.
  Teammates see each other's targets, and all ships fire together after 20 seconds,
  or 3 seconds after the last one aims. The first team to sink the enemy fleet wins.
- **¡Te pasaste!** (Too Far!), everyone on their own phone, 3 to 12 people. Eight
  questions with a number for an answer, or six from 7 people, half of them about the
  people playing. One person at a time says a higher number or gets off, and only
  their phone has buttons. The answer appears after three rounds of turns, or two when
  more than 4 people take turns. If the last number held, its owner wins 4 coins and
  everyone aboard wins 2. If it went over, everyone aboard loses 2 and those who got
  off win 2.

- **Dibujo descompuesto** (Broken Drawings), everyone on their own phone, 2 to 12
  people, without talking. Everyone writes something strange, or picks an idea, for the
  next person to draw in 60 seconds. The one after that writes what they see in 30, the
  next one draws that, and so on. At the end every phone shows how each word changed,
  with a GIF to share. A drawing that was understood gives a point to whoever drew it
  and another to whoever guessed it.

- **Ocho loco** (Crazy Eights), everyone on their own phone, 2 to 12 people, without
  talking. Play a card with the same color, number, or symbol as the last one, or take
  one. Special cards skip someone, reverse the turns, give 2 cards to a person you
  choose, or swap your whole hand with theirs, and an 8 fits on anything and picks the
  color. The first one without cards wins 2 points.

The host can switch the room to another game without sharing the code again.

Play at <https://charadas.fly.dev>. <https://cyaiox.github.io/charadas/> has
Charadas too, and sends you to Fly.io for games with rooms.

## Commands

```bash
bun install      # install Tailwind
bun run dev      # run the server on :8080 and rebuild the styles on change
bun run build    # build public/styles.css and the offline worker
bun run test     # run the JavaScript and Go tests
bun run deploy   # deploy to Fly.io
```

Every push to `main` runs the tests and publishes `public/` to GitHub Pages.
Fly.io only updates when you run `bun run deploy`. Keep paths in `public/`
relative, because Pages serves the site under `/charadas/`.

Motion sensors only work over HTTPS or on `localhost`, so test tilting on a real
phone against the deployed site.

## Rooms

The Go server in `server/` serves the site and keeps rooms in memory.

- **One machine only.** Rooms live in that machine's memory, so a deploy closes
  them, and a second machine would not see them. An empty room is forgotten after
  30 minutes.
- Phones follow a room with Server-Sent Events and act with plain POST requests.
  The browser reconnects by itself after a screen lock.
- Each phone only receives what its player may know: the impostor's phone never
  gets the word before the result.
- The host is the connected player who joined first, so the role passes on when
  their phone drops off.
- The host's phone offers ten words it has not seen, and the server picks one. The
  server has no word lists.
- Joining with the name of a disconnected player takes back that seat and score.
- To add a game with rooms, implement `Game` in the server and list it in `games`,
  then add its module to `GAMES` in `room-screen.js`.
- Hombre lobo has one wolf for 4 to 6 players, two for 7 to 9, and three from 10. In
  simulations with wolves that adapt their lies, the village won 55 to 70% of the
  rounds, so a win is worth 2 points to a wolf and 1 to a villager.
- In Batalla naval both fleets have as many ships as the larger team has players,
  and at least 4, so uneven teams fire the same number of shots. A sunk ship keeps
  firing, so nobody sits out. Ships never touch each other. In simulations a battle
  took about 10 rounds with 4 ships and 7 with 6.
- In ¡Te pasaste! up to four players first write a secret answer about themselves, in
  45 seconds; trivia replaces the ones that never come. The first number has 20
  seconds and every other turn has 15. Anyone who runs out of time gets off, and has
  only 5 seconds in their next turn, so a phone left on the table doesn't slow the
  game down. In simulations where players learn from each round, the last number went
  over in 20 to 45% of them, and always getting off won less than playing. The
  host's phone sends the questions with their answers, and the server only shows an
  answer at the reveal.
- In Dibujo descompuesto a chain passes through everyone once, or through six people in
  larger groups. With two people nobody could guess a word they had written, so the
  game gives the words, and players can swap them. When
  the time is up the phones send what they have, and the server waits 3 seconds for
  it. A missing page stays empty, and the next step doesn't wait for whoever missed
  it. A drawing is a list of strokes, and phones drop the points that don't change its
  shape before sending it.
- People who don't draw can add circles, squares, rectangles, and triangles. A new one
  comes selected: drag it to move it, and drag a corner to stretch it. The colors
  change the outline of the selected shape, and tapping another shape selects that one.
- The bucket fills the shape under the finger, or a hand-drawn line whose ends nearly
  meet. Anywhere else it paints the whole background. It does not fill the space
  between separate lines.
- A guess counts as understood if it has two thirds of the words the artist was told to
  draw, ignoring accents, plurals, and small words.
- Each phone makes the GIFs itself, with 64 colors, so nothing is uploaded.
- In Ocho loco everyone gets 7 cards, or 5 from 7 people, with a deck for every 6. In
  simulations a game took 30 to 65 turns. A turn has 20 seconds, and whoever runs out
  of time takes a card and has only 5 in their next turn. Each color has its own mark,
  so nobody needs to tell the colors apart.
- A game with a clock implements `Clocked`. The server ends the turn when the time is
  up, even if every phone is asleep.

| File                  | Purpose                                      |
| --------------------- | -------------------------------------------- |
| `server/room.go`      | Players, seats, and the host                 |
| `server/game.go`      | What every game shares: dealing and the vote |
| `server/impostor.go`  | Rules and scores of Impostor                 |
| `server/wolf.go`      | Rules and scores of Hombre lobo              |
| `server/naval.go`     | Rules and scores of Batalla naval            |
| `server/overshoot.go` | Rules and scores of ¡Te pasaste!             |
| `server/drawings.go`  | Rules and scores of Dibujo descompuesto      |
| `server/cards.go`     | Rules and scores of Ocho loco                |
| `server/view.go`      | What each player's phone may know            |
| `server/api.go`       | HTTP routes, live updates, and the QR code   |
| `server/site.go`      | Static files, compressed when possible       |

## Offline

`scripts/build-offline.js` lists every public file in `public/sw.js`, so Charadas
opens and plays without a connection after the first visit. Phones load the saved
version first; a new version arrives in the background and appears the next time
the page opens on the hub.

## Layout

The site is static HTML and ES modules in `public/`. Tailwind builds
`styles/app.css` into `public/styles.css`, which is not committed.

| File                         | Purpose                                             |
| ---------------------------- | --------------------------------------------------- |
| `public/js/main.js`          | The hub, and what Back does                         |
| `public/js/charades.js`      | Screens of Charadas                                 |
| `public/js/culture.js`       | Screens and turns of Cultura chupística             |
| `public/js/topics.js`        | Its topics in every language                        |
| `public/js/turns.js`         | Turn order, who is out, and the length of a turn    |
| `public/js/room-screen.js`   | Screens of a room, shared by its games              |
| `public/js/impostor.js`      | What a room shows for Impostor                      |
| `public/js/wolf.js`          | What a room shows for Hombre lobo                   |
| `public/js/naval.js`         | What a room shows for Batalla naval                 |
| `public/js/sea.js`           | What each cell of the sea shows                     |
| `public/js/overshoot.js`     | What a room shows for ¡Te pasaste!                  |
| `public/js/drawings.js`      | What a room shows for Dibujo descompuesto           |
| `public/js/cards.js`         | What a room shows for Ocho loco                     |
| `public/js/card-faces.js`    | Card colors and special cards, and sorting a hand   |
| `public/js/sketchpad.js`     | Draws with a finger, and shows drawings             |
| `public/js/strokes.js`       | Paper size, pens, and lighter strokes               |
| `public/js/shapes.js`        | Moves and stretches shapes                          |
| `public/js/notebook-gif.js`  | Turns a finished notebook into an animation         |
| `public/js/gif.js`           | Writes GIF files                                    |
| `public/js/questions.js`     | Its questions in every language                     |
| `public/js/raises.js`        | Numbers to say with one tap, and reading typed ones |
| `public/js/clock.js`         | Countdown of a turn in a room                       |
| `public/js/rooms-api.js`     | Talks to the server                                 |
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

## Questions

- `questions.js` has the trivia of ¡Te pasaste!, with one answer shared by every
  language, and the questions about players, with `{name}` where the name goes.
- Only add trivia whose answer is a whole number that will not change. Each answer
  was checked against Wikipedia or worked out. Leave out records that can be
  broken, and facts where sources disagree.
- Personal questions need an answer the player knows or can look up right away.
  Players can swap a question they would rather not answer.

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
  the hub, home, instructions, and results screens.
- Browser Back always goes one screen up: from a round to the decks, and from the
  decks or a room to the hub.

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
