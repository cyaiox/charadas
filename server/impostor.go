package main

import (
	"math/rand/v2"
	"slices"
	"unicode/utf8"
)

const (
	phaseClues = "clues"

	impostorPlayers = 3
	maxDeckLength   = 16
	maxWords        = 50
	maxWordLength   = 60

	pointsForCatching = 1
	pointsForEscaping = 2
)

// Impostor is a round where everyone but one player knows the word.
type Impostor struct {
	Table
	deck     string
	word     string
	impostor int
	starter  int
}

// ImpostorDetail is what one player may know about the round.
type ImpostorDetail struct {
	Deck     string          `json:"deck"`
	Word     string          `json:"word,omitempty"`
	Impostor bool            `json:"impostor"`
	Starter  int             `json:"starter"`
	Result   *ImpostorResult `json:"result,omitempty"`
}

// ImpostorResult reveals the round once the vote is over.
type ImpostorResult struct {
	Impostor int    `json:"impostor"`
	Word     string `json:"word"`
	Caught   bool   `json:"caught"`
}

func validWords(words []string) bool {
	return len(words) > 0 && len(words) <= maxWords && !slices.ContainsFunc(words, func(word string) bool {
		return word == "" || utf8.RuneCountInString(word) > maxWordLength
	})
}

func dealImpostor(playing []int, action Action) (Game, error) {
	if !validWords(action.Words) || len(action.Deck) > maxDeckLength {
		return nil, errBadRequest
	}
	if len(playing) < impostorPlayers {
		return nil, errTooFewPlayers
	}
	return &Impostor{
		Table:    newTable(phaseClues, playing),
		deck:     action.Deck,
		word:     action.Words[rand.IntN(len(action.Words))],
		impostor: playing[rand.IntN(len(playing))],
		starter:  playing[rand.IntN(len(playing))],
	}, nil
}

func (g *Impostor) name() string { return "impostor" }

func (g *Impostor) talkPhase() string { return phaseClues }

func (g *Impostor) act(*Player, Action, bool) error { return errBadRequest }

func (g *Impostor) finish(room *Room) {
	for _, player := range room.players {
		if player.id == g.impostor && !g.votedOut(g.impostor) {
			player.score += pointsForEscaping
		}
		if player.id != g.impostor && g.votes[player.id] == g.impostor {
			player.score += pointsForCatching
		}
	}
}

func (g *Impostor) detail(player *Player) any {
	detail := ImpostorDetail{Deck: g.deck, Impostor: player.id == g.impostor, Starter: g.starter}
	if !detail.Impostor && slices.Contains(g.playing, player.id) {
		detail.Word = g.word
	}
	if g.phase == phaseResult {
		detail.Result = &ImpostorResult{Impostor: g.impostor, Word: g.word, Caught: g.votedOut(g.impostor)}
	}
	return detail
}
