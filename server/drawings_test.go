package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
	"testing/synctest"
	"time"
)

var line = []Stroke{{Color: 1, Points: []int{0, 0, 1000, 1000}}}

func nouns(count int) []string {
	var nouns []string
	for number := range count {
		nouns = append(nouns, fmt.Sprintf("noun%d", number))
	}
	return nouns
}

type studio struct {
	room *Room
	game *Drawings
}

func newStudio(t *testing.T, count int) studio {
	t.Helper()
	room := roomWith(t, sailors[:count]...)
	if err := room.act(room.host(), Action{Type: "start", Game: "drawings", Words: nouns(3 * count)}); err != nil {
		t.Fatalf("start: %v", err)
	}
	return studio{room, room.game.(*Drawings)}
}

// written starts a game where everyone has written "idea of" and their name.
func written(t *testing.T, count int) studio {
	t.Helper()
	s := newStudio(t, count)
	for _, player := range s.room.players {
		s.write(t, player, "idea of "+player.name)
	}
	return s
}

func (s studio) write(t *testing.T, player *Player, text string) {
	t.Helper()
	if err := s.room.act(player, Action{Type: "write", Text: text}); err != nil {
		t.Fatalf("%s writes %q: %v", player.name, text, err)
	}
}

func (s studio) detail(player *Player) DrawingsDetail {
	return s.room.view(player).Detail.(DrawingsDetail)
}

func (s studio) draw(t *testing.T, player *Player, drawing []Stroke) {
	t.Helper()
	if err := s.room.act(player, Action{Type: "draw", Drawing: drawing}); err != nil {
		t.Fatalf("%s draws: %v", player.name, err)
	}
}

func (s studio) guess(t *testing.T, player *Player, text string) {
	t.Helper()
	if err := s.room.act(player, Action{Type: "guess", Text: text}); err != nil {
		t.Fatalf("%s writes %q: %v", player.name, text, err)
	}
}

func (s studio) ring() { s.room.ring(time.Now().Add(time.Hour)) }

// signed is a drawing that says who made it.
func signed(player *Player) []Stroke {
	return []Stroke{{Color: 2, Wide: true, Points: []int{player.id, player.id}}}
}

func TestEveryPagePassesToSomeoneElse(t *testing.T) {
	const w, d, g = phaseWrite, phaseDraw, phaseGuess
	for count, phases := range map[int][]string{2: {d, g}, 3: {w, d, g}, 4: {w, d, g, d}, 5: {w, d, g, d, g}, 6: {w, d, g, d, g, d}, 12: {w, d, g, d, g, d}} {
		s := newStudio(t, count)
		for index, phase := range phases {
			if view := s.detail(s.room.host()); s.room.phase() != phase || view.Step != index+1 || view.Steps != len(phases) {
				t.Fatalf("%d players: phase %q, step %d of %d, want %q, %d of %d", count, s.room.phase(), view.Step, view.Steps, phase, index+1, len(phases))
			}
			for _, player := range s.room.players {
				switch phase {
				case w:
					s.write(t, player, "idea of "+player.name)
				case d:
					s.draw(t, player, signed(player))
				case g:
					if artist := s.detail(player).Drawing[0].Points[0]; artist == player.id {
						t.Errorf("%d players: %s guesses their own drawing", count, player.name)
					}
					s.guess(t, player, fmt.Sprintf("guess by %d", player.id))
				}
			}
		}
		if s.room.phase() != phaseAlbum {
			t.Fatalf("%d players: phase %q at the end", count, s.room.phase())
		}
		starts := map[string]bool{}
		for _, chain := range s.game.chains {
			starts[chain[0].Text] = true
			authors := map[int]bool{}
			for _, page := range chain {
				if page.Player != 0 {
					authors[page.Player] = true
				}
			}
			if len(authors) != len(phases) {
				t.Errorf("%d players: a chain of %d pages by %d people, want %d", count, len(chain), len(authors), len(phases))
			}
		}
		if len(starts) != count {
			t.Errorf("%d players: %d different words", count, len(starts))
		}
	}
}

func TestSomeoneElseDrawsWhatYouWrite(t *testing.T) {
	s := written(t, 4)
	for round := range 2 {
		drawn := map[string]bool{}
		for _, player := range s.room.players {
			word := s.detail(player).Word
			if drawn[word] || word == "" || strings.HasSuffix(word, player.name) {
				t.Errorf("round %d: %s has to draw %q", round, player.name, word)
			}
			drawn[word] = true
			s.draw(t, player, signed(player))
		}
		if round == 1 {
			break
		}
		for _, player := range s.room.players {
			s.guess(t, player, "  guess by "+player.name+" ")
		}
	}
}

func TestIdeasForTheFirstWord(t *testing.T) {
	s := newStudio(t, 3)
	seen := map[string]bool{}
	for _, player := range s.room.players {
		for _, idea := range s.detail(player).Ideas {
			seen[idea] = true
		}
	}
	if len(seen) != 9 {
		t.Errorf("%d different ideas for three people, want 9", len(seen))
	}
	ana, beto := s.room.players[0], s.room.players[1]
	idea := s.detail(beto).Ideas[0]
	s.write(t, ana, " a cat on the moon ")
	if view := s.detail(ana); !view.Done || view.Word != "a cat on the moon" || view.Ideas != nil {
		t.Errorf("after writing: %+v", view)
	}
	if err := s.room.act(ana, Action{Type: "write", Text: "again"}); !errors.Is(err, errNotAllowed) {
		t.Errorf("writing twice: %v", err)
	}
	s.write(t, beto, "  ")
	s.ring()
	texts := map[string]bool{}
	for _, chain := range s.game.chains {
		texts[chain[0].Text] = true
	}
	if s.room.phase() != phaseDraw || !texts["a cat on the moon"] || !texts[idea] || texts[""] || len(texts) != 3 {
		t.Errorf("phase %q, words %v", s.room.phase(), texts)
	}
	if s.detail(ana).Ideas != nil || s.detail(ana).MaySwap {
		t.Error("ideas or swaps while drawing")
	}
}

func TestSecretsOfTheOthers(t *testing.T) {
	s := written(t, 3)
	ana, beto := s.room.players[0], s.room.players[1]
	word := s.detail(ana).Word
	s.draw(t, ana, signed(ana))
	view, _ := json.Marshal(s.room.view(beto))
	if strings.Contains(string(view), `"`+word+`"`) || strings.Contains(string(view), `"points"`) {
		t.Errorf("Beto received Ana's page: %s", view)
	}
	if view := s.detail(ana); !view.Done || !slices.Equal(view.Drawing[0].Points, []int{1, 1}) || slices.Contains(view.Waiting, ana.id) || len(view.Waiting) != 2 {
		t.Errorf("after drawing, Ana sees %+v", view)
	}
	if err := s.room.act(ana, Action{Type: "draw", Drawing: line}); !errors.Is(err, errNotAllowed) {
		t.Errorf("drawing twice: %v", err)
	}
	if err := s.room.act(beto, Action{Type: "guess", Text: "x"}); !errors.Is(err, errNotAllowed) {
		t.Errorf("guessing while others draw: %v", err)
	}
	late, _ := s.room.join("Zoe")
	late.watch()
	if err := s.room.act(late, Action{Type: "draw", Drawing: line}); !errors.Is(err, errNotAllowed) {
		t.Errorf("a late player draws: %v", err)
	}
	if view := s.detail(late); view.Word != "" || view.Drawing != nil {
		t.Errorf("a late player sees %+v", view)
	}
}

func TestSwappingTheFirstWord(t *testing.T) {
	s := newStudio(t, 2)
	ana := s.room.players[0]
	swap := func() error { return s.room.act(ana, Action{Type: "swap"}) }
	seen := map[string]bool{s.detail(ana).Word: true}
	for range 5 {
		if err := swap(); err != nil || !s.detail(ana).MaySwap {
			t.Fatalf("swap: %v", err)
		}
		seen[s.detail(ana).Word] = true
	}
	if len(seen) != 5 || seen[s.detail(s.room.players[1]).Word] {
		t.Errorf("saw %v", seen)
	}
	s.draw(t, ana, line)
	if err := swap(); !errors.Is(err, errNotAllowed) || s.detail(ana).MaySwap {
		t.Errorf("swap after drawing: %v", err)
	}
	s.draw(t, s.room.players[1], line)
	if err := swap(); !errors.Is(err, errNotAllowed) {
		t.Errorf("swap while guessing: %v", err)
	}
}

func TestTimeForEachPage(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		s := newStudio(t, 4)
		ana, dani := s.room.players[0], s.room.players[3]
		expect := func(moment string, shown int) {
			t.Helper()
			if left := s.detail(ana).MillisLeft; left != int64(shown)*1000 || time.Until(s.room.deadline()) != time.Duration(shown+3)*time.Second {
				t.Errorf("%s: %d ms on the phone, %v on the server, want %d s and 3 more", moment, left, time.Until(s.room.deadline()), shown)
			}
		}
		expect("writing", 40)
		for _, player := range s.room.players {
			s.write(t, player, "x")
		}
		expect("drawing", 60)
		for _, player := range s.room.players[:3] {
			s.draw(t, player, nil)
		}
		if s.room.phase() != phaseDraw {
			t.Fatal("the game did not wait for Dani")
		}
		time.Sleep(63 * time.Second)
		if !s.room.ring(time.Now()) || s.room.phase() != phaseGuess {
			t.Fatalf("phase %q when the time is up", s.room.phase())
		}
		expect("guessing", 30)
		if waiting := s.detail(ana).Waiting; slices.Contains(waiting, dani.id) || len(waiting) != 3 {
			t.Errorf("waiting for %v, after Dani missed a page", waiting)
		}
		s.guess(t, dani, "still here")
		for _, player := range s.room.players[:3] {
			s.guess(t, player, "")
		}
		if s.room.phase() != phaseDraw || len(s.detail(ana).Waiting) != 4 {
			t.Errorf("phase %q, waiting for %v", s.room.phase(), s.detail(ana).Waiting)
		}
	})
}

func TestMissingPagesDoNotBreakAChain(t *testing.T) {
	s := written(t, 4)
	s.ring()
	for _, player := range s.room.players {
		if view := s.detail(player); view.Drawing == nil || len(view.Drawing) != 0 {
			t.Errorf("a missing drawing is %v, want an empty sheet", view.Drawing)
		}
	}
	s.ring()
	for _, player := range s.room.players {
		if word := s.detail(player).Word; !strings.HasPrefix(word, "idea of ") {
			t.Errorf("%s has to draw %q, which nobody wrote", player.name, word)
		}
	}
	s.ring()
	if s.room.phase() != phaseAlbum || !s.room.deadline().IsZero() {
		t.Errorf("phase %q, deadline %v", s.room.phase(), s.room.deadline())
	}
}

func TestUnderstanding(t *testing.T) {
	for _, test := range []struct {
		word, guess string
		want        bool
	}{
		{"Perro", "perro", true},
		{"Perro", "  un PERRO. ", true},
		{"Perro", "perros", true},
		{"Perro", "perro salchicha", true},
		{"Camión", "camion", true},
		{"Montaña rusa", "la montana rusa", true},
		{"Montaña rusa", "montaña", false},
		{"Perro", "gato", false},
		{"Perro", "", false},
		{"The Beatles", "beatles", true},
		{"El 7", "7", true},
		{"¿?", "¿?", false},
		{"Silla de ruedas", "silla ruedas", true},
		{"Silla de ruedas", "silla de madera", false},
		{"Un gato astronauta comiendo pizza", "gato astronauta con pizza", true},
		{"Un gato astronauta comiendo pizza", "un gato con pizza", false},
	} {
		if got := understands(test.word, test.guess); got != test.want {
			t.Errorf("%q understood as %q: %v, want %v", test.word, test.guess, got, test.want)
		}
	}
}

func TestAPointForTheArtistAndOneForWhoeverUnderstood(t *testing.T) {
	s := written(t, 3)
	ana, beto := s.room.players[0], s.room.players[1]
	for _, player := range s.room.players {
		s.draw(t, player, signed(player))
	}
	words := map[int]string{}
	for _, chain := range s.game.chains {
		words[chain[1].Player] = chain[0].Text
	}
	var guesser, artist int
	for _, player := range s.room.players {
		author := s.detail(player).Drawing[0].Points[0]
		if player == beto {
			guesser, artist = player.id, author
			s.guess(t, player, words[author])
		} else {
			s.guess(t, player, "no idea")
		}
	}
	if err := s.room.act(beto, Action{Type: "next"}); !errors.Is(err, errNotAllowed) {
		t.Errorf("a guest turns the page: %v", err)
	}
	understood := 0
	for number := 1; number <= 3; number++ {
		album := s.detail(beto).Album
		if s.room.phase() != phaseAlbum || album.Number != number || album.Total != 3 || len(album.Pages) != 3 {
			t.Fatalf("album %+v", album)
		}
		if album.Pages[2].Understood {
			understood++
		}
		if beto.score != 0 {
			t.Error("points before the end")
		}
		if err := s.room.act(ana, Action{Type: "next"}); err != nil {
			t.Fatal(err)
		}
	}
	view := s.detail(ana)
	if s.room.phase() != phaseResult || understood != 1 || view.Understood != 1 || view.Drawn != 3 {
		t.Errorf("phase %q, %d understood in the album, %d of %d in the result", s.room.phase(), understood, view.Understood, view.Drawn)
	}
	for _, player := range s.room.players {
		want := 0
		if player.id == guesser || player.id == artist {
			want = 1
		}
		if player.score != want {
			t.Errorf("%s has %d points, want %d", player.name, player.score, want)
		}
	}
	if err := s.room.act(ana, Action{Type: "next"}); !errors.Is(err, errNotAllowed) {
		t.Errorf("next after the end: %v", err)
	}
}

func TestAGuessIsComparedWithWhatTheArtistWasTold(t *testing.T) {
	s := written(t, 5)
	for _, text := range []string{"gato", "gato"} {
		for _, player := range s.room.players {
			s.draw(t, player, line)
		}
		for _, player := range s.room.players {
			s.guess(t, player, text)
		}
	}
	if view := s.detail(s.room.host()); view.Album.Pages[2].Understood || !view.Album.Pages[4].Understood {
		t.Errorf("pages %+v", view.Album.Pages)
	}
}

func TestDrawingsThatAreRefused(t *testing.T) {
	many := slices.Repeat([]int{5}, maxCoordinates)
	for name, test := range map[string]struct {
		action Action
		valid  bool
	}{
		"a dot":             {Action{Type: "draw", Drawing: []Stroke{{Points: []int{0, 1000}}}}, true},
		"as much as fits":   {Action{Type: "draw", Drawing: []Stroke{{Points: many}}}, true},
		"too many points":   {Action{Type: "draw", Drawing: []Stroke{{Points: many}, {Points: []int{1, 1}}}}, false},
		"too many strokes":  {Action{Type: "draw", Drawing: slices.Repeat([]Stroke{{Points: []int{1, 1}}}, maxStrokes+1)}, false},
		"half a point":      {Action{Type: "draw", Drawing: []Stroke{{Points: []int{1, 1, 1}}}}, false},
		"a stroke of none":  {Action{Type: "draw", Drawing: []Stroke{{}}}, false},
		"outside the paper": {Action{Type: "draw", Drawing: []Stroke{{Points: []int{1, 1001}}}}, false},
		"left of the paper": {Action{Type: "draw", Drawing: []Stroke{{Points: []int{-1, 1}}}}, false},
		"an unknown colour": {Action{Type: "draw", Drawing: []Stroke{{Color: penColors, Points: []int{1, 1}}}}, false},
		"a negative colour": {Action{Type: "draw", Drawing: []Stroke{{Color: -1, Points: []int{1, 1}}}}, false},
		"a stretched shape": {Action{Type: "draw", Drawing: []Stroke{{Shape: "circle", Wide: true, Points: []int{0, 0, 1000, 5}}}}, true},
		"a filled shape":    {Action{Type: "draw", Drawing: []Stroke{{Shape: "circle", Fill: new(penColors - 1), Points: []int{0, 0, 9, 9}}}}, true},
		"a filled line":     {Action{Type: "draw", Drawing: []Stroke{{Fill: new(0), Points: []int{0, 0, 9, 9, 0, 9}}}}, true},
		"a background":      {Action{Type: "draw", Drawing: []Stroke{{Shape: "background", Fill: new(1), Points: []int{0, 0, 1000, 1000}}}}, true},
		"an unknown fill":   {Action{Type: "draw", Drawing: []Stroke{{Shape: "circle", Fill: new(penColors), Points: []int{0, 0, 9, 9}}}}, false},
		"a negative fill":   {Action{Type: "draw", Drawing: []Stroke{{Shape: "circle", Fill: new(-1), Points: []int{0, 0, 9, 9}}}}, false},
		"an unknown shape":  {Action{Type: "draw", Drawing: []Stroke{{Shape: "star", Points: []int{1, 1, 2, 2}}}}, false},
		"half a shape":      {Action{Type: "draw", Drawing: []Stroke{{Shape: "circle", Points: []int{1, 1}}}}, false},
		"too much shape":    {Action{Type: "draw", Drawing: []Stroke{{Shape: "triangle", Points: []int{1, 1, 2, 2, 3, 3}}}}, false},
		"an unknown action": {Action{Type: "paint"}, false},
	} {
		s := newStudio(t, 2)
		if err := s.room.act(s.room.host(), test.action); (err == nil) != test.valid || (err != nil && !errors.Is(err, errBadRequest)) {
			t.Errorf("%s: %v", name, err)
		}
	}
	s := newStudio(t, 2)
	s.ring()
	if err := s.room.act(s.room.host(), Action{Type: "guess", Text: strings.Repeat("ñ", maxWordLength+1)}); !errors.Is(err, errBadRequest) {
		t.Errorf("a long guess: %v", err)
	}
	s.guess(t, s.room.host(), strings.Repeat("ñ", maxWordLength))
}

func TestStartingDrawings(t *testing.T) {
	for name, test := range map[string]struct {
		players int
		words   []string
		reason  error
	}{
		"alone":          {1, nouns(5), errTooFewPlayers},
		"fewer words":    {3, nouns(8), errBadRequest},
		"an empty word":  {2, append(nouns(6), ""), errBadRequest},
		"three for each": {3, nouns(9), nil},
	} {
		room := roomWith(t, sailors[:test.players]...)
		if err := room.act(room.host(), Action{Type: "start", Game: "drawings", Words: test.words}); !errors.Is(err, test.reason) {
			t.Errorf("%s: %v, want %v", name, err, test.reason)
		}
	}
}

func TestTheLargestDrawingFitsInARequest(t *testing.T) {
	site := httptest.NewServer(newServer(t.TempDir()))
	t.Cleanup(site.Close)
	_, seat := post(t, site.URL+"/api/rooms", `{"name":"Ana"}`)
	ana := listen(t, site.URL, seat)
	_, joined := post(t, site.URL+"/api/rooms/"+seat["code"]+"/players", `{"name":"Luis"}`)
	luis := listen(t, site.URL, joined)
	ana.until(t, func(view View) bool { return len(view.Players) == 2 && view.Players[1].Connected })
	act := func(g guest, action Action) {
		t.Helper()
		action.Token = g.token
		body, _ := json.Marshal(action)
		if status, answer := post(t, site.URL+"/api/rooms/"+g.code+"/actions", string(body)); status != http.StatusNoContent {
			t.Fatalf("%s: %d %v", action.Type, status, answer)
		}
	}
	act(ana, Action{Type: "start", Game: "drawings", Words: nouns(6)})
	each := maxCoordinates / maxStrokes
	largest := slices.Repeat([]Stroke{{Color: penColors - 1, Wide: true, Points: slices.Repeat([]int{1000}, each)}}, maxStrokes)
	act(ana, Action{Type: "draw", Drawing: largest})
	act(luis, Action{Type: "draw", Drawing: line})
	detail := ana.until(t, func(view View) bool { return view.Phase == phaseGuess }).Detail.(map[string]any)
	if points := detail["drawing"].([]any)[0].(map[string]any)["points"].([]any); len(points) != 4 || points[2] != 1000.0 {
		t.Errorf("Ana received %v", detail["drawing"])
	}
}
