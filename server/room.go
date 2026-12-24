package main

import (
	"crypto/rand"
	"errors"
	"strings"
	"time"
	"unicode/utf8"
)

const (
	maxPlayers    = 12
	maxNameLength = 16
)

var (
	errBadRequest    = errors.New("badRequest")
	errRoomNotFound  = errors.New("roomNotFound")
	errRoomFull      = errors.New("roomFull")
	errNameTaken     = errors.New("nameTaken")
	errNotAllowed    = errors.New("notAllowed")
	errTooFewPlayers = errors.New("tooFewPlayers")
	errTooLow        = errors.New("tooLow")
)

// Player is one seat in a room; the score stays with the seat.
type Player struct {
	id       int
	name     string
	token    string
	score    int
	watchers map[chan struct{}]struct{}
}

func (p *Player) connected() bool { return len(p.watchers) > 0 }

func (p *Player) watch() chan struct{} {
	watcher := make(chan struct{}, 1)
	p.watchers[watcher] = struct{}{}
	return watcher
}

func (p *Player) unwatch(watcher chan struct{}) { delete(p.watchers, watcher) }

// Room is a group of friends playing together, in the order they joined.
type Room struct {
	code      string
	players   []*Player
	game      Game
	rounds    int
	alarm     *time.Timer
	lastTouch time.Time
}

func newRoom(code string) *Room { return &Room{code: code, lastTouch: time.Now()} }

// join seats a new player, or returns the seat of a disconnected player with the same name.
func (r *Room) join(name string) (*Player, error) {
	name = strings.TrimSpace(name)
	if name == "" || utf8.RuneCountInString(name) > maxNameLength {
		return nil, errBadRequest
	}
	for _, player := range r.players {
		if !strings.EqualFold(player.name, name) {
			continue
		}
		if player.connected() {
			return nil, errNameTaken
		}
		player.token = rand.Text()
		return player, nil
	}
	if len(r.players) == maxPlayers {
		return nil, errRoomFull
	}
	player := &Player{
		id:       len(r.players) + 1,
		name:     name,
		token:    rand.Text(),
		watchers: map[chan struct{}]struct{}{},
	}
	r.players = append(r.players, player)
	return player, nil
}

func (r *Room) byToken(token string) *Player {
	for _, player := range r.players {
		if player.token == token {
			return player
		}
	}
	return nil
}

func (r *Room) connected() []*Player {
	var connected []*Player
	for _, player := range r.players {
		if player.connected() {
			connected = append(connected, player)
		}
	}
	return connected
}

// host is the connected player who joined first, or nil in an empty room.
func (r *Room) host() *Player {
	if connected := r.connected(); len(connected) > 0 {
		return connected[0]
	}
	return nil
}

// changed keeps the room open, and tells every phone in it.
func (r *Room) changed() {
	r.lastTouch = time.Now()
	r.tell()
}

// tell makes every phone in the room fetch its new view.
func (r *Room) tell() {
	for _, player := range r.players {
		for watcher := range player.watchers {
			select {
			case watcher <- struct{}{}:
			default:
			}
		}
	}
}
