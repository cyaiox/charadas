package main

import (
	"math/rand/v2"
	"slices"
	"time"
	"unicode/utf8"
)

const (
	phaseSecrets = "secrets"
	phaseBid     = "bid"
	phaseReveal  = "reveal"

	overshootPlayers  = 3
	questionsPerGame  = 8
	secretsPerGame    = questionsPerGame / 2
	smallGroup        = 6
	fewerQuestions    = 6
	maxQuestions      = 50
	maxQuestionLength = 200
	maxNumber         = 999_999_999

	fewSpeakers = 4
	lapsForFew  = 3
	lapsForMany = 2

	secretsLength  = 45 * time.Second
	firstBidLength = 20 * time.Second
	bidLength      = 15 * time.Second
	sleeperLength  = 5 * time.Second

	moveRaised = "raised"
	moveGotOff = "gotOff"
	moveRanOut = "ranOut"

	coinsForCaptain = 4
	coinsForCrew    = 2
	coinsForLeaving = 2
	coinsLost       = 2
	pointsForCoins  = 2
)

// Question has a whole number for an answer.
type Question struct {
	Text   string
	Answer int
}

// Round is a question, and the player it is about if there is one.
type Round struct {
	Question
	about int
}

// Secret is a question that only one player can answer.
type Secret struct {
	Question
	answered bool
}

// Move is what a player did in their turn.
type Move struct {
	Player int    `json:"player"`
	Kind   string `json:"kind"`
}

// Overshoot is a game of numbers to approach without going over, one person at a time.
type Overshoot struct {
	Table
	trivia   []Question
	spare    []string
	secrets  map[int]*Secret
	total    int
	rounds   []Round
	current  int
	order    []int
	turn     int
	last     *Move
	bid      int
	bids     int
	captain  int
	off      []int
	sleepers map[int]bool
	changes  map[int]int
	coins    map[int]int
	ends     time.Time
}

// OvershootDetail is what one player may know about the game.
type OvershootDetail struct {
	Writing    []int            `json:"writing"`
	Secret     *SecretView      `json:"secret,omitempty"`
	Question   string           `json:"question"`
	About      int              `json:"about"`
	Number     int              `json:"number"`
	Total      int              `json:"total"`
	Captain    int              `json:"captain"`
	Bid        int              `json:"bid"`
	Bids       int              `json:"bids"`
	Order      []int            `json:"order"`
	Turn       int              `json:"turn"`
	LastLap    bool             `json:"lastLap"`
	Last       *Move            `json:"last,omitempty"`
	Off        []int            `json:"off"`
	Coins      map[int]int      `json:"coins"`
	MillisLeft int64            `json:"millisLeft"`
	Reveal     *OvershootReveal `json:"reveal,omitempty"`
	Winners    []int            `json:"winners,omitempty"`
}

// SecretView is the question a player answers about themselves.
type SecretView struct {
	Question string `json:"question"`
	Answered bool   `json:"answered"`
}

// OvershootReveal is the answer, and the coins each player won or lost.
type OvershootReveal struct {
	Answer  int         `json:"answer"`
	Over    bool        `json:"over"`
	Changes map[int]int `json:"changes"`
}

func validNumber(number int) bool { return number >= 0 && number <= maxNumber }

func validQuestion(text string) bool {
	return text != "" && utf8.RuneCountInString(text) <= maxQuestionLength
}

func validQuestions(trivia []Question, personal []string) bool {
	return len(trivia) >= questionsPerGame && len(trivia) <= maxQuestions &&
		len(personal) >= secretsPerGame && len(personal) <= maxQuestions &&
		!slices.ContainsFunc(trivia, func(question Question) bool {
			return !validQuestion(question.Text) || !validNumber(question.Answer)
		}) &&
		!slices.ContainsFunc(personal, func(text string) bool { return !validQuestion(text) })
}

func dealOvershoot(playing []int, action Action) (Game, error) {
	if !validQuestions(action.Trivia, action.Personal) {
		return nil, errBadRequest
	}
	if len(playing) < overshootPlayers {
		return nil, errTooFewPlayers
	}
	game := &Overshoot{
		Table:    newTable(phaseSecrets, playing),
		trivia:   action.Trivia,
		secrets:  map[int]*Secret{},
		total:    questionsPerGame,
		sleepers: map[int]bool{},
		coins:    map[int]int{},
		ends:     time.Now().Add(secretsLength),
	}
	if len(playing) > smallGroup {
		game.total = fewerQuestions
	}
	count := min(game.total/2, len(playing))
	for position, index := range rand.Perm(len(playing))[:count] {
		game.secrets[playing[index]] = &Secret{Question: Question{Text: action.Personal[position]}}
	}
	game.spare = slices.Clone(action.Personal[count:])
	return game, nil
}

func (g *Overshoot) name() string { return "overshoot" }

func (g *Overshoot) talkPhase() string { return "" }

func (g *Overshoot) act(player *Player, action Action, isHost bool) error {
	switch action.Type {
	case "secret":
		return g.keep(player.id, action.Number)
	case "swap":
		return g.swap(player.id)
	case "bid":
		return g.raise(player.id, action.Number)
	case "getOff":
		return g.getOff(player.id)
	case "next":
		if !isHost || g.phase != phaseReveal {
			return errNotAllowed
		}
		g.next()
		return nil
	}
	return errBadRequest
}

// unanswered is the secret a player still has to write, or nil.
func (g *Overshoot) unanswered(player int) *Secret {
	if secret := g.secrets[player]; g.phase == phaseSecrets && secret != nil && !secret.answered {
		return secret
	}
	return nil
}

func (g *Overshoot) keep(player, answer int) error {
	secret := g.unanswered(player)
	if secret == nil {
		return errNotAllowed
	}
	if !validNumber(answer) {
		return errBadRequest
	}
	secret.Answer, secret.answered = answer, true
	if len(g.writing()) == 0 {
		g.begin()
	}
	return nil
}

func (g *Overshoot) swap(player int) error {
	secret := g.unanswered(player)
	if secret == nil || len(g.spare) == 0 {
		return errNotAllowed
	}
	g.spare = append(g.spare, secret.Text)
	secret.Text, g.spare = g.spare[0], g.spare[1:]
	return nil
}

// writing lists the players who still have a secret to write.
func (g *Overshoot) writing() []int {
	writing := []int{}
	for _, player := range g.playing {
		if g.unanswered(player) != nil {
			writing = append(writing, player)
		}
	}
	return writing
}

// begin mixes the secrets with enough trivia to fill the game.
func (g *Overshoot) begin() {
	for player, secret := range g.secrets {
		if secret.answered {
			g.rounds = append(g.rounds, Round{secret.Question, player})
		}
	}
	for _, question := range g.trivia[:g.total-len(g.rounds)] {
		g.rounds = append(g.rounds, Round{Question: question})
	}
	rand.Shuffle(len(g.rounds), func(a, b int) { g.rounds[a], g.rounds[b] = g.rounds[b], g.rounds[a] })
	g.ask()
}

func (g *Overshoot) round() Round { return g.rounds[g.current] }

// ask starts a question, each time with a different person.
func (g *Overshoot) ask() {
	g.phase = phaseBid
	first := g.current % len(g.playing)
	g.order = slices.DeleteFunc(slices.Concat(g.playing[first:], g.playing[:first]), func(player int) bool {
		return player == g.round().about
	})
	g.turn, g.last = 0, nil
	g.bid, g.bids, g.captain, g.off = -1, 0, 0, nil
	g.startClock()
}

func (g *Overshoot) laps() int {
	if len(g.order) <= fewSpeakers {
		return lapsForFew
	}
	return lapsForMany
}

// speaker is the only player who may raise the number or get off.
func (g *Overshoot) speaker() int { return g.order[g.turn%len(g.order)] }

func (g *Overshoot) startClock() {
	length := bidLength
	switch {
	case g.sleepers[g.speaker()]:
		length = sleeperLength
	case g.captain == 0:
		length = firstBidLength
	}
	g.ends = time.Now().Add(length)
}

// endTurn gives the turn to the next person aboard, or reveals the answer after the last one.
func (g *Overshoot) endTurn(kind string) {
	g.last = &Move{Player: g.speaker(), Kind: kind}
	g.sleepers[g.speaker()] = kind == moveRanOut
	if kind != moveRaised {
		g.off = append(g.off, g.speaker())
	}
	for g.turn++; g.turn < g.laps()*len(g.order) && g.speaker() != g.captain; g.turn++ {
		if !slices.Contains(g.off, g.speaker()) {
			g.startClock()
			return
		}
	}
	g.reveal()
}

func (g *Overshoot) maySpeak(player int) bool { return g.phase == phaseBid && player == g.speaker() }

func (g *Overshoot) raise(player, number int) error {
	switch {
	case !g.maySpeak(player):
		return errNotAllowed
	case number <= g.bid:
		return errTooLow
	case !validNumber(number):
		return errBadRequest
	}
	g.bid, g.captain = number, player
	g.bids++
	g.endTurn(moveRaised)
	return nil
}

func (g *Overshoot) getOff(player int) error {
	if g.captain == 0 || !g.maySpeak(player) {
		return errNotAllowed
	}
	g.endTurn(moveGotOff)
	return nil
}

func (g *Overshoot) isOver() bool { return g.bid > g.round().Answer }

func (g *Overshoot) earned(player int) int {
	isOff := slices.Contains(g.off, player)
	switch {
	case g.captain == 0 || player == g.round().about || isOff && !g.isOver():
		return 0
	case isOff:
		return coinsForLeaving
	case g.isOver():
		return -coinsLost
	case player == g.captain:
		return coinsForCaptain
	default:
		return coinsForCrew
	}
}

func (g *Overshoot) reveal() {
	g.phase = phaseReveal
	g.changes = map[int]int{}
	for _, player := range g.playing {
		g.changes[player] = g.earned(player)
		g.coins[player] += g.changes[player]
	}
}

func (g *Overshoot) next() {
	if g.current == len(g.rounds)-1 {
		g.phase = phaseResult
		return
	}
	g.current++
	g.ask()
}

func (g *Overshoot) deadline() time.Time {
	if g.phase != phaseSecrets && g.phase != phaseBid {
		return time.Time{}
	}
	return g.ends
}

func (g *Overshoot) timeUp() (over bool) {
	if g.phase == phaseSecrets {
		g.begin()
	} else {
		g.endTurn(moveRanOut)
	}
	return false
}

// winners lists the players with the most coins.
func (g *Overshoot) winners() []int {
	var winners []int
	for _, player := range g.playing {
		switch {
		case len(winners) == 0 || g.coins[player] > g.coins[winners[0]]:
			winners = []int{player}
		case g.coins[player] == g.coins[winners[0]]:
			winners = append(winners, player)
		}
	}
	return winners
}

func (g *Overshoot) finish(room *Room) {
	winners := g.winners()
	for _, player := range room.players {
		if slices.Contains(winners, player.id) {
			player.score += pointsForCoins
		}
	}
}

func (g *Overshoot) detail(player *Player) any {
	detail := OvershootDetail{Writing: g.writing(), Order: append([]int{}, g.order...), Off: append([]int{}, g.off...), Coins: g.coins, Total: g.total}
	if deadline := g.deadline(); !deadline.IsZero() {
		detail.MillisLeft = max(0, time.Until(deadline).Milliseconds())
	}
	if g.phase == phaseSecrets {
		if secret := g.secrets[player.id]; secret != nil {
			detail.Secret = &SecretView{Question: secret.Text, Answered: secret.answered}
		}
		return detail
	}
	detail.Question, detail.About, detail.Number = g.round().Text, g.round().about, g.current+1
	detail.Captain, detail.Bid, detail.Bids = g.captain, g.bid, g.bids
	if g.phase == phaseBid {
		detail.Turn, detail.LastLap, detail.Last = g.speaker(), g.turn/len(g.order) == g.laps()-1, g.last
	}
	if g.phase == phaseReveal {
		detail.Reveal = &OvershootReveal{Answer: g.round().Answer, Over: g.isOver(), Changes: g.changes}
	}
	if g.phase == phaseResult {
		detail.Winners = g.winners()
	}
	return detail
}
