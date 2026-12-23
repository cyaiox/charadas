package main

import (
	"errors"
	"testing"
)

var words = []string{"Taco", "Sopa", "Pan"}

func roomWith(t *testing.T, names ...string) *Room {
	t.Helper()
	room := newRoom("BCDF")
	for _, name := range names {
		player, err := room.join(name)
		if err != nil {
			t.Fatalf("join(%q): %v", name, err)
		}
		player.watch()
	}
	return room
}

func start(room *Room, player *Player) error {
	return room.act(player, Action{Type: "start", Game: "impostor", Deck: "food", Words: words})
}

func detail(room *Room, player *Player) ImpostorDetail {
	return room.view(player).Detail.(ImpostorDetail)
}

func started(t *testing.T, names ...string) (*Room, *Player, []*Player) {
	t.Helper()
	room := roomWith(t, names...)
	if err := start(room, room.host()); err != nil {
		t.Fatalf("start: %v", err)
	}
	var impostor *Player
	var others []*Player
	for _, player := range room.players {
		if player.id == room.game.(*Impostor).impostor {
			impostor = player
		} else {
			others = append(others, player)
		}
	}
	return room, impostor, others
}

func voteAll(t *testing.T, room *Room, votes map[*Player]*Player) {
	t.Helper()
	if err := room.act(room.host(), Action{Type: "openVote"}); err != nil {
		t.Fatalf("openVote: %v", err)
	}
	for voter, target := range votes {
		if err := room.act(voter, Action{Type: "vote", Target: target.id}); err != nil {
			t.Fatalf("vote: %v", err)
		}
	}
}

func TestOnlyTheImpostorIsNotToldTheWord(t *testing.T) {
	room, impostor, others := started(t, "Ana", "Luis", "Eva", "Beto")
	if view := detail(room, impostor); view.Word != "" || !view.Impostor {
		t.Errorf("impostor sees word %q, impostor flag %v", view.Word, view.Impostor)
	}
	for _, player := range others {
		if view := detail(room, player); view.Word != room.game.(*Impostor).word || view.Impostor {
			t.Errorf("%s sees word %q, impostor flag %v", player.name, view.Word, view.Impostor)
		}
	}
}

func TestNobodyLearnsTheImpostorBeforeTheResult(t *testing.T) {
	room, _, others := started(t, "Ana", "Luis", "Eva")
	if detail(room, others[0]).Result != nil {
		t.Error("result visible during the clues")
	}
	voteAll(t, room, map[*Player]*Player{others[0]: others[1]})
	if result, voted := detail(room, others[1]).Result, room.view(others[1]).Voted; result != nil || voted != 1 {
		t.Errorf("during the vote: result %v, voted %d", result, voted)
	}
}

func TestSomeoneWhoJoinsMidRoundWaitsAndSeesNoSecret(t *testing.T) {
	room, _, _ := started(t, "Ana", "Luis", "Eva")
	late, err := room.join("Beto")
	if err != nil {
		t.Fatal(err)
	}
	late.watch()
	if view := detail(room, late); room.view(late).Playing || view.Word != "" || view.Impostor {
		t.Errorf("late player sees %+v", view)
	}
	if err := room.act(room.host(), Action{Type: "openVote"}); err != nil {
		t.Fatal(err)
	}
	if err := room.act(late, Action{Type: "vote", Target: room.players[0].id}); !errors.Is(err, errNotAllowed) {
		t.Errorf("late vote: %v", err)
	}
}

func TestCatchingTheImpostorScoresThoseWhoVotedForThem(t *testing.T) {
	room, impostor, others := started(t, "Ana", "Luis", "Eva", "Beto")
	voteAll(t, room, map[*Player]*Player{
		others[0]: impostor, others[1]: impostor, others[2]: others[0], impostor: others[0],
	})
	if room.phase() != phaseResult {
		t.Fatalf("phase %q after everyone voted", room.phase())
	}
	if detail(room, impostor).Result.Caught {
		t.Error("a tie must let the impostor escape")
	}
	if impostor.score != 2 || others[0].score != 1 || others[2].score != 0 {
		t.Errorf("tie scores: impostor %d, right %d, wrong %d", impostor.score, others[0].score, others[2].score)
	}

	room, impostor, others = started(t, "Ana", "Luis", "Eva", "Beto")
	voteAll(t, room, map[*Player]*Player{
		others[0]: impostor, others[1]: impostor, others[2]: impostor, impostor: others[0],
	})
	if !detail(room, impostor).Result.Caught || impostor.score != 0 || others[2].score != 1 {
		t.Errorf("caught %v, impostor %d, right %d", detail(room, impostor).Result.Caught, impostor.score, others[2].score)
	}
}

func TestTheHostCanCloseAVoteThatIsStuck(t *testing.T) {
	room, impostor, others := started(t, "Ana", "Luis", "Eva")
	voteAll(t, room, map[*Player]*Player{others[0]: impostor})
	if err := room.act(room.host(), Action{Type: "closeVote"}); err != nil {
		t.Fatal(err)
	}
	if result := detail(room, others[1]).Result; result == nil || !result.Caught || result.Impostor != impostor.id {
		t.Errorf("result %+v", result)
	}
}

func TestVotesThatAreRefused(t *testing.T) {
	room, _, others := started(t, "Ana", "Luis", "Eva")
	if err := room.act(others[0], Action{Type: "vote", Target: others[1].id}); !errors.Is(err, errNotAllowed) {
		t.Errorf("vote during the clues: %v", err)
	}
	voteAll(t, room, nil)
	if err := room.act(others[0], Action{Type: "vote", Target: others[0].id}); !errors.Is(err, errNotAllowed) {
		t.Errorf("vote for yourself: %v", err)
	}
	if err := room.act(others[0], Action{Type: "vote", Target: 99}); !errors.Is(err, errNotAllowed) {
		t.Errorf("vote for nobody: %v", err)
	}
}

func TestStartingNeedsTheHostAndThreeConnectedPlayers(t *testing.T) {
	room := roomWith(t, "Ana", "Luis")
	if err := start(room, room.host()); !errors.Is(err, errTooFewPlayers) {
		t.Errorf("two players: %v", err)
	}
	if _, err := room.join("Eva"); err != nil {
		t.Fatal(err)
	}
	if err := start(room, room.host()); !errors.Is(err, errTooFewPlayers) {
		t.Errorf("third player not connected: %v", err)
	}
	room.players[2].watch()
	if err := start(room, room.players[1]); !errors.Is(err, errNotAllowed) {
		t.Errorf("not the host: %v", err)
	}
	if err := start(room, room.host()); err != nil {
		t.Errorf("three players: %v", err)
	}
	if err := start(room, room.host()); !errors.Is(err, errNotAllowed) {
		t.Errorf("start during a round: %v", err)
	}
}

func TestTheNextFriendBecomesHostWhenTheHostDrops(t *testing.T) {
	room := newRoom("BCDF")
	ana, _ := room.join("Ana")
	luis, _ := room.join("Luis")
	stop := ana.watch()
	luis.watch()
	if room.host() != ana {
		t.Fatal("the first player should be host")
	}
	ana.unwatch(stop)
	if room.host() != luis {
		t.Error("the host did not pass on")
	}
}

func TestComingBackWithTheSameNameKeepsTheScore(t *testing.T) {
	room := roomWith(t, "Ana", "Luis")
	if _, err := room.join("ana "); !errors.Is(err, errNameTaken) {
		t.Errorf("name in use: %v", err)
	}
	eva, _ := room.join("Eva")
	eva.score = 5
	oldToken := eva.token
	back, err := room.join("EVA")
	if err != nil || back.score != 5 || back.token == oldToken || len(room.players) != 3 {
		t.Errorf("err %v, player %+v, %d players", err, back, len(room.players))
	}
}

func TestRoomsAndNamesHaveLimits(t *testing.T) {
	room := newRoom("BCDF")
	for _, name := range []string{"", "   ", "ABCDEFGHIJKLMNOPQ"} {
		if _, err := room.join(name); !errors.Is(err, errBadRequest) {
			t.Errorf("join(%q): %v", name, err)
		}
	}
	for index := range maxPlayers {
		if _, err := room.join(string(rune('A' + index))); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := room.join("Zoe"); !errors.Is(err, errRoomFull) {
		t.Errorf("one too many: %v", err)
	}
}
