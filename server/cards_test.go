package main

import (
	"encoding/json"
	"errors"
	"maps"
	"slices"
	"strings"
	"testing"
	"testing/synctest"
	"time"
)

type table struct {
	room *Room
	game *Cards
}

func newCards(t *testing.T, count int) table {
	t.Helper()
	room := roomWith(t, sailors[:count]...)
	if err := room.act(room.host(), Action{Type: "start", Game: "cards"}); err != nil {
		t.Fatalf("start: %v", err)
	}
	return table{room, room.game.(*Cards)}
}

// rigged gives everyone two cards that never fit, and puts a yellow 5 on the table.
func rigged(t *testing.T, count int) table {
	t.Helper()
	b := newCards(t, count)
	b.game.used = []Card{{ID: 900, Color: "yellow", Face: "5"}}
	b.game.color = "yellow"
	for _, player := range b.game.playing {
		b.game.hands[player] = []Card{{ID: 1000 + player, Color: "blue", Face: "1"}, {ID: 2000 + player, Color: "blue", Face: "2"}}
	}
	return b
}

func (b table) player(id int) *Player { return b.room.players[id-1] }

func (b table) detail(id int) CardsDetail { return b.room.view(b.player(id)).Detail.(CardsDetail) }

func (b table) give(id int, color, face string) int {
	card := Card{ID: 3000 + len(b.game.hands[id])*100 + id, Color: color, Face: face}
	b.game.hands[id] = append(b.game.hands[id], card)
	return card.ID
}

func (b table) try(id int, action Action) error { return b.room.act(b.player(id), action) }

func (b table) do(t *testing.T, id int, action Action) {
	t.Helper()
	if err := b.try(id, action); err != nil {
		t.Fatalf("player %d, %+v: %v", id, action, err)
	}
}

func (b table) count() int {
	total := len(b.game.pile) + len(b.game.used)
	for _, hand := range b.game.hands {
		total += len(hand)
	}
	return total
}

func TestDealingCards(t *testing.T) {
	for count, want := range map[int]struct{ hand, total int }{2: {7, 98}, 6: {7, 98}, 7: {5, 196}, 12: {5, 196}} {
		b := newCards(t, count)
		ids := map[int]bool{}
		for _, card := range slices.Concat(b.game.pile, b.game.used, slices.Concat(slices.Collect(maps.Values(b.game.hands))...)) {
			ids[card.ID] = true
		}
		view := b.detail(count)
		if len(view.Hand) != want.hand || len(ids) != want.total || b.count() != want.total || len(view.Order) != count || view.Turn != 1 {
			t.Errorf("%d players: %d cards each, %d in all, order %v, turn %d", count, len(view.Hand), len(ids), view.Order, view.Turn)
		}
		if view.Top.Color == "" || view.Top.Color != view.Color || len(view.Top.Face) != 1 {
			t.Errorf("the first card is %+v, with color %q", view.Top, view.Color)
		}
	}
}

func TestOnlyCardsThatFit(t *testing.T) {
	b := rigged(t, 3)
	for _, test := range []struct {
		color, face string
		want        error
	}{{"pink", "4", errNotAllowed}, {"yellow", "9", nil}, {"green", "5", nil}, {"", faceEight, nil}} {
		b := rigged(t, 3)
		card := b.give(1, test.color, test.face)
		action := Action{Type: "play", Number: card, Color: "green"}
		if fits := b.detail(1).Hand[2].Fits; fits != (test.want == nil) {
			t.Errorf("%s %s fits: %v", test.color, test.face, fits)
		}
		if err := b.try(1, action); !errors.Is(err, test.want) {
			t.Errorf("%s %s: %v, want %v", test.color, test.face, err, test.want)
		}
	}
	if err := b.try(1, Action{Type: "play", Number: 1002}); !errors.Is(err, errNotAllowed) {
		t.Errorf("playing someone else's card: %v", err)
	}
	card := b.give(2, "yellow", "9")
	for _, action := range []Action{{Type: "play", Number: card}, {Type: "take"}, {Type: "pass"}} {
		if err := b.try(2, action); !errors.Is(err, errNotAllowed) {
			t.Errorf("%s out of turn: %v", action.Type, err)
		}
	}
	if err := b.try(1, Action{Type: "cheat"}); !errors.Is(err, errBadRequest) {
		t.Errorf("an unknown action: %v", err)
	}
}

func TestPlayingACard(t *testing.T) {
	b := rigged(t, 3)
	card := b.give(1, "green", "5")
	b.do(t, 1, Action{Type: "play", Number: card})
	view := b.detail(3)
	if view.Top.ID != card || view.Color != "green" || view.Turn != 2 || view.Counts[1] != 2 || view.Last.Player != 1 || view.Last.Kind != movePlayed || view.Last.Card.ID != card {
		t.Errorf("%+v, last %+v", view, view.Last)
	}
}

func TestEightsChooseTheColor(t *testing.T) {
	b := rigged(t, 2)
	eight := b.give(1, "", faceEight)
	for _, color := range []string{"", "black"} {
		if err := b.try(1, Action{Type: "play", Number: eight, Color: color}); !errors.Is(err, errBadRequest) {
			t.Errorf("an eight that asks for %q: %v", color, err)
		}
	}
	b.do(t, 1, Action{Type: "play", Number: eight, Color: "pink"})
	pink, yellow := b.give(2, "pink", "3"), b.give(2, "yellow", "3")
	if err := b.try(2, Action{Type: "play", Number: yellow}); !errors.Is(err, errNotAllowed) || b.detail(2).Color != "pink" {
		t.Errorf("a yellow card on an eight that asked for pink: %v", err)
	}
	b.do(t, 2, Action{Type: "play", Number: pink})
}

func TestSkipAndReverse(t *testing.T) {
	for _, test := range []struct {
		face          string
		players, next int
	}{{faceSkip, 4, 3}, {faceReverse, 4, 4}, {faceSkip, 2, 1}, {faceReverse, 2, 1}} {
		b := rigged(t, test.players)
		b.do(t, 1, Action{Type: "play", Number: b.give(1, "yellow", test.face)})
		if turn := b.detail(1).Turn; turn != test.next {
			t.Errorf("%s with %d players: turn of %d, want %d", test.face, test.players, turn, test.next)
		}
		if b.detail(1).Reversed != (test.face == faceReverse) {
			t.Errorf("%s: reversed %v", test.face, b.detail(1).Reversed)
		}
	}
	b := rigged(t, 4)
	b.do(t, 1, Action{Type: "play", Number: b.give(1, "yellow", faceReverse)})
	b.do(t, 4, Action{Type: "play", Number: b.give(4, "yellow", faceReverse)})
	b.do(t, 1, Action{Type: "play", Number: b.give(1, "yellow", "3")})
	if turn := b.detail(1).Turn; turn != 2 {
		t.Errorf("after two reverses it is the turn of %d", turn)
	}
}

func TestAttacksChooseSomeone(t *testing.T) {
	for _, face := range []string{faceTwo, faceSwap} {
		b := rigged(t, 4)
		card := b.give(1, "yellow", face)
		late, _ := b.room.join("Zoe")
		for _, target := range []int{0, 1, late.id, 99} {
			if err := b.try(1, Action{Type: "play", Number: card, Target: target}); !errors.Is(err, errBadRequest) || len(b.game.hands[1]) != 3 {
				t.Errorf("%s to %d: %v", face, target, err)
			}
		}
		b.do(t, 1, Action{Type: "play", Number: card, Target: 3})
		if last := b.detail(2).Last; last.Target != 3 || b.detail(2).Turn != 2 {
			t.Errorf("%s: last %+v", face, last)
		}
	}
	b := rigged(t, 4)
	b.do(t, 1, Action{Type: "play", Number: b.give(1, "yellow", faceTwo), Target: 3})
	if counts := b.detail(1).Counts; !maps.Equal(counts, map[int]int{1: 2, 2: 2, 3: 4, 4: 2}) {
		t.Errorf("after a +2: %v", counts)
	}
	b = rigged(t, 3)
	card := b.give(1, "yellow", faceSwap)
	b.give(3, "pink", "7")
	b.do(t, 1, Action{Type: "play", Number: card, Target: 3})
	if mine, theirs := b.detail(1).Hand, b.detail(3).Hand; len(mine) != 3 || mine[0].ID != 1003 || len(theirs) != 2 || theirs[0].ID != 1001 {
		t.Errorf("after swapping: %+v and %+v", mine, theirs)
	}
}

func TestTakingACard(t *testing.T) {
	b := rigged(t, 2)
	b.game.pile = append(b.game.pile, Card{ID: 901, Color: "pink", Face: "9"})
	if err := b.try(1, Action{Type: "pass"}); !errors.Is(err, errNotAllowed) {
		t.Errorf("passing without taking a card: %v", err)
	}
	b.do(t, 1, Action{Type: "take"})
	if view := b.detail(1); view.Turn != 2 || len(view.Hand) != 3 || view.Last.Kind != moveTook {
		t.Errorf("a card that doesn't fit ends the turn: turn %d, %d cards, last %+v", view.Turn, len(view.Hand), view.Last)
	}
	b.game.pile = append(b.game.pile, Card{ID: 902, Color: "yellow", Face: "9"})
	b.do(t, 2, Action{Type: "take"})
	if view := b.detail(2); view.Turn != 2 || !view.MayPass || b.detail(1).MayPass {
		t.Errorf("a card that fits can be played: %+v", view)
	}
	if err := b.try(2, Action{Type: "take"}); !errors.Is(err, errNotAllowed) {
		t.Errorf("taking twice: %v", err)
	}
	b.do(t, 2, Action{Type: "pass"})
	if view := b.detail(1); view.Turn != 1 || view.MayPass {
		t.Errorf("after passing: %+v", view)
	}
}

func TestThePileStartsAgain(t *testing.T) {
	b := rigged(t, 2)
	b.game.used = []Card{{ID: 901, Color: "", Face: faceEight}, {ID: 902, Color: "pink", Face: "9"}, {ID: 900, Color: "yellow", Face: "5"}}
	b.game.pile = nil
	b.do(t, 1, Action{Type: "play", Number: b.give(1, "yellow", faceTwo), Target: 2})
	if len(b.game.hands[2]) != 4 || len(b.game.used) != 1 || len(b.game.pile) != 1 || b.detail(1).Top.Face != faceTwo {
		t.Errorf("%d cards in hand, %d used, %d in the pile", len(b.game.hands[2]), len(b.game.used), len(b.game.pile))
	}
	b.game.pile = nil
	b.do(t, 2, Action{Type: "take"})
	if len(b.game.hands[2]) != 4 {
		t.Errorf("took a card that does not exist: %d", len(b.game.hands[2]))
	}
}

func TestTheFirstWithoutCardsWins(t *testing.T) {
	for _, face := range []string{"3", faceSwap, faceTwo, faceEight} {
		b := rigged(t, 3)
		b.game.hands[1] = nil
		card := b.give(1, "yellow", face)
		b.do(t, 1, Action{Type: "play", Number: card})
		view := b.detail(2)
		if b.room.phase() != phaseResult || view.Winner != 1 || b.player(1).score != 2 || b.player(2).score != 0 || view.Turn != 0 {
			t.Errorf("last card %s: phase %q, winner %d, %d points", face, b.room.phase(), view.Winner, b.player(1).score)
		}
		if err := b.try(2, Action{Type: "take"}); !errors.Is(err, errNotAllowed) {
			t.Errorf("taking a card after the end: %v", err)
		}
	}
}

func TestTimeForEachCard(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		b := rigged(t, 2)
		b.game.startClock()
		expect := func(moment string, player, seconds int) {
			t.Helper()
			if left := time.Until(b.room.deadline()); b.detail(1).Turn != player || left != time.Duration(seconds)*time.Second {
				t.Errorf("%s: %v for %d, want %d s for %d", moment, left, b.detail(1).Turn, seconds, player)
			}
		}
		expect("at first", 1, 20)
		time.Sleep(20 * time.Second)
		if !b.room.ring(time.Now()) || len(b.game.hands[1]) != 3 || b.detail(1).Last.Kind != moveSlow {
			t.Errorf("%d cards after running out of time, last %+v", len(b.game.hands[1]), b.detail(1).Last)
		}
		expect("the next one", 2, 20)
		time.Sleep(5 * time.Second)
		b.game.pile = append(b.game.pile, Card{ID: 902, Color: "yellow", Face: "9"})
		b.do(t, 2, Action{Type: "take"})
		expect("after taking a card that fits", 2, 20)
		time.Sleep(20 * time.Second)
		b.room.ring(time.Now())
		if len(b.game.hands[2]) != 3 {
			t.Errorf("%d cards: ran out of time after taking one, and took another", len(b.game.hands[2]))
		}
		expect("someone who missed their last turn", 1, 5)
		b.do(t, 1, Action{Type: "play", Number: b.give(1, "yellow", "7")})
		expect("another one who did", 2, 5)
		b.do(t, 2, Action{Type: "play", Number: b.give(2, "yellow", "7")})
		expect("the same person, awake again", 1, 20)
	})
}

func TestHandsAreSecret(t *testing.T) {
	b := newCards(t, 3)
	late, _ := b.room.join("Zoe")
	late.watch()
	for _, viewer := range b.room.players {
		view, _ := json.Marshal(b.room.view(viewer))
		var hand struct{ Detail struct{ Hand []Card } }
		json.Unmarshal(view, &hand)
		if own := b.game.hands[viewer.id]; len(hand.Detail.Hand) != len(own) || strings.Count(string(view), `"id":`) != len(b.room.players)+len(own)+1 {
			t.Errorf("%s sees more than their hand and the table: %s", viewer.name, view)
		}
	}
	room := roomWith(t, "Ana")
	if err := room.act(room.host(), Action{Type: "start", Game: "cards"}); !errors.Is(err, errTooFewPlayers) {
		t.Errorf("playing alone: %v", err)
	}
}

func TestWholeGamesOfCards(t *testing.T) {
	for _, count := range []int{2, 3, 7, 12} {
		b := newCards(t, count)
		total := b.count()
		for turns := 0; b.room.phase() == phasePlay; turns++ {
			if turns > 5000 {
				t.Fatalf("%d players: the game never ends", count)
			}
			player := b.detail(1).Turn
			view := b.detail(player)
			action := Action{Type: "take"}
			if view.MayPass {
				action.Type = "pass"
			}
			for _, card := range view.Hand {
				if card.Fits {
					action = Action{Type: "play", Number: card.ID, Color: "green", Target: player%count + 1}
				}
			}
			b.do(t, player, action)
			if b.count() != total {
				t.Fatalf("%d players: %d cards, there were %d", count, b.count(), total)
			}
		}
	}
}
