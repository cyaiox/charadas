package main

import (
	"math/rand/v2"
	"slices"
	"strconv"
	"time"
)

const (
	phasePlay = "play"

	cardsPlayers   = 2
	playersPerDeck = 6
	eightsPerDeck  = 6
	fullHand       = 7
	shortHand      = 5
	cardLength     = 20 * time.Second
	pointsForCards = 2

	faceSkip    = "skip"
	faceReverse = "reverse"
	faceTwo     = "two"
	faceSwap    = "swap"
	faceEight   = "eight"

	movePlayed = "played"
	moveTook   = "took"
	moveSlow   = "slow"
)

var (
	cardColors  = []string{"yellow", "pink", "green", "blue"}
	repeatFaces = []string{"1", "2", "3", "4", "5", "6", "7", "9", faceSkip, faceReverse, faceTwo}
)

// Card has no color if it is an eight, which fits on any other.
type Card struct {
	ID    int    `json:"id"`
	Color string `json:"color"`
	Face  string `json:"face"`
}

// CardMove is the last thing that happened at the table.
type CardMove struct {
	Player int    `json:"player"`
	Kind   string `json:"kind"`
	Card   *Card  `json:"card,omitempty"`
	Target int    `json:"target"`
}

// Cards is a race to play every card in hand, matching the color or the face of the last one.
type Cards struct {
	Table
	pile     []Card
	used     []Card
	hands    map[int][]Card
	color    string
	turn     int
	reversed bool
	hasTaken bool
	last     *CardMove
	sleepers map[int]bool
	winner   int
	ends     time.Time
}

// CardsDetail is what one player may know about the game.
type CardsDetail struct {
	Hand       []CardView  `json:"hand"`
	Top        Card        `json:"top"`
	Color      string      `json:"color"`
	Order      []int       `json:"order"`
	Counts     map[int]int `json:"counts"`
	Turn       int         `json:"turn"`
	Reversed   bool        `json:"reversed"`
	MayPass    bool        `json:"mayPass"`
	Last       *CardMove   `json:"last,omitempty"`
	Winner     int         `json:"winner"`
	MillisLeft int64       `json:"millisLeft"`
}

// CardView is a card in the player's own hand.
type CardView struct {
	Card
	Fits bool `json:"fits"`
}

func newDeck(players int) []Card {
	var deck []Card
	add := func(color, face string) { deck = append(deck, Card{ID: len(deck) + 1, Color: color, Face: face}) }
	for range (players + playersPerDeck - 1) / playersPerDeck {
		for _, color := range cardColors {
			for _, face := range repeatFaces {
				add(color, face)
				add(color, face)
			}
			add(color, faceSwap)
		}
		for range eightsPerDeck {
			add("", faceEight)
		}
	}
	shuffleCards(deck)
	return deck
}

func shuffleCards(cards []Card) {
	rand.Shuffle(len(cards), func(a, b int) { cards[a], cards[b] = cards[b], cards[a] })
}

func (c Card) isNumber() bool {
	_, err := strconv.Atoi(c.Face)
	return err == nil
}

func dealCards(playing []int, _ Action) (Game, error) {
	if len(playing) < cardsPlayers {
		return nil, errTooFewPlayers
	}
	deck := newDeck(len(playing))
	index := slices.IndexFunc(deck, Card.isNumber)
	first := deck[index]
	game := &Cards{
		Table:    newTable(phasePlay, playing),
		used:     []Card{first},
		color:    first.Color,
		pile:     slices.Delete(deck, index, index+1),
		hands:    map[int][]Card{},
		sleepers: map[int]bool{},
	}
	size := fullHand
	if len(playing) > playersPerDeck {
		size = shortHand
	}
	for _, player := range playing {
		game.take(player, size)
	}
	game.startClock()
	return game, nil
}

func (g *Cards) name() string { return "cards" }

func (g *Cards) talkPhase() string { return "" }

func (g *Cards) top() Card { return g.used[len(g.used)-1] }

func (g *Cards) current() int { return g.playing[g.turn] }

func (g *Cards) fits(card Card) bool {
	return card.Face == faceEight || card.Color == g.color || card.Face == g.top().Face
}

func (g *Cards) hasPlay(player int) bool { return slices.ContainsFunc(g.hands[player], g.fits) }

// take moves cards from the pile to a hand, and shuffles the used ones when the pile is empty.
func (g *Cards) take(player, count int) {
	for range count {
		if len(g.pile) == 0 {
			g.pile = slices.Clone(g.used[:len(g.used)-1])
			g.used = []Card{g.top()}
			shuffleCards(g.pile)
		}
		if len(g.pile) == 0 {
			return
		}
		last := len(g.pile) - 1
		g.hands[player] = append(g.hands[player], g.pile[last])
		g.pile = g.pile[:last]
	}
}

func (g *Cards) startClock() {
	length := cardLength
	if g.sleepers[g.current()] {
		length = sleeperLength
	}
	g.ends = time.Now().Add(length)
}

// advance gives the turn to someone that many places away, in the direction of the game.
func (g *Cards) advance(places int) {
	if g.reversed {
		places = -places
	}
	count := len(g.playing)
	g.turn = ((g.turn+places)%count + count) % count
	g.hasTaken = false
	g.startClock()
}

func (g *Cards) act(player *Player, action Action, _ bool) error {
	if !slices.Contains([]string{"play", "take", "pass"}, action.Type) {
		return errBadRequest
	}
	isTimely := action.Type == "play" || (action.Type == "pass") == g.hasTaken
	if g.phase != phasePlay || player.id != g.current() || !isTimely {
		return errNotAllowed
	}
	if action.Type == "play" {
		return g.play(player.id, action)
	}
	g.sleepers[player.id] = false
	if action.Type == "pass" {
		g.advance(1)
		return nil
	}
	g.take(player.id, 1)
	g.last = &CardMove{Player: player.id, Kind: moveTook}
	g.hasTaken = true
	if g.hasPlay(player.id) {
		g.startClock()
	} else {
		g.advance(1)
	}
	return nil
}

func (g *Cards) play(player int, action Action) error {
	hand := g.hands[player]
	index := slices.IndexFunc(hand, func(card Card) bool { return card.ID == action.Number })
	if index < 0 || !g.fits(hand[index]) {
		return errNotAllowed
	}
	card, isLast := hand[index], len(hand) == 1
	isAttack := card.Face == faceTwo || card.Face == faceSwap
	if !isLast && (card.Face == faceEight && !slices.Contains(cardColors, action.Color) ||
		isAttack && (action.Target == player || !slices.Contains(g.playing, action.Target))) {
		return errBadRequest
	}
	g.sleepers[player] = false
	g.hands[player] = slices.Delete(hand, index, index+1)
	g.used = append(g.used, card)
	g.color = card.Color
	g.last = &CardMove{Player: player, Kind: movePlayed, Card: &card}
	if isLast {
		g.winner, g.phase = player, phaseResult
		return nil
	}
	if isAttack {
		g.last.Target = action.Target
	}
	g.apply(card, player, action)
	return nil
}

// apply does what a card says, and passes the turn.
func (g *Cards) apply(card Card, player int, action Action) {
	places := 1
	switch card.Face {
	case faceEight:
		g.color = action.Color
	case faceTwo:
		g.take(action.Target, 2)
	case faceSwap:
		g.hands[player], g.hands[action.Target] = g.hands[action.Target], g.hands[player]
	case faceSkip:
		places = 2
	case faceReverse:
		g.reversed = !g.reversed
		if len(g.playing) == cardsPlayers {
			places = 2
		}
	}
	g.advance(places)
}

func (g *Cards) deadline() time.Time {
	if g.phase != phasePlay {
		return time.Time{}
	}
	return g.ends
}

func (g *Cards) timeUp() (over bool) {
	player := g.current()
	if !g.hasTaken {
		g.take(player, 1)
	}
	g.sleepers[player] = true
	g.last = &CardMove{Player: player, Kind: moveSlow}
	g.advance(1)
	return false
}

func (g *Cards) finish(room *Room) {
	for _, player := range room.players {
		if player.id == g.winner {
			player.score += pointsForCards
		}
	}
}

func (g *Cards) detail(player *Player) any {
	detail := CardsDetail{
		Hand:     []CardView{},
		Top:      g.top(),
		Color:    g.color,
		Order:    g.playing,
		Counts:   map[int]int{},
		Reversed: g.reversed,
		Last:     g.last,
		Winner:   g.winner,
	}
	for _, card := range g.hands[player.id] {
		detail.Hand = append(detail.Hand, CardView{Card: card, Fits: g.fits(card)})
	}
	for _, other := range g.playing {
		detail.Counts[other] = len(g.hands[other])
	}
	if g.phase == phasePlay {
		detail.Turn = g.current()
		detail.MayPass = g.hasTaken && player.id == g.current()
		detail.MillisLeft = max(0, time.Until(g.ends).Milliseconds())
	}
	return detail
}
