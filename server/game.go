package main

import (
	"slices"
	"time"
)

const (
	phaseLobby  = "lobby"
	phaseVote   = "vote"
	phaseResult = "result"
)

// Action is something a player taps on their phone.
type Action struct {
	Token    string
	Type     string
	Game     string
	Deck     string
	Words    []string
	Trivia   []Question
	Personal []string
	Drawing  []Stroke
	Text     string
	Color    string
	Target   int
	Number   int
}

// Game is one round of a game, from dealing to its result.
type Game interface {
	name() string
	table() *Table
	talkPhase() string
	act(player *Player, action Action, isHost bool) error
	finish(room *Room)
	detail(player *Player) any
}

// Clocked is a game whose turns end when the time is up, even if nobody acts.
type Clocked interface {
	deadline() time.Time
	timeUp() (over bool)
}

var games = map[string]func(playing []int, action Action) (Game, error){
	"cards":     dealCards,
	"drawings":  dealDrawings,
	"impostor":  dealImpostor,
	"naval":     dealNaval,
	"overshoot": dealOvershoot,
	"wolf":      dealWolf,
}

// Choices maps each player to the player they chose.
type Choices map[int]int

// Table is what every game shares: who is playing, the phase, and the final vote.
type Table struct {
	phase   string
	playing []int
	votes   Choices
}

func newTable(phase string, playing []int) Table {
	return Table{phase: phase, playing: playing, votes: Choices{}}
}

func (t *Table) table() *Table { return t }

// choose records or changes a choice, and reports whether everyone has chosen.
func (t *Table) choose(choices Choices, player, target int) (bool, error) {
	if player == target || !slices.Contains(t.playing, player) || !slices.Contains(t.playing, target) {
		return false, errNotAllowed
	}
	choices[player] = target
	return len(choices) == len(t.playing), nil
}

// votedOut reports whether one of the suspects got more votes than anyone else.
func (t *Table) votedOut(suspects ...int) bool {
	tally := map[int]int{}
	for _, target := range t.votes {
		tally[target]++
	}
	guilty, innocent := 0, 0
	for player, votes := range tally {
		if slices.Contains(suspects, player) {
			guilty = max(guilty, votes)
		} else {
			innocent = max(innocent, votes)
		}
	}
	return guilty > innocent
}

func (r *Room) phase() string {
	if r.game == nil {
		return phaseLobby
	}
	return r.game.table().phase
}

// deadline is when the turn ends by itself, or zero if no clock is running.
func (r *Room) deadline() time.Time {
	if clocked, ok := r.game.(Clocked); ok {
		return clocked.deadline()
	}
	return time.Time{}
}

// ring ends the turn if its time is up, and reports whether it did.
func (r *Room) ring(now time.Time) bool {
	deadline := r.deadline()
	if deadline.IsZero() || now.Before(deadline) {
		return false
	}
	if r.game.(Clocked).timeUp() {
		r.finish()
	}
	return true
}

func (r *Room) act(player *Player, action Action) error {
	isHost := player == r.host()
	switch action.Type {
	case "start":
		return r.start(action, isHost)
	case "openVote":
		if !isHost || r.game == nil || r.phase() != r.game.talkPhase() {
			return errNotAllowed
		}
		r.game.table().phase = phaseVote
		return nil
	case "vote":
		return r.vote(player, action.Target)
	case "closeVote":
		if !isHost || r.phase() != phaseVote {
			return errNotAllowed
		}
		r.finish()
		return nil
	}
	if r.game == nil {
		return errBadRequest
	}
	err := r.game.act(player, action, isHost)
	if err == nil && r.phase() == phaseResult {
		r.finish()
	}
	return err
}

// start deals a new round to every connected player.
func (r *Room) start(action Action, isHost bool) error {
	deal := games[action.Game]
	if deal == nil {
		return errBadRequest
	}
	var playing []int
	for _, player := range r.connected() {
		playing = append(playing, player.id)
	}
	game, err := deal(playing, action)
	if err != nil {
		return err
	}
	if !isHost || (r.phase() != phaseLobby && r.phase() != phaseResult) {
		return errNotAllowed
	}
	r.game = game
	r.rounds++
	return nil
}

func (r *Room) vote(player *Player, target int) error {
	if r.phase() != phaseVote {
		return errNotAllowed
	}
	table := r.game.table()
	everyone, err := table.choose(table.votes, player.id, target)
	if everyone {
		r.finish()
	}
	return err
}

func (r *Room) finish() {
	r.game.table().phase = phaseResult
	r.game.finish(r)
}
