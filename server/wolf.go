package main

import (
	"math"
	"math/rand/v2"
	"slices"
	"time"
)

const (
	phaseNight = "night"
	phaseDay   = "day"

	roleWolf     = "wolf"
	roleSeer     = "seer"
	roleVillager = "villager"

	clueScared     = "scared"
	clueHowl       = "howl"
	clueAsleep     = "asleep"
	clueIsWolf     = "isWolf"
	clueNotWolf    = "notWolf"
	clueWentOut    = "wentOut"
	clueStayedHome = "stayedHome"

	wolfPlayers      = 4
	playersPerWolf   = 3
	dayLength        = 3 * time.Minute
	pointsForVillage = 1
	pointsForWolves  = 2
)

// Wolf is a round of one night, one talk, and one vote.
type Wolf struct {
	Table
	roles   map[int]string
	picks   Choices
	dayEnds time.Time
}

// WolfDetail is what one player may know about the round.
type WolfDetail struct {
	Role        string      `json:"role,omitempty"`
	Pack        []int       `json:"pack,omitempty"`
	Picked      int         `json:"picked"`
	YourPick    int         `json:"yourPick,omitempty"`
	Clue        string      `json:"clue,omitempty"`
	SecondsLeft int         `json:"secondsLeft"`
	Result      *WolfResult `json:"result,omitempty"`
}

// WolfResult reveals the round once the vote is over.
type WolfResult struct {
	Roles      map[int]string `json:"roles"`
	VillageWon bool           `json:"villageWon"`
}

func dealWolf(playing []int, _ Action) (Game, error) {
	if len(playing) < wolfPlayers {
		return nil, errTooFewPlayers
	}
	wolves := max(1, (len(playing)-1)/playersPerWolf)
	roles := map[int]string{}
	for position, index := range rand.Perm(len(playing)) {
		switch {
		case position < wolves:
			roles[playing[index]] = roleWolf
		case position == wolves:
			roles[playing[index]] = roleSeer
		default:
			roles[playing[index]] = roleVillager
		}
	}
	return &Wolf{Table: newTable(phaseNight, playing), roles: roles, picks: Choices{}}, nil
}

func (g *Wolf) name() string { return "wolf" }

func (g *Wolf) talkPhase() string { return phaseDay }

func (g *Wolf) pack() []int {
	var pack []int
	for _, player := range g.playing {
		if g.roles[player] == roleWolf {
			pack = append(pack, player)
		}
	}
	return pack
}

func (g *Wolf) act(player *Player, action Action, isHost bool) error {
	switch action.Type {
	case "pick":
		return g.pick(player.id, action.Target)
	case "endNight":
		if !isHost || g.phase != phaseNight {
			return errNotAllowed
		}
		g.sunrise()
		return nil
	}
	return errBadRequest
}

func (g *Wolf) pick(player, target int) error {
	if g.phase != phaseNight || (g.roles[player] == roleWolf && g.roles[target] == roleWolf) {
		return errNotAllowed
	}
	everyone, err := g.choose(g.picks, player, target)
	if everyone {
		g.sunrise()
	}
	return err
}

func (g *Wolf) sunrise() {
	g.phase = phaseDay
	g.dayEnds = time.Now().Add(dayLength)
}

func (g *Wolf) isScared(player int) bool {
	return slices.ContainsFunc(g.pack(), func(wolf int) bool { return g.picks[wolf] == player })
}

// clue is what a player learned at night; only wolves and the seer leave home.
func (g *Wolf) clue(player int) string {
	target, chose := g.picks[player]
	role := g.roles[player]
	switch {
	case role == roleWolf && chose:
		return clueScared
	case g.isScared(player):
		return clueHowl
	case !chose:
		return clueAsleep
	case role == roleSeer && g.roles[target] == roleWolf:
		return clueIsWolf
	case role == roleSeer:
		return clueNotWolf
	case g.roles[target] == roleVillager:
		return clueStayedHome
	default:
		return clueWentOut
	}
}

func (g *Wolf) finish(room *Room) {
	villageWon := g.votedOut(g.pack()...)
	for _, player := range room.players {
		role := g.roles[player.id]
		if role == roleWolf && !villageWon {
			player.score += pointsForWolves
		}
		if role != "" && role != roleWolf && villageWon {
			player.score += pointsForVillage
		}
	}
}

func (g *Wolf) detail(player *Player) any {
	role := g.roles[player.id]
	detail := WolfDetail{Role: role, Picked: len(g.picks), YourPick: g.picks[player.id]}
	if role == roleWolf {
		detail.Pack = g.pack()
	}
	if role != "" && g.phase != phaseNight {
		detail.Clue = g.clue(player.id)
	}
	if g.phase == phaseDay {
		detail.SecondsLeft = max(0, int(math.Ceil(time.Until(g.dayEnds).Seconds())))
	}
	if g.phase == phaseResult {
		detail.Result = &WolfResult{Roles: g.roles, VillageWon: g.votedOut(g.pack()...)}
	}
	return detail
}
