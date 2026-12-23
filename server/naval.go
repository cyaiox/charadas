package main

import (
	"math/rand/v2"
	"slices"
	"time"
)

const (
	phaseFleet = "fleet"
	phaseAim   = "aim"

	navalPlayers  = 2
	seaSize       = 8
	smallestFleet = 4
	largestFleet  = maxPlayers / 2
	aimLength     = 20 * time.Second
	fireWarning   = 3 * time.Second
	pointsForSea  = 1
)

var shipLengths = [largestFleet]int{4, 3, 3, 2, 2, 2}

// Ship fires one shot in every salvo, wherever its captain aims.
type Ship struct {
	captain int
	cells   []int
}

// Fleet is one team, its ships, and the shots it has received.
type Fleet struct {
	captains []int
	ships    []Ship
	shots    map[int]bool
	fresh    []int
}

// Naval is a battle between two teams that fire at the same time.
type Naval struct {
	Table
	fleets [2]*Fleet
	aims   map[int][]int
	hits   map[int]int
	salvo  int
	ends   time.Time
}

// NavalDetail is what one player may know about the battle.
type NavalDetail struct {
	Own        *FleetView   `json:"own,omitempty"`
	Enemy      *FleetView   `json:"enemy,omitempty"`
	Aims       map[int]int  `json:"aims"`
	Shots      int          `json:"shots"`
	Waiting    []int        `json:"waiting"`
	Salvo      int          `json:"salvo"`
	MillisLeft int64        `json:"millisLeft"`
	Result     *NavalResult `json:"result,omitempty"`
}

// FleetView is what one team may know about a fleet.
type FleetView struct {
	Captains []int      `json:"captains"`
	Ships    []ShipView `json:"ships"`
	Hits     []int      `json:"hits"`
	Misses   []int      `json:"misses"`
	Fresh    []int      `json:"fresh"`
}

// ShipView has no cells while they are a secret.
type ShipView struct {
	Captain int   `json:"captain"`
	Length  int   `json:"length"`
	Sunk    bool  `json:"sunk"`
	Cells   []int `json:"cells,omitempty"`
}

// NavalResult names the winners, nobody in a draw, and counts each player's hits.
type NavalResult struct {
	Winners []int       `json:"winners"`
	Hits    map[int]int `json:"hits"`
}

func touching(a, b int) bool {
	rows, columns := a/seaSize-b/seaSize, a%seaSize-b%seaSize
	return rows*rows <= 1 && columns*columns <= 1
}

// spots lists every place where a ship fits without touching the others.
func spots(length int, others []Ship) [][]int {
	var free [][]int
	for start := range seaSize * seaSize {
		for _, step := range []int{1, seaSize} {
			end := start + step*(length-1)
			if end >= seaSize*seaSize || (step == 1 && end/seaSize != start/seaSize) {
				continue
			}
			var cells []int
			for cell := start; cell <= end; cell += step {
				cells = append(cells, cell)
			}
			if !slices.ContainsFunc(others, func(other Ship) bool { return other.touches(cells) }) {
				free = append(free, cells)
			}
		}
	}
	return free
}

func (s Ship) touches(cells []int) bool {
	return slices.ContainsFunc(s.cells, func(own int) bool {
		return slices.ContainsFunc(cells, func(cell int) bool { return touching(own, cell) })
	})
}

// launch places a new fleet, giving every captain at least one ship.
func (f *Fleet) launch(count int) {
	f.shots = map[int]bool{}
	f.ships = nil
	for len(f.ships) < count {
		index := len(f.ships)
		free := spots(shipLengths[index], f.ships)
		if len(free) == 0 {
			f.ships = nil
			continue
		}
		f.ships = append(f.ships, Ship{captain: f.captains[index%len(f.captains)], cells: free[rand.IntN(len(free))]})
	}
}

func (f *Fleet) move(captain int) {
	for index, ship := range f.ships {
		if ship.captain != captain {
			continue
		}
		others := slices.Concat(f.ships[:index], f.ships[index+1:])
		free := spots(len(ship.cells), others)
		f.ships[index].cells = free[rand.IntN(len(free))]
	}
}

func (f *Fleet) hasShip(cell int) bool {
	return slices.ContainsFunc(f.ships, func(ship Ship) bool { return slices.Contains(ship.cells, cell) })
}

func (f *Fleet) hasSunk(ship Ship) bool {
	return !slices.ContainsFunc(ship.cells, func(cell int) bool { return !f.shots[cell] })
}

func (f *Fleet) lost() bool {
	return !slices.ContainsFunc(f.ships, func(ship Ship) bool { return !f.hasSunk(ship) })
}

func (f *Fleet) shipsOf(captain int) int {
	count := 0
	for _, ship := range f.ships {
		if ship.captain == captain {
			count++
		}
	}
	return count
}

func (f *Fleet) view(revealed bool) *FleetView {
	view := &FleetView{Captains: f.captains, Hits: []int{}, Misses: []int{}, Fresh: append([]int{}, f.fresh...)}
	for _, ship := range f.ships {
		shown := ShipView{Captain: ship.captain, Length: len(ship.cells), Sunk: f.hasSunk(ship)}
		if revealed || shown.Sunk {
			shown.Cells = ship.cells
		}
		view.Ships = append(view.Ships, shown)
	}
	for cell := range seaSize * seaSize {
		if f.shots[cell] && f.hasShip(cell) {
			view.Hits = append(view.Hits, cell)
		} else if f.shots[cell] {
			view.Misses = append(view.Misses, cell)
		}
	}
	return view
}

func dealNaval(playing []int, _ Action) (Game, error) {
	if len(playing) < navalPlayers {
		return nil, errTooFewPlayers
	}
	game := &Naval{
		Table:  newTable(phaseFleet, playing),
		fleets: [2]*Fleet{{}, {}},
		aims:   map[int][]int{},
		hits:   map[int]int{},
	}
	for position, index := range rand.Perm(len(playing)) {
		fleet := game.fleets[position%2]
		fleet.captains = append(fleet.captains, playing[index])
	}
	game.launch()
	return game, nil
}

func (g *Naval) name() string { return "naval" }

func (g *Naval) talkPhase() string { return "" }

func (g *Naval) launch() {
	count := max(smallestFleet, len(g.fleets[0].captains), len(g.fleets[1].captains))
	for _, fleet := range g.fleets {
		fleet.launch(count)
	}
}

func (g *Naval) teamOf(player int) int {
	return slices.IndexFunc(g.fleets[:], func(fleet *Fleet) bool { return slices.Contains(fleet.captains, player) })
}

func (g *Naval) act(player *Player, action Action, isHost bool) error {
	team := g.teamOf(player.id)
	switch action.Type {
	case "switchTeam":
		return g.switchTeam(player.id, team)
	case "moveShips":
		if g.phase != phaseFleet || team < 0 {
			return errNotAllowed
		}
		g.fleets[team].move(player.id)
		return nil
	case "battle":
		if g.phase != phaseFleet || !isHost {
			return errNotAllowed
		}
		g.phase = phaseAim
		g.ends = time.Now().Add(aimLength)
		return nil
	case "aim":
		return g.aim(player.id, team, action.Target)
	}
	return errBadRequest
}

func (g *Naval) switchTeam(player, team int) error {
	if g.phase != phaseFleet || team < 0 {
		return errNotAllowed
	}
	from, to := g.fleets[team], g.fleets[1-team]
	if len(from.captains) == 1 || len(to.captains) == largestFleet {
		return errNotAllowed
	}
	from.captains = slices.DeleteFunc(from.captains, func(captain int) bool { return captain == player })
	to.captains = append(to.captains, player)
	g.launch()
	return nil
}

// aim marks a target, or clears it on a second tap; an extra target replaces the oldest.
func (g *Naval) aim(player, team, cell int) error {
	if g.phase != phaseAim || team < 0 || cell < 0 || cell >= seaSize*seaSize {
		return errNotAllowed
	}
	aims := g.aims[player]
	if index := slices.Index(aims, cell); index >= 0 {
		g.aims[player] = slices.Delete(aims, index, index+1)
		return nil
	}
	if _, taken := g.teamAims(team)[cell]; taken || g.fleets[1-team].shots[cell] {
		return errNotAllowed
	}
	aims = append(aims, cell)
	g.aims[player] = aims[max(0, len(aims)-g.fleets[team].shipsOf(player)):]
	if warned := time.Now().Add(fireWarning); len(g.waiting()) == 0 && warned.Before(g.ends) {
		g.ends = warned
	}
	return nil
}

func (g *Naval) teamAims(team int) map[int]int {
	aims := map[int]int{}
	for _, captain := range g.fleets[team].captains {
		for _, cell := range g.aims[captain] {
			aims[cell] = captain
		}
	}
	return aims
}

// waiting lists the captains who still have a shot to aim.
func (g *Naval) waiting() []int {
	waiting := []int{}
	for _, fleet := range g.fleets {
		for _, captain := range fleet.captains {
			if len(g.aims[captain]) < fleet.shipsOf(captain) {
				waiting = append(waiting, captain)
			}
		}
	}
	return waiting
}

func (g *Naval) deadline() time.Time {
	if g.phase != phaseAim {
		return time.Time{}
	}
	return g.ends
}

// timeUp fires every ship at once, at random if its captain did not aim.
func (g *Naval) timeUp() (over bool) {
	for team, fleet := range g.fleets {
		g.fire(fleet, g.fleets[1-team], g.teamAims(team))
	}
	g.aims = map[int][]int{}
	g.salvo++
	g.ends = time.Now().Add(aimLength)
	return g.fleets[0].lost() || g.fleets[1].lost()
}

func (g *Naval) fire(from, to *Fleet, aimed map[int]int) {
	var free []int
	for _, cell := range rand.Perm(seaSize * seaSize) {
		if _, taken := aimed[cell]; !taken && !to.shots[cell] {
			free = append(free, cell)
		}
	}
	to.fresh = nil
	for _, captain := range from.captains {
		missing := min(len(free), from.shipsOf(captain)-len(g.aims[captain]))
		for _, cell := range slices.Concat(g.aims[captain], free[:missing]) {
			to.shots[cell] = true
			to.fresh = append(to.fresh, cell)
			if to.hasShip(cell) {
				g.hits[captain]++
			}
		}
		free = free[missing:]
	}
}

func (g *Naval) winners() []int {
	first, second := g.fleets[0], g.fleets[1]
	switch {
	case first.lost() == second.lost():
		return []int{}
	case first.lost():
		return second.captains
	default:
		return first.captains
	}
}

func (g *Naval) finish(room *Room) {
	winners := g.winners()
	for _, player := range room.players {
		if slices.Contains(winners, player.id) {
			player.score += pointsForSea
		}
	}
}

func (g *Naval) detail(player *Player) any {
	detail := NavalDetail{Aims: map[int]int{}, Waiting: []int{}, Salvo: g.salvo}
	over := g.phase == phaseResult
	if team := g.teamOf(player.id); team >= 0 {
		detail.Own = g.fleets[team].view(true)
		detail.Enemy = g.fleets[1-team].view(over)
		detail.Aims = g.teamAims(team)
		detail.Shots = g.fleets[team].shipsOf(player.id)
	}
	if g.phase == phaseAim {
		detail.Waiting = g.waiting()
		detail.MillisLeft = max(0, time.Until(g.ends).Milliseconds())
	}
	if over {
		detail.Result = &NavalResult{Winners: g.winners(), Hits: g.hits}
	}
	return detail
}
