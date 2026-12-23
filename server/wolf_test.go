package main

import (
	"errors"
	"slices"
	"testing"
	"time"
)

type village struct {
	room      *Room
	game      *Wolf
	wolves    []*Player
	seer      *Player
	villagers []*Player
}

func nightfall(t *testing.T, count int) village {
	t.Helper()
	names := []string{"Ana", "Beto", "Caro", "Dani", "Eva", "Fede", "Gabo", "Hugo", "Inés", "Juan", "Kike", "Luz"}
	room := roomWith(t, names[:count]...)
	if err := room.act(room.host(), Action{Type: "start", Game: "wolf"}); err != nil {
		t.Fatalf("start: %v", err)
	}
	v := village{room: room, game: room.game.(*Wolf)}
	for _, player := range room.players {
		switch v.game.roles[player.id] {
		case roleWolf:
			v.wolves = append(v.wolves, player)
		case roleSeer:
			v.seer = player
		default:
			v.villagers = append(v.villagers, player)
		}
	}
	return v
}

func (v village) detail(player *Player) WolfDetail {
	return v.room.view(player).Detail.(WolfDetail)
}

func (v village) pick(t *testing.T, player, target *Player) {
	t.Helper()
	if err := v.room.act(player, Action{Type: "pick", Target: target.id}); err != nil {
		t.Fatalf("%s picks %s: %v", player.name, target.name, err)
	}
}

func (v village) vote(t *testing.T, votes map[*Player]*Player) {
	t.Helper()
	if err := v.room.act(v.room.host(), Action{Type: "openVote"}); err != nil {
		t.Fatalf("openVote: %v", err)
	}
	for voter, target := range votes {
		if err := v.room.act(voter, Action{Type: "vote", Target: target.id}); err != nil {
			t.Fatalf("vote: %v", err)
		}
	}
	if v.room.phase() == phaseVote {
		if err := v.room.act(v.room.host(), Action{Type: "closeVote"}); err != nil {
			t.Fatalf("closeVote: %v", err)
		}
	}
}

func TestWolvesGrowWithTheGroupAndThereIsOneSeer(t *testing.T) {
	for count, wolves := range map[int]int{4: 1, 6: 1, 7: 2, 9: 2, 10: 3, 12: 3} {
		v := nightfall(t, count)
		if len(v.wolves) != wolves || v.seer == nil || len(v.villagers) != count-wolves-1 {
			t.Errorf("%d players: %d wolves, seer %v, %d villagers", count, len(v.wolves), v.seer != nil, len(v.villagers))
		}
	}
}

func TestWerewolfNeedsFourPlayers(t *testing.T) {
	room := roomWith(t, "Ana", "Beto", "Caro")
	if err := room.act(room.host(), Action{Type: "start", Game: "wolf"}); !errors.Is(err, errTooFewPlayers) {
		t.Errorf("three players: %v", err)
	}
}

func TestOnlyWolvesKnowThePack(t *testing.T) {
	v := nightfall(t, 7)
	pack := []int{v.wolves[0].id, v.wolves[1].id}
	if got := v.detail(v.wolves[0]).Pack; !slices.Equal(got, pack) {
		t.Errorf("wolf sees pack %v, want %v", got, pack)
	}
	for _, player := range append([]*Player{v.seer}, v.villagers...) {
		if detail := v.detail(player); detail.Pack != nil || detail.Result != nil {
			t.Errorf("%s (%s) sees %+v", player.name, detail.Role, detail)
		}
	}
}

func TestWhatEachRoleLearnsAtNight(t *testing.T) {
	v := nightfall(t, 6)
	wolf := v.wolves[0]
	watchesWolf, watchesSeer, watchesHome, scared := v.villagers[0], v.villagers[1], v.villagers[2], v.villagers[3]
	v.pick(t, wolf, scared)
	v.pick(t, watchesWolf, wolf)
	v.pick(t, watchesSeer, v.seer)
	v.pick(t, watchesHome, scared)
	v.pick(t, scared, wolf)
	if v.room.phase() != phaseNight || v.detail(watchesWolf).Clue != "" {
		t.Fatal("the night ended, or a clue arrived, before everyone chose")
	}
	v.pick(t, v.seer, wolf)
	if v.room.phase() != phaseDay {
		t.Fatalf("phase %q after everyone chose", v.room.phase())
	}
	for player, clue := range map[*Player]string{
		wolf: clueScared, watchesWolf: clueWentOut, watchesSeer: clueWentOut, watchesHome: clueStayedHome,
		scared: clueHowl, v.seer: clueIsWolf,
	} {
		if got := v.detail(player); got.Clue != clue {
			t.Errorf("%s (%s) learned %q, want %q", player.name, got.Role, got.Clue, clue)
		}
	}
}

func TestTheSeerCanClearSomeoneOrBeScared(t *testing.T) {
	v := nightfall(t, 4)
	v.pick(t, v.wolves[0], v.villagers[0])
	v.pick(t, v.villagers[0], v.seer)
	v.pick(t, v.villagers[1], v.seer)
	v.pick(t, v.seer, v.villagers[0])
	if clue := v.detail(v.seer).Clue; clue != clueNotWolf {
		t.Errorf("seer learned %q", clue)
	}
	v = nightfall(t, 4)
	v.pick(t, v.wolves[0], v.seer)
	v.pick(t, v.villagers[0], v.seer)
	v.pick(t, v.villagers[1], v.seer)
	v.pick(t, v.seer, v.wolves[0])
	if clue := v.detail(v.seer).Clue; clue != clueHowl {
		t.Errorf("scared seer learned %q", clue)
	}
}

func TestWolvesCannotScareTheirPack(t *testing.T) {
	v := nightfall(t, 7)
	if err := v.room.act(v.wolves[0], Action{Type: "pick", Target: v.wolves[1].id}); !errors.Is(err, errNotAllowed) {
		t.Errorf("scare a wolf: %v", err)
	}
}

func TestTheHostCanEndTheNightWithoutSomeone(t *testing.T) {
	v := nightfall(t, 4)
	if err := v.room.act(v.room.players[1], Action{Type: "endNight"}); !errors.Is(err, errNotAllowed) {
		t.Errorf("a guest ends the night: %v", err)
	}
	if err := v.room.act(v.room.host(), Action{Type: "endNight"}); err != nil {
		t.Fatal(err)
	}
	if clue := v.detail(v.seer).Clue; clue != clueAsleep {
		t.Errorf("someone who did not choose learned %q", clue)
	}
}

func TestTheDayHasAClock(t *testing.T) {
	v := nightfall(t, 4)
	v.room.act(v.room.host(), Action{Type: "endNight"})
	if left := v.detail(v.seer).SecondsLeft; left < 179 || left > 180 {
		t.Errorf("%d seconds at sunrise", left)
	}
	v.game.dayEnds = time.Now().Add(-time.Minute)
	if left := v.detail(v.seer).SecondsLeft; left != 0 {
		t.Errorf("%d seconds after the end", left)
	}
}

func TestVotingOutAWolfWinsTheGameForTheVillage(t *testing.T) {
	v := nightfall(t, 4)
	v.room.act(v.room.host(), Action{Type: "endNight"})
	wolf := v.wolves[0]
	v.vote(t, map[*Player]*Player{v.seer: wolf, v.villagers[0]: wolf, v.villagers[1]: v.seer, wolf: v.seer})
	result := v.detail(v.seer).Result
	if result.VillageWon || wolf.score != 2 || v.seer.score != 0 {
		t.Errorf("a tie saves the wolf: %+v, wolf %d, seer %d", result, wolf.score, v.seer.score)
	}

	v = nightfall(t, 7)
	v.room.act(v.room.host(), Action{Type: "endNight"})
	votes := map[*Player]*Player{v.seer: v.wolves[1], v.wolves[0]: v.seer}
	for _, villager := range v.villagers {
		votes[villager] = v.wolves[1]
	}
	v.vote(t, votes)
	result = v.detail(v.villagers[0]).Result
	if !result.VillageWon || v.villagers[0].score != 1 || v.seer.score != 1 || v.wolves[0].score != 0 {
		t.Errorf("one wolf voted out: %+v", result)
	}
	if len(result.Roles) != 7 || result.Roles[v.wolves[0].id] != roleWolf {
		t.Errorf("roles revealed: %v", result.Roles)
	}
}

func TestTheRoomCanSwitchGames(t *testing.T) {
	v := nightfall(t, 4)
	v.room.act(v.room.host(), Action{Type: "endNight"})
	v.vote(t, nil)
	if err := v.room.act(v.room.host(), Action{Type: "start", Game: "impostor", Deck: "food", Words: words}); err != nil {
		t.Fatalf("impostor after werewolf: %v", err)
	}
	if view := v.room.view(v.seer); view.Game != "impostor" || view.Phase != phaseClues || view.Round != 2 {
		t.Errorf("view %+v", view)
	}
	if err := v.room.act(v.room.host(), Action{Type: "pick", Target: v.seer.id}); !errors.Is(err, errBadRequest) {
		t.Errorf("a werewolf action in impostor: %v", err)
	}
}
