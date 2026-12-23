package main

import (
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
	"testing/synctest"
	"time"
)

var sailors = []string{"Ana", "Beto", "Caro", "Dani", "Eva", "Fede", "Gabo", "Hugo", "Inés", "Juan", "Kike", "Luz"}

type sea struct {
	room *Room
	game *Naval
}

func setSail(t *testing.T, count int) sea {
	t.Helper()
	room := roomWith(t, sailors[:count]...)
	if err := room.act(room.host(), Action{Type: "start", Game: "naval"}); err != nil {
		t.Fatalf("start: %v", err)
	}
	return sea{room: room, game: room.game.(*Naval)}
}

func battle(t *testing.T, count int) sea {
	t.Helper()
	s := setSail(t, count)
	s.do(t, s.room.host(), Action{Type: "battle"})
	return s
}

func (s sea) do(t *testing.T, player *Player, action Action) {
	t.Helper()
	if err := s.room.act(player, action); err != nil {
		t.Fatalf("%s %s %d: %v", player.name, action.Type, action.Target, err)
	}
}

func (s sea) team(index int) []*Player {
	var team []*Player
	for _, id := range s.game.fleets[index].captains {
		team = append(team, s.room.players[id-1])
	}
	return team
}

func (s sea) detail(player *Player) NavalDetail {
	return s.room.view(player).Detail.(NavalDetail)
}

func (s sea) fire() { s.room.ring(time.Now().Add(time.Minute)) }

func (s sea) sinkAllBut(fleet int, cell int) {
	for _, ship := range s.game.fleets[fleet].ships {
		for _, other := range ship.cells {
			if other != cell {
				s.game.fleets[fleet].shots[other] = true
			}
		}
	}
}

func water(fleet *Fleet) []int {
	var cells []int
	for cell := range seaSize * seaSize {
		if !fleet.hasShip(cell) {
			cells = append(cells, cell)
		}
	}
	return cells
}

func distance(a, b int) int {
	rows, columns := a/seaSize-b/seaSize, a%seaSize-b%seaSize
	return max(rows, -rows, columns, -columns)
}

func checkFleet(t *testing.T, fleet *Fleet) {
	t.Helper()
	for index, ship := range fleet.ships {
		step := ship.cells[1] - ship.cells[0]
		for position, cell := range ship.cells {
			if cell < 0 || cell >= seaSize*seaSize || cell != ship.cells[0]+step*position {
				t.Fatalf("ship %v is broken or outside", ship.cells)
			}
			if step == 1 && cell/seaSize != ship.cells[0]/seaSize {
				t.Fatalf("ship %v turns the corner", ship.cells)
			}
			for _, other := range fleet.ships[index+1:] {
				if slices.ContainsFunc(other.cells, func(near int) bool { return distance(cell, near) < 2 }) {
					t.Fatalf("ships %v and %v touch", ship.cells, other.cells)
				}
			}
		}
	}
}

func TestEveryoneCaptainsAShipAndFleetsMatch(t *testing.T) {
	for count, ships := range map[int]int{2: 4, 3: 4, 8: 4, 9: 5, 10: 5, 11: 6, 12: 6} {
		s := setSail(t, count)
		lengths := [2][]int{}
		for index, fleet := range s.game.fleets {
			checkFleet(t, fleet)
			for _, ship := range fleet.ships {
				lengths[index] = append(lengths[index], len(ship.cells))
			}
		}
		if len(lengths[0]) != ships || !slices.Equal(lengths[0], lengths[1]) {
			t.Errorf("%d players: fleets %v, want %d ships each", count, lengths, ships)
		}
		for _, player := range s.room.players {
			if s.detail(player).Shots < 1 {
				t.Errorf("%d players: %s has no ship", count, player.name)
			}
		}
	}
}

func TestSeaBattleNeedsTwoPlayers(t *testing.T) {
	room := roomWith(t, "Ana")
	if err := room.act(room.host(), Action{Type: "start", Game: "naval"}); !errors.Is(err, errTooFewPlayers) {
		t.Errorf("one player: %v", err)
	}
}

func TestMovingShipsLeavesTheRestInPlace(t *testing.T) {
	s := setSail(t, 12)
	captain := s.team(0)[0]
	before := map[int][]int{}
	for index, ship := range s.game.fleets[0].ships {
		before[index] = ship.cells
	}
	moved := false
	for range 50 {
		s.do(t, captain, Action{Type: "moveShips"})
		checkFleet(t, s.game.fleets[0])
		for index, ship := range s.game.fleets[0].ships {
			same := slices.Equal(ship.cells, before[index])
			if ship.captain == captain.id {
				moved = moved || !same
			} else if !same {
				t.Fatalf("%s moved the ship of another captain", captain.name)
			}
		}
	}
	if !moved {
		t.Error("the ship never moved")
	}
}

func TestSwitchingTeams(t *testing.T) {
	s := setSail(t, 4)
	player := s.team(0)[0]
	s.do(t, player, Action{Type: "switchTeam"})
	if s.game.teamOf(player.id) != 1 || len(s.team(0)) != 1 || len(s.team(1)) != 3 {
		t.Errorf("teams %v and %v", s.team(0), s.team(1))
	}
	if lonely := s.team(0)[0]; s.detail(lonely).Shots != 4 {
		t.Errorf("alone against three, %s has %d ships", lonely.name, s.detail(lonely).Shots)
	}
	if err := s.room.act(s.team(0)[0], Action{Type: "switchTeam"}); !errors.Is(err, errNotAllowed) {
		t.Errorf("leaving a team empty: %v", err)
	}
	full := setSail(t, 12)
	if err := full.room.act(full.room.host(), Action{Type: "switchTeam"}); !errors.Is(err, errNotAllowed) {
		t.Errorf("a seventh captain: %v", err)
	}
	fighting := battle(t, 4)
	for _, action := range []string{"switchTeam", "moveShips", "battle"} {
		if err := fighting.room.act(fighting.room.host(), Action{Type: action}); !errors.Is(err, errNotAllowed) {
			t.Errorf("%s during the battle: %v", action, err)
		}
	}
}

func TestOnlyTheHostStartsTheBattle(t *testing.T) {
	s := setSail(t, 2)
	if err := s.room.act(s.room.players[1], Action{Type: "battle"}); !errors.Is(err, errNotAllowed) {
		t.Errorf("a guest starts the battle: %v", err)
	}
	if err := s.room.act(s.room.host(), Action{Type: "aim"}); !errors.Is(err, errNotAllowed) {
		t.Errorf("aiming before the battle: %v", err)
	}
	if !s.room.deadline().IsZero() {
		t.Error("the clock runs before the battle")
	}
}

func TestAimsAreSharedWithTheTeamOnly(t *testing.T) {
	s := battle(t, 8)
	us, them := s.team(0), s.team(1)
	s.do(t, us[0], Action{Type: "aim", Target: 5})
	if aims := s.detail(us[1]).Aims; aims[5] != us[0].id || len(aims) != 1 {
		t.Errorf("teammate sees %v", aims)
	}
	if aims := s.detail(them[0]).Aims; len(aims) != 0 {
		t.Errorf("the enemy sees %v", aims)
	}
	if err := s.room.act(us[1], Action{Type: "aim", Target: 5}); !errors.Is(err, errNotAllowed) {
		t.Errorf("same target twice: %v", err)
	}
	s.do(t, us[0], Action{Type: "aim", Target: 9})
	if aims := s.detail(us[0]).Aims; aims[9] != us[0].id || len(aims) != 1 {
		t.Errorf("one ship, but aims %v", aims)
	}
	s.do(t, us[0], Action{Type: "aim", Target: 9})
	if aims := s.detail(us[0]).Aims; len(aims) != 0 {
		t.Errorf("a second tap leaves %v", aims)
	}
	for _, cell := range []int{-1, seaSize * seaSize} {
		if err := s.room.act(us[0], Action{Type: "aim", Target: cell}); !errors.Is(err, errNotAllowed) {
			t.Errorf("aim at %d: %v", cell, err)
		}
	}
}

func TestEnemyShipsStaySecretUntilTheySink(t *testing.T) {
	s := battle(t, 2)
	us, target := s.team(0)[0], s.game.fleets[1].ships[3]
	for _, cell := range target.cells {
		s.do(t, us, Action{Type: "aim", Target: cell})
	}
	for _, cell := range water(s.game.fleets[1])[:2] {
		s.do(t, us, Action{Type: "aim", Target: cell})
	}
	for _, ship := range s.detail(us).Enemy.Ships {
		if ship.Cells != nil || ship.Sunk {
			t.Errorf("enemy ship before firing: %+v", ship)
		}
	}
	s.fire()
	enemy := s.detail(us).Enemy
	for index, ship := range enemy.Ships {
		if sunk := index == 3; ship.Sunk != sunk || (ship.Cells != nil) != sunk {
			t.Errorf("enemy ship %d after firing: %+v", index, ship)
		}
	}
	if len(enemy.Hits) != 2 || len(enemy.Misses) != 2 || len(enemy.Fresh) != 4 {
		t.Errorf("hits %v, misses %v, fresh %v", enemy.Hits, enemy.Misses, enemy.Fresh)
	}
	if err := s.room.act(us, Action{Type: "aim", Target: enemy.Misses[0]}); !errors.Is(err, errNotAllowed) {
		t.Errorf("firing twice at the same place: %v", err)
	}
	late, _ := s.room.join("Zoe")
	late.watch()
	if detail := s.detail(late); detail.Own != nil || detail.Enemy != nil {
		t.Errorf("someone who arrives late sees %+v", detail)
	}
	if err := s.room.act(late, Action{Type: "aim", Target: 1}); !errors.Is(err, errNotAllowed) {
		t.Errorf("someone who arrives late aims: %v", err)
	}
}

func TestShipsWithoutATargetFireAtRandom(t *testing.T) {
	s := battle(t, 3)
	for salvo := 1; salvo <= 3; salvo++ {
		s.fire()
		for index, fleet := range s.game.fleets {
			if len(fleet.shots) != 4*salvo || len(fleet.fresh) != 4 {
				t.Errorf("salvo %d, fleet %d received %d shots, %d of them new", salvo, index, len(fleet.shots), len(fleet.fresh))
			}
		}
	}
}

func TestTheLastSalvoCanHaveFewerTargetsThanShips(t *testing.T) {
	s := battle(t, 12)
	for _, fleet := range s.game.fleets {
		open := fleet.ships[0].cells[0]
		for cell := range seaSize * seaSize {
			if cell != open {
				fleet.shots[cell] = true
			}
		}
	}
	s.fire()
	if s.room.phase() != phaseResult {
		t.Errorf("phase %q", s.room.phase())
	}
}

func TestSinkingTheFleetWins(t *testing.T) {
	s := battle(t, 4)
	last := s.game.fleets[1].ships[0].cells[0]
	s.sinkAllBut(1, last)
	winner := s.team(0)[0]
	s.do(t, winner, Action{Type: "aim", Target: last})
	s.fire()
	if s.room.phase() != phaseResult || winner.score != 1 || s.team(0)[1].score != 1 || s.team(1)[0].score != 0 {
		t.Fatalf("phase %q, scores %d and %d", s.room.phase(), winner.score, s.team(1)[0].score)
	}
	detail := s.detail(s.team(1)[0])
	if !slices.Equal(detail.Result.Winners, s.game.fleets[0].captains) || detail.Result.Hits[winner.id] < 1 {
		t.Errorf("result %+v", detail.Result)
	}
	if slices.ContainsFunc(detail.Enemy.Ships, func(ship ShipView) bool { return ship.Cells == nil }) {
		t.Error("the winners' ships are not revealed at the end")
	}
	if !s.room.deadline().IsZero() {
		t.Error("the clock still runs after the battle")
	}
}

func TestSinkingEachOtherIsADraw(t *testing.T) {
	s := battle(t, 2)
	for index := range s.game.fleets {
		last := s.game.fleets[1-index].ships[0].cells[0]
		s.sinkAllBut(1-index, last)
		s.do(t, s.team(index)[0], Action{Type: "aim", Target: last})
	}
	s.fire()
	if result := s.detail(s.room.host()).Result; result == nil || len(result.Winners) != 0 || s.room.host().score != 0 {
		t.Errorf("result %+v", result)
	}
}

func TestPhonesNeverGetNullLists(t *testing.T) {
	s := battle(t, 2)
	view, err := json.Marshal(s.room.view(s.room.host()))
	if err != nil || strings.Contains(string(view), "null") {
		t.Errorf("%s %v", view, err)
	}
}

func TestTheServerFiresWhenTheTimeIsUp(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		s := setSail(t, 2)
		server := newServer(t.TempDir())
		server.rooms[s.room.code] = s.room
		post := func(player *Player, action Action) {
			t.Helper()
			action.Token = player.token
			body, _ := json.Marshal(action)
			answer := httptest.NewRecorder()
			server.ServeHTTP(answer, httptest.NewRequest("POST", "/api/rooms/"+s.room.code+"/actions", strings.NewReader(string(body))))
			if answer.Code != http.StatusNoContent {
				t.Fatalf("%s: %d %s", action.Type, answer.Code, answer.Body)
			}
		}
		salvo := func() int {
			synctest.Wait()
			server.mu.Lock()
			defer server.mu.Unlock()
			return s.detail(s.room.host()).Salvo
		}
		post(s.room.host(), Action{Type: "battle"})
		time.Sleep(aimLength - time.Second)
		if salvo() != 0 {
			t.Fatal("fired too early")
		}
		time.Sleep(time.Second)
		if salvo() != 1 {
			t.Fatal("nobody aimed, and nothing was fired")
		}
		for index := range s.game.fleets {
			enemy := s.game.fleets[1-index]
			aimed := 0
			for _, cell := range water(enemy) {
				if aimed < 4 && !enemy.shots[cell] {
					post(s.team(index)[0], Action{Type: "aim", Target: cell})
					aimed++
				}
			}
		}
		time.Sleep(fireWarning)
		if salvo() != 2 {
			t.Fatal("everyone aimed, and the ships kept waiting")
		}
		time.Sleep(10 * time.Minute)
		synctest.Wait()
		if s.room.phase() != phaseResult {
			t.Errorf("an abandoned battle never ends: %q after %d salvos", s.room.phase(), salvo())
		}
	})
}
