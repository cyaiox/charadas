package main

import (
	"encoding/json"
	"errors"
	"maps"
	"net/http"
	"net/http/httptest"
	"slices"
	"strconv"
	"strings"
	"testing"
	"testing/synctest"
	"time"
)

const secretAnswer = 4321

var (
	guesses = []Question{
		{"t1", 100}, {"t2", 100}, {"t3", 100}, {"t4", 100}, {"t5", 100}, {"t6", 100}, {"t7", 100}, {"t8", 100}, {"t9", 100},
	}
	personal = []string{"p1", "p2", "p3", "p4", "p5", "p6"}
)

type quiz struct {
	room *Room
	game *Overshoot
}

func newQuiz(t *testing.T, count int) quiz {
	t.Helper()
	room := roomWith(t, sailors[:count]...)
	if err := room.act(room.host(), Action{Type: "start", Game: "overshoot", Trivia: guesses, Personal: personal}); err != nil {
		t.Fatalf("start: %v", err)
	}
	return quiz{room, room.game.(*Overshoot)}
}

func (q quiz) try(player *Player, kind string, number int) error {
	return q.room.act(player, Action{Type: kind, Number: number})
}

func (q quiz) do(t *testing.T, player *Player, kind string, number int) {
	t.Helper()
	if err := q.try(player, kind, number); err != nil {
		t.Fatalf("%s %s %d: %v", player.name, kind, number, err)
	}
}

func (q quiz) detail(player *Player) OvershootDetail {
	return q.room.view(player).Detail.(OvershootDetail)
}

func (q quiz) subjects() []*Player {
	var subjects []*Player
	for _, player := range q.room.players {
		if q.detail(player).Secret != nil {
			subjects = append(subjects, player)
		}
	}
	return subjects
}

func (q quiz) ring() { q.room.ring(time.Now().Add(time.Hour)) }

func (q quiz) speaker() *Player { return q.room.players[q.game.speaker()-1] }

// end lets the time run out until the answer appears.
func (q quiz) end() {
	for q.room.phase() == phaseBid {
		q.ring()
	}
}

// asking starts a game where every question is trivia with the answer 100.
func asking(t *testing.T, count int) quiz {
	t.Helper()
	q := newQuiz(t, count)
	q.ring()
	return q
}

func TestHalfOfTheQuestionsAreAboutPeople(t *testing.T) {
	for count, want := range map[int]struct{ about, total int }{3: {3, 8}, 4: {4, 8}, 6: {4, 8}, 7: {3, 6}, 12: {3, 6}} {
		q := newQuiz(t, count)
		about, total := want.about, want.total
		subjects := q.subjects()
		if len(subjects) != about {
			t.Fatalf("%d players: %d secrets, want %d", count, len(subjects), about)
		}
		for _, subject := range subjects {
			if q.room.phase() != phaseSecrets {
				t.Fatalf("%d players: the questions started too early", count)
			}
			q.do(t, subject, "secret", secretAnswer)
		}
		asked := map[int]int{}
		for _, round := range q.game.rounds {
			asked[round.about]++
		}
		if q.room.phase() != phaseBid || len(q.game.rounds) != total || q.detail(subjects[0]).Total != total || asked[0] != total-about || len(asked) != about+1 {
			t.Errorf("%d players: phase %q, questions about %v", count, q.room.phase(), asked)
		}
	}
}

func TestTriviaReplacesSecretsThatNeverCame(t *testing.T) {
	q := newQuiz(t, 4)
	q.do(t, q.subjects()[0], "secret", secretAnswer)
	q.ring()
	texts := map[string]bool{}
	about := 0
	for _, round := range q.game.rounds {
		texts[round.Text] = true
		if round.about != 0 {
			about++
		}
	}
	if q.room.phase() != phaseBid || about != 1 || len(texts) != 8 {
		t.Errorf("phase %q, %d about people, %d different questions", q.room.phase(), about, len(texts))
	}
}

func TestSecretsNeverReachAnotherPhone(t *testing.T) {
	q := newQuiz(t, 4)
	for _, subject := range q.subjects() {
		q.do(t, subject, "secret", secretAnswer)
	}
	for q.game.rounds[q.game.current].about == 0 {
		q.end()
		q.do(t, q.room.host(), "next", 0)
	}
	about := q.game.rounds[q.game.current].about
	for _, player := range q.room.players {
		view, _ := json.Marshal(q.room.view(player))
		if strings.Contains(string(view), strconv.Itoa(secretAnswer)) {
			t.Errorf("%s received the answer: %s", player.name, view)
		}
		if q.detail(player).About != about {
			t.Errorf("%s is told it is about %d, want %d", player.name, q.detail(player).About, about)
		}
	}
	if err := q.try(q.room.players[about-1], "bid", 1); !errors.Is(err, errNotAllowed) {
		t.Errorf("the person who knows the answer said a number: %v", err)
	}
	if err := q.try(q.room.players[about-1], "getOff", 0); !errors.Is(err, errNotAllowed) {
		t.Errorf("the person who knows the answer got off: %v", err)
	}
}

func TestSwappingAQuestionBeforeAnsweringIt(t *testing.T) {
	q := newQuiz(t, 3)
	subject := q.subjects()[0]
	if view, _ := json.Marshal(q.detail(subject)); strings.Contains(string(view), "null") {
		t.Errorf("phones expect lists before the first question: %s", view)
	}
	seen := map[string]bool{q.detail(subject).Secret.Question: true}
	for range 4 {
		q.do(t, subject, "swap", 0)
		seen[q.detail(subject).Secret.Question] = true
	}
	if len(seen) != 4 {
		t.Errorf("saw %d different questions, want 4 and then the first again", len(seen))
	}
	inUse := map[string]bool{}
	for _, player := range q.subjects() {
		inUse[q.detail(player).Secret.Question] = true
	}
	if len(inUse) != 3 {
		t.Errorf("two people share a question: %v", inUse)
	}
	q.do(t, subject, "secret", 7)
	if err := q.try(subject, "swap", 0); !errors.Is(err, errNotAllowed) {
		t.Errorf("swap after answering: %v", err)
	}
	if secret := q.detail(subject).Secret; !secret.Answered || slices.Contains(q.detail(subject).Writing, subject.id) {
		t.Errorf("after answering: %+v", secret)
	}
}

func TestOnePersonSpeaksAtATime(t *testing.T) {
	q := asking(t, 4)
	ana, beto, caro, dani := q.room.players[0], q.room.players[1], q.room.players[2], q.room.players[3]
	if view := q.detail(dani); view.Turn != ana.id || !slices.Equal(view.Order, []int{1, 2, 3, 4}) || view.Last != nil {
		t.Fatalf("at the start: %+v", view)
	}
	if err := q.try(ana, "getOff", 0); !errors.Is(err, errNotAllowed) {
		t.Errorf("getting off before the first number: %v", err)
	}
	q.do(t, ana, "bid", 0)
	for _, waiting := range []*Player{ana, caro, dani} {
		for _, kind := range []string{"bid", "getOff"} {
			if err := q.try(waiting, kind, 80); !errors.Is(err, errNotAllowed) {
				t.Errorf("%s by %s out of turn: %v", kind, waiting.name, err)
			}
		}
	}
	for number, reason := range map[int]error{0: errTooLow, -1: errTooLow, maxNumber + 1: errBadRequest} {
		if err := q.try(beto, "bid", number); !errors.Is(err, reason) {
			t.Errorf("%d after 0: %v, want %v", number, err, reason)
		}
	}
	q.do(t, beto, "bid", 50)
	if view := q.detail(ana); view.Captain != beto.id || view.Bid != 50 || view.Bids != 2 || view.Turn != caro.id || *view.Last != (Move{beto.id, moveRaised}) {
		t.Errorf("after a raise: %+v, last %v", view, view.Last)
	}
	q.do(t, caro, "getOff", 0)
	if view := q.detail(ana); view.Captain != beto.id || !slices.Equal(view.Off, []int{caro.id}) || view.Turn != dani.id || *view.Last != (Move{caro.id, moveGotOff}) {
		t.Errorf("after getting off: %+v, last %v", view, view.Last)
	}
	q.ring()
	if view := q.detail(ana); !slices.Equal(view.Off, []int{caro.id, dani.id}) || view.Turn != ana.id || *view.Last != (Move{dani.id, moveRanOut}) {
		t.Errorf("after running out of time: %+v, last %v", view, view.Last)
	}
	q.do(t, ana, "bid", 60)
	q.do(t, beto, "bid", 70)
	if view := q.detail(caro); view.Turn != ana.id {
		t.Errorf("the turn went to %d, who had got off", view.Turn)
	}
}

func TestTheAnswerComesAfterTheLastRound(t *testing.T) {
	for count, rounds := range map[int]int{3: 3, 4: 3, 5: 2, 12: 2} {
		q := asking(t, count)
		for number := range count * rounds {
			if last := number >= count*(rounds-1); q.room.phase() != phaseBid || q.detail(q.speaker()).LastLap != last {
				t.Fatalf("%d players, turn %d: phase %q, last lap %v", count, number+1, q.room.phase(), !last)
			}
			q.do(t, q.speaker(), "bid", number)
		}
		if view := q.detail(q.room.host()); q.room.phase() != phaseReveal || view.Captain != count || view.Turn != 0 {
			t.Errorf("%d players: phase %q, captain %d, turn %d", count, q.room.phase(), view.Captain, view.Turn)
		}
	}
}

func TestADifferentPersonStartsEachQuestion(t *testing.T) {
	q := asking(t, 3)
	for number := range 8 {
		if first := q.speaker().id; first != number%3+1 {
			t.Errorf("question %d starts with %d", number+1, first)
		}
		q.end()
		q.do(t, q.room.host(), "next", 0)
	}
}

func TestSomeoneWhoJoinsLateOnlyWatches(t *testing.T) {
	q := asking(t, 3)
	late, _ := q.room.join("Zoe")
	late.watch()
	q.do(t, q.room.players[0], "bid", 5)
	for _, kind := range []string{"bid", "getOff"} {
		if err := q.try(late, kind, 80); !errors.Is(err, errNotAllowed) {
			t.Errorf("%s by a late player: %v", kind, err)
		}
	}
	if view := q.detail(late); view.Bid != 5 || view.Secret != nil || slices.Contains(view.Order, late.id) {
		t.Errorf("a late player sees %+v", view)
	}
}

func TestTimeForEachTurn(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		q := asking(t, 3)
		ana, beto, caro := q.room.players[0], q.room.players[1], q.room.players[2]
		expect := func(moment string, player *Player, seconds int) {
			t.Helper()
			if left := time.Until(q.room.deadline()); q.speaker() != player || left != time.Duration(seconds)*time.Second {
				t.Errorf("%s: %v for %s, want %d s for %s", moment, left, q.speaker().name, seconds, player.name)
			}
		}
		timeout := func() {
			time.Sleep(time.Until(q.room.deadline()))
			if !q.room.ring(time.Now()) {
				t.Error("the turn did not end")
			}
		}
		expect("the first number", ana, 20)
		time.Sleep(time.Second)
		q.do(t, ana, "bid", 1)
		expect("after a number", beto, 15)
		timeout()
		expect("after someone ran out of time", caro, 15)
		q.do(t, caro, "bid", 2)
		q.do(t, ana, "getOff", 0)
		if q.room.phase() != phaseReveal || !q.room.deadline().IsZero() {
			t.Errorf("phase %q, deadline %v", q.room.phase(), q.room.deadline())
		}
		q.do(t, ana, "next", 0)
		expect("someone who slept through their last turn", beto, 5)
		q.do(t, beto, "bid", 1)
		q.do(t, caro, "bid", 2)
		q.do(t, ana, "bid", 3)
		expect("the same person, awake again", beto, 15)
	})
}

func TestCoins(t *testing.T) {
	for _, test := range []struct {
		bid                  int
		over                 bool
		captain, aboard, off int
	}{{99, false, 4, 2, 0}, {100, false, 4, 2, 0}, {101, true, -2, -2, 2}} {
		q := asking(t, 3)
		off, aboard, captain := q.room.players[0], q.room.players[1], q.room.players[2]
		q.do(t, off, "bid", 1)
		q.do(t, aboard, "bid", 2)
		q.do(t, captain, "bid", 3)
		q.do(t, off, "getOff", 0)
		q.do(t, aboard, "bid", 4)
		q.do(t, captain, "bid", 5)
		q.do(t, aboard, "bid", 6)
		if q.detail(aboard).Reveal != nil {
			t.Fatal("the answer is visible while people are deciding")
		}
		q.do(t, captain, "bid", test.bid)
		want := map[int]int{captain.id: test.captain, aboard.id: test.aboard, off.id: test.off}
		view := q.detail(aboard)
		if view.Reveal.Answer != 100 || view.Reveal.Over != test.over || !maps.Equal(view.Reveal.Changes, want) || !maps.Equal(view.Coins, want) {
			t.Errorf("%d: reveal %+v, coins %v, want %v", test.bid, view.Reveal, view.Coins, want)
		}
		if captain.score != 0 {
			t.Errorf("coins are not points, but the captain has %d", captain.score)
		}
	}
}

func TestThePersonAskedAboutNeitherPlaysNorScores(t *testing.T) {
	q := newQuiz(t, 3)
	for _, subject := range q.subjects() {
		q.do(t, subject, "secret", 10)
	}
	for q.game.rounds[q.game.current].about == 0 {
		q.end()
		q.do(t, q.room.host(), "next", 0)
	}
	before := maps.Clone(q.game.coins)
	about, captain := q.game.rounds[q.game.current].about, q.speaker()
	if order := q.detail(captain).Order; len(order) != 2 || slices.Contains(order, about) {
		t.Errorf("order %v, about %d", order, about)
	}
	q.do(t, captain, "bid", 11)
	q.end()
	if changes := q.detail(captain).Reveal.Changes; changes[about] != 0 || changes[captain.id] != -2 || len(changes) != 3 || q.game.coins[about] != before[about] {
		t.Errorf("changes %v, about %d, captain %d", changes, about, captain.id)
	}
}

func TestTheAnswerComesAtOnceWhenTheCaptainIsAlone(t *testing.T) {
	q := asking(t, 3)
	q.do(t, q.room.players[0], "bid", 500)
	q.do(t, q.room.players[1], "getOff", 0)
	if q.room.phase() != phaseBid {
		t.Fatalf("phase %q with someone still aboard", q.room.phase())
	}
	q.do(t, q.room.players[2], "getOff", 0)
	if q.room.phase() != phaseReveal || q.game.coins[q.room.players[2].id] != 2 {
		t.Errorf("phase %q, coins %v", q.room.phase(), q.game.coins)
	}
}

func TestTheLastOneAwakeMayStillSayANumber(t *testing.T) {
	q := asking(t, 3)
	q.ring()
	q.ring()
	caro := q.room.players[2]
	q.do(t, caro, "bid", 7)
	if view := q.detail(caro); q.room.phase() != phaseReveal || view.Captain != caro.id || view.Coins[caro.id] != 4 {
		t.Errorf("phase %q, %+v", q.room.phase(), view)
	}
}

func TestAQuestionNobodyAnswers(t *testing.T) {
	q := asking(t, 3)
	q.ring()
	q.ring()
	if q.room.phase() != phaseBid {
		t.Fatalf("phase %q before the third person had a turn", q.room.phase())
	}
	q.ring()
	view := q.detail(q.room.players[0])
	if q.room.phase() != phaseReveal || view.Captain != 0 || view.Reveal.Over || view.Coins[1] != 0 {
		t.Errorf("phase %q, %+v", q.room.phase(), view)
	}
}

func TestTheRichestWinAfterEightQuestions(t *testing.T) {
	q := asking(t, 3)
	ana, beto, caro := q.room.players[0], q.room.players[1], q.room.players[2]
	for number := 1; number <= 8; number++ {
		if view := q.detail(beto); view.Number != number || view.Total != 8 {
			t.Fatalf("question %d of %d, want %d of 8", view.Number, view.Total, number)
		}
		captain := []*Player{ana, beto}[number%2]
		if err := q.try(ana, "next", 0); !errors.Is(err, errNotAllowed) {
			t.Fatalf("next question before the answer: %v", err)
		}
		for q.room.phase() == phaseBid {
			if q.speaker() == captain {
				q.do(t, captain, "bid", 5)
			} else {
				q.ring()
			}
		}
		if err := q.try(beto, "next", 0); !errors.Is(err, errNotAllowed) {
			t.Fatalf("next question by a guest: %v", err)
		}
		q.do(t, ana, "next", 0)
	}
	view := q.detail(caro)
	if q.room.phase() != phaseResult || !slices.Equal(view.Winners, []int{ana.id, beto.id}) || !maps.Equal(view.Coins, map[int]int{ana.id: 16, beto.id: 16, caro.id: 0}) {
		t.Errorf("phase %q, winners %v, coins %v", q.room.phase(), view.Winners, view.Coins)
	}
	if ana.score != 2 || beto.score != 2 || caro.score != 0 {
		t.Errorf("points %d %d %d", ana.score, beto.score, caro.score)
	}
	if err := q.try(ana, "next", 0); !errors.Is(err, errNotAllowed) || ana.score != 2 {
		t.Errorf("next after the end: %v, %d points", err, ana.score)
	}
}

func TestQuestionsThatAreRefused(t *testing.T) {
	long := strings.Repeat("a", maxQuestionLength+1)
	for name, test := range map[string]struct {
		players  int
		trivia   []Question
		personal []string
		reason   error
	}{
		"two players":       {2, guesses, personal, errTooFewPlayers},
		"seven questions":   {3, guesses[:7], personal, errBadRequest},
		"three personal":    {3, guesses, personal[:3], errBadRequest},
		"too many":          {3, slices.Repeat(guesses, 6), personal, errBadRequest},
		"a long question":   {3, append(slices.Clone(guesses), Question{long, 1}), personal, errBadRequest},
		"an empty question": {3, append(slices.Clone(guesses), Question{"", 1}), personal, errBadRequest},
		"a negative answer": {3, append(slices.Clone(guesses), Question{"t", -1}), personal, errBadRequest},
		"a huge answer":     {3, append(slices.Clone(guesses), Question{"t", maxNumber + 1}), personal, errBadRequest},
		"a long personal":   {3, guesses, append(slices.Clone(personal), long), errBadRequest},
	} {
		room := roomWith(t, sailors[:test.players]...)
		if err := room.act(room.host(), Action{Type: "start", Game: "overshoot", Trivia: test.trivia, Personal: test.personal}); !errors.Is(err, test.reason) {
			t.Errorf("%s: %v, want %v", name, err, test.reason)
		}
	}
	q := newQuiz(t, 3)
	for _, number := range []int{-1, maxNumber + 1} {
		if err := q.try(q.subjects()[0], "secret", number); !errors.Is(err, errBadRequest) {
			t.Errorf("a secret of %d: %v", number, err)
		}
	}
}

func TestOvershootOverHTTP(t *testing.T) {
	site := httptest.NewServer(newServer(t.TempDir()))
	t.Cleanup(site.Close)
	_, seat := post(t, site.URL+"/api/rooms", `{"name":"Ana"}`)
	guests := []guest{listen(t, site.URL, seat)}
	for _, name := range []string{"Luis", "Eva"} {
		_, joined := post(t, site.URL+"/api/rooms/"+seat["code"]+"/players", `{"name":"`+name+`"}`)
		guests = append(guests, listen(t, site.URL, joined))
	}
	guests[0].until(t, func(view View) bool { return len(view.Players) == 3 && view.Players[2].Connected })
	act := func(g guest, action string) {
		t.Helper()
		if status, answer := post(t, site.URL+"/api/rooms/"+g.code+"/actions", `{"token":"`+g.token+`",`+action+`}`); status != http.StatusNoContent {
			t.Fatalf("%s: %d %v", action, status, answer)
		}
	}
	act(guests[0], `"type":"start","game":"overshoot","trivia":[`+strings.Repeat(`{"text":"¿?","answer":7},`, 7)+`{"text":"¿?","answer":7}],"personal":["a","b","c","d"]`)
	for _, g := range guests {
		act(g, `"type":"secret","number":7`)
	}
	detail := guests[1].until(t, func(view View) bool { return view.Phase == phaseBid }).Detail.(map[string]any)
	act(guests[int(detail["turn"].(float64))-1], `"type":"bid","number":6`)
	detail = guests[2].until(t, func(view View) bool {
		return view.Phase == phaseBid && view.Detail.(map[string]any)["captain"] != 0.0
	}).Detail.(map[string]any)
	if detail["bid"] != 6.0 || detail["millisLeft"].(float64) < 5000 || detail["reveal"] != nil {
		t.Errorf("after the first number: %v", detail)
	}
}
