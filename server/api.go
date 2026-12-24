package main

import (
	"encoding/json"
	"fmt"
	"math/rand/v2"
	"net/http"
	"strings"
	"sync"
	"time"

	"rsc.io/qr"
)

const (
	codeLetters   = "BCDFGHJKLMNPQRSTVWXZ"
	codeLength    = 4
	maxRooms      = 500
	maxBodyBytes  = 48 << 10
	roomLifetime  = 30 * time.Minute
	heartbeatTime = 20 * time.Second
	qrMargin      = 2
)

var statuses = map[error]int{
	errBadRequest:    http.StatusBadRequest,
	errRoomNotFound:  http.StatusNotFound,
	errRoomFull:      http.StatusConflict,
	errNameTaken:     http.StatusConflict,
	errNotAllowed:    http.StatusConflict,
	errTooFewPlayers: http.StatusConflict,
	errTooLow:        http.StatusConflict,
}

// Server keeps every room in memory and serves the site.
type Server struct {
	http.Handler
	mu    sync.Mutex
	rooms map[string]*Room
}

func newServer(publicDir string) *Server {
	server := &Server{rooms: map[string]*Room{}}
	routes := http.NewServeMux()
	routes.HandleFunc("POST /api/rooms", server.create)
	routes.HandleFunc("GET /api/rooms/{code}", server.check)
	routes.HandleFunc("POST /api/rooms/{code}/players", server.join)
	routes.HandleFunc("GET /api/rooms/{code}/events", server.events)
	routes.HandleFunc("POST /api/rooms/{code}/actions", server.act)
	routes.HandleFunc("GET /api/rooms/{code}/qr.svg", drawQR)
	routes.Handle("/", site(publicDir))
	server.Handler = routes
	return server
}

func fail(w http.ResponseWriter, err error) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(statuses[err])
	json.NewEncoder(w).Encode(map[string]string{"error": err.Error()})
}

func read(w http.ResponseWriter, r *http.Request, body any) error {
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, maxBodyBytes)).Decode(body) != nil {
		return errBadRequest
	}
	return nil
}

func roomCode(r *http.Request) string { return strings.ToUpper(r.PathValue("code")) }

func (s *Server) freeCode() string {
	for {
		code := make([]byte, codeLength)
		for index := range code {
			code[index] = codeLetters[rand.IntN(len(codeLetters))]
		}
		if s.rooms[string(code)] == nil {
			return string(code)
		}
	}
}

func (s *Server) seat(w http.ResponseWriter, r *http.Request, find func() (*Room, error)) {
	var body struct{ Name string }
	if err := read(w, r, &body); err != nil {
		fail(w, err)
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	room, err := find()
	if err != nil {
		fail(w, err)
		return
	}
	player, err := room.join(body.Name)
	if err != nil {
		fail(w, err)
		return
	}
	s.rooms[room.code] = room
	room.changed()
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]string{"code": room.code, "token": player.token})
}

func (s *Server) create(w http.ResponseWriter, r *http.Request) {
	s.seat(w, r, func() (*Room, error) {
		if len(s.rooms) >= maxRooms {
			return nil, errRoomFull
		}
		return newRoom(s.freeCode()), nil
	})
}

func (s *Server) join(w http.ResponseWriter, r *http.Request) {
	s.seat(w, r, func() (*Room, error) {
		if room := s.rooms[roomCode(r)]; room != nil {
			return room, nil
		}
		return nil, errRoomNotFound
	})
}

func (s *Server) player(code, token string) (*Room, *Player) {
	if room := s.rooms[code]; room != nil {
		return room, room.byToken(token)
	}
	return nil, nil
}

func (s *Server) check(w http.ResponseWriter, r *http.Request) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, player := s.player(roomCode(r), r.FormValue("token")); player == nil {
		fail(w, errRoomNotFound)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) act(w http.ResponseWriter, r *http.Request) {
	var action Action
	if err := read(w, r, &action); err != nil {
		fail(w, err)
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	room, player := s.player(roomCode(r), action.Token)
	if player == nil {
		fail(w, errRoomNotFound)
		return
	}
	if err := room.act(player, action); err != nil {
		fail(w, err)
		return
	}
	room.changed()
	s.setAlarm(room)
	w.WriteHeader(http.StatusNoContent)
}

// setAlarm wakes the room when its turn ends by itself, unless the room is gone.
func (s *Server) setAlarm(room *Room) {
	if room.alarm != nil {
		room.alarm.Stop()
	}
	deadline := room.deadline()
	if deadline.IsZero() || s.rooms[room.code] != room {
		return
	}
	room.alarm = time.AfterFunc(time.Until(deadline), func() {
		s.mu.Lock()
		defer s.mu.Unlock()
		if room.ring(time.Now()) {
			room.tell()
		}
		s.setAlarm(room)
	})
}

func (s *Server) events(w http.ResponseWriter, r *http.Request) {
	s.mu.Lock()
	room, player := s.player(roomCode(r), r.FormValue("token"))
	if player == nil {
		s.mu.Unlock()
		fail(w, errRoomNotFound)
		return
	}
	watcher := player.watch()
	room.changed()
	s.mu.Unlock()
	defer func() {
		s.mu.Lock()
		defer s.mu.Unlock()
		player.unwatch(watcher)
		room.changed()
	}()

	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-store")
	stream := http.NewResponseController(w)
	heartbeat := time.NewTicker(heartbeatTime)
	defer heartbeat.Stop()
	for {
		select {
		case <-r.Context().Done():
			return
		case <-watcher:
			s.mu.Lock()
			view, err := json.Marshal(room.view(player))
			s.mu.Unlock()
			if err != nil {
				return
			}
			fmt.Fprintf(w, "data: %s\n\n", view)
		case <-heartbeat.C:
			fmt.Fprint(w, ":\n\n")
		}
		if stream.Flush() != nil {
			return
		}
	}
}

// sweep forgets rooms that have been empty for a while.
func (s *Server) sweep(now time.Time) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for code, room := range s.rooms {
		if room.host() == nil && now.Sub(room.lastTouch) > roomLifetime {
			delete(s.rooms, code)
		}
	}
}

func drawQR(w http.ResponseWriter, r *http.Request) {
	scheme := r.Header.Get("X-Forwarded-Proto")
	if scheme == "" {
		scheme = "http"
	}
	code, err := qr.Encode(scheme+"://"+r.Host+"/?room="+roomCode(r), qr.M)
	if err != nil {
		fail(w, errBadRequest)
		return
	}
	var dots strings.Builder
	for y := range code.Size {
		for x := range code.Size {
			if code.Black(x, y) {
				fmt.Fprintf(&dots, "M%d %dh1v1h-1z", x, y)
			}
		}
	}
	w.Header().Set("Content-Type", "image/svg+xml")
	fmt.Fprintf(w, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="%d %d %d %d" shape-rendering="crispEdges"><path fill="#0b1647" d="%s"/></svg>`,
		-qrMargin, -qrMargin, code.Size+2*qrMargin, code.Size+2*qrMargin, dots.String())
}
