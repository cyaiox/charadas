package main

import (
	"math/rand/v2"
	"slices"
	"unicode/utf8"
)

const (
	phaseLobby  = "lobby"
	phaseClues  = "clues"
	phaseVote   = "vote"
	phaseResult = "result"

	maxWords      = 50
	maxWordLength = 60

	pointsForCatching = 1
	pointsForEscaping = 2
)

// Round is one word, one impostor, and one vote.
type Round struct {
	phase    string
	deck     string
	word     string
	impostor int
	starter  int
	playing  []int
	votes    map[int]int
}

func validWords(words []string) bool {
	return len(words) > 0 && len(words) <= maxWords && !slices.ContainsFunc(words, func(word string) bool {
		return word == "" || utf8.RuneCountInString(word) > maxWordLength
	})
}

func (r *Room) phase() string {
	if r.round == nil {
		return phaseLobby
	}
	return r.round.phase
}

// start deals one of the words to every connected player except a random impostor.
func (r *Room) start(player *Player, deck string, words []string) error {
	if !validWords(words) || len(deck) > maxNameLength {
		return errBadRequest
	}
	if player != r.host() || (r.phase() != phaseLobby && r.phase() != phaseResult) {
		return errNotAllowed
	}
	var playing []int
	for _, connected := range r.connected() {
		playing = append(playing, connected.id)
	}
	if len(playing) < minPlayers {
		return errTooFewPlayers
	}
	r.rounds++
	r.round = &Round{
		phase:    phaseClues,
		deck:     deck,
		word:     words[rand.IntN(len(words))],
		impostor: playing[rand.IntN(len(playing))],
		starter:  playing[rand.IntN(len(playing))],
		playing:  playing,
		votes:    map[int]int{},
	}
	return nil
}

func (r *Room) openVote(player *Player) error {
	if player != r.host() || r.phase() != phaseClues {
		return errNotAllowed
	}
	r.round.phase = phaseVote
	return nil
}

// vote records or changes a vote; the last missing vote ends the round.
func (r *Room) vote(player *Player, target int) error {
	if r.phase() != phaseVote || player.id == target ||
		!slices.Contains(r.round.playing, player.id) || !slices.Contains(r.round.playing, target) {
		return errNotAllowed
	}
	r.round.votes[player.id] = target
	if len(r.round.votes) == len(r.round.playing) {
		r.finish()
	}
	return nil
}

func (r *Room) closeVote(player *Player) error {
	if player != r.host() || r.phase() != phaseVote {
		return errNotAllowed
	}
	r.finish()
	return nil
}

func (r *Room) finish() {
	r.round.phase = phaseResult
	for _, player := range r.players {
		if player.id == r.round.impostor && !r.round.caught() {
			player.score += pointsForEscaping
		}
		if player.id != r.round.impostor && r.round.votes[player.id] == r.round.impostor {
			player.score += pointsForCatching
		}
	}
}

// caught reports whether the impostor got more votes than anyone else.
func (r *Round) caught() bool {
	tally := map[int]int{}
	for _, target := range r.votes {
		tally[target]++
	}
	for target, votes := range tally {
		if target != r.impostor && votes >= tally[r.impostor] {
			return false
		}
	}
	return tally[r.impostor] > 0
}
