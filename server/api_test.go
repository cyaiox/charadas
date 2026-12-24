package main

import (
	"bufio"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/synctest"
	"time"
)

type guest struct {
	code, token string
	views       chan View
}

func post(t *testing.T, url, body string) (int, map[string]string) {
	t.Helper()
	response, err := http.Post(url, "application/json", strings.NewReader(body))
	if err != nil {
		t.Fatal(err)
	}
	defer response.Body.Close()
	var answer map[string]string
	json.NewDecoder(response.Body).Decode(&answer)
	return response.StatusCode, answer
}

func listen(t *testing.T, base string, seat map[string]string) guest {
	t.Helper()
	response, err := http.Get(base + "/api/rooms/" + seat["code"] + "/events?token=" + seat["token"])
	if err != nil || response.StatusCode != http.StatusOK {
		t.Fatalf("events: %v %v", err, response)
	}
	t.Cleanup(func() { response.Body.Close() })
	views := make(chan View, 100)
	go func() {
		lines := bufio.NewScanner(response.Body)
		for lines.Scan() {
			if data, ok := strings.CutPrefix(lines.Text(), "data: "); ok {
				var view View
				json.Unmarshal([]byte(data), &view)
				views <- view
			}
		}
	}()
	return guest{seat["code"], seat["token"], views}
}

func (g guest) until(t *testing.T, matches func(View) bool) View {
	t.Helper()
	timeout := time.After(2 * time.Second)
	for {
		select {
		case view := <-g.views:
			if matches(view) {
				return view
			}
		case <-timeout:
			t.Fatal("the expected update never arrived")
		}
	}
}

func TestARoundOverHTTP(t *testing.T) {
	site := httptest.NewServer(newServer(t.TempDir()))
	t.Cleanup(site.Close)
	_, seat := post(t, site.URL+"/api/rooms", `{"name":"Ana"}`)
	guests := []guest{listen(t, site.URL, seat)}
	for _, name := range []string{"Luis", "Eva"} {
		_, joined := post(t, site.URL+"/api/rooms/"+strings.ToLower(seat["code"])+"/players", `{"name":"`+name+`"}`)
		guests = append(guests, listen(t, site.URL, joined))
	}
	guests[0].until(t, func(view View) bool { return len(view.Players) == 3 && view.Players[2].Connected })

	act := func(g guest, action string) int {
		status, _ := post(t, site.URL+"/api/rooms/"+g.code+"/actions", `{"token":"`+g.token+`",`+action+`}`)
		return status
	}
	if status := act(guests[1], `"type":"start","game":"impostor","deck":"food","words":["Taco"]`); status != http.StatusConflict {
		t.Errorf("start by a guest: %d", status)
	}
	if status := act(guests[0], `"type":"start","game":"impostor","deck":"food","words":["Taco"]`); status != http.StatusNoContent {
		t.Fatalf("start: %d", status)
	}
	impostors := 0
	for _, g := range guests {
		view := g.until(t, func(view View) bool { return view.Phase == phaseClues })
		secret := view.Detail.(map[string]any)
		if secret["impostor"] == true {
			impostors++
			if secret["word"] != nil {
				t.Error("the word reached the impostor's phone")
			}
		} else if secret["word"] != "Taco" {
			t.Errorf("word %q", secret["word"])
		}
	}
	if impostors != 1 {
		t.Errorf("%d impostors", impostors)
	}
}

func TestRequestsThatAreRefused(t *testing.T) {
	site := httptest.NewServer(newServer(t.TempDir()))
	t.Cleanup(site.Close)
	_, seat := post(t, site.URL+"/api/rooms", `{"name":"Ana"}`)
	room := site.URL + "/api/rooms/" + seat["code"]
	manyWords := `{"token":"` + seat["token"] + `","type":"start","game":"impostor","deck":"food","words":["` + strings.Repeat(`a","`, 60) + `a"]}`
	cases := []struct {
		name, url, body string
		status          int
		reason          string
	}{
		{"unknown room", site.URL + "/api/rooms/ZZZZ/players", `{"name":"Eva"}`, 404, "roomNotFound"},
		{"no name", site.URL + "/api/rooms", `{"name":""}`, 400, "badRequest"},
		{"not JSON", site.URL + "/api/rooms", `name`, 400, "badRequest"},
		{"stranger", room + "/actions", `{"token":"x","type":"openVote"}`, 404, "roomNotFound"},
		{"unknown action", room + "/actions", `{"token":"` + seat["token"] + `","type":"cheat"}`, 400, "badRequest"},
		{"too many words", room + "/actions", manyWords, 400, "badRequest"},
		{"huge body", site.URL + "/api/rooms", `{"name":"` + strings.Repeat("a", 20000) + `"}`, 400, "badRequest"},
	}
	for _, test := range cases {
		if status, answer := post(t, test.url, test.body); status != test.status || answer["error"] != test.reason {
			t.Errorf("%s: %d %q", test.name, status, answer["error"])
		}
	}
}

func TestEmptyRoomsAreForgotten(t *testing.T) {
	server := newServer(t.TempDir())
	busy, quiet := newRoom("BUSY"), newRoom("QUIT")
	player, _ := busy.join("Ana")
	player.watch()
	quiet.join("Luis")
	server.rooms = map[string]*Room{"BUSY": busy, "QUIT": quiet}
	server.sweep(time.Now().Add(roomLifetime / 2))
	if len(server.rooms) != 2 {
		t.Fatal("rooms were forgotten too early")
	}
	server.sweep(time.Now().Add(2 * roomLifetime))
	if len(server.rooms) != 1 || server.rooms["BUSY"] == nil {
		t.Errorf("rooms left: %v", server.rooms)
	}
}

func TestAbandonedGamesAreForgotten(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		server := newServer(t.TempDir())
		b := newCards(t, 2)
		locked := func(check func()) {
			synctest.Wait()
			server.mu.Lock()
			defer server.mu.Unlock()
			check()
		}
		locked(func() {
			server.rooms[b.room.code] = b.room
			for _, player := range b.room.players {
				clear(player.watchers)
			}
			server.setAlarm(b.room)
		})
		time.Sleep(time.Minute)
		locked(func() {
			if b.game.last == nil || b.game.last.Kind != moveSlow {
				t.Fatalf("the clock did not run: %+v", b.game.last)
			}
		})
		time.Sleep(roomLifetime)
		server.sweep(time.Now())
		time.Sleep(time.Minute)
		var stopped time.Time
		locked(func() {
			if server.rooms[b.room.code] != nil {
				t.Fatal("a game that nobody plays keeps its room open")
			}
			stopped = b.game.ends
		})
		time.Sleep(time.Minute)
		locked(func() {
			if b.game.ends != stopped {
				t.Error("the clock of a forgotten room is still running")
			}
		})
	})
}
