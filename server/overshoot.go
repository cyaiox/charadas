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
	secretsPerGame    = 4
	maxQuestions      = 50
	maxQuestionLength = 200
	maxNumber         = 999_999_999

	secretsLength  = 45 * time.Second
	firstBidLength = 20 * time.Second
	longestBid     = 10 * time.Second
	shortestBid    = 4 * time.Second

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

// Overshoot is a game of eight numbers to approach without going over.
type Overshoot struct {
	Table
	trivia  []Question
	spare   []string
	secrets map[int]*Secret
	rounds  []Round
	current int
	bid     int
	bids    int
	captain int
	off     []int
	changes map[int]int
	coins   map[int]int
	ends    time.Time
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
		Table:   newTable(phaseSecrets, playing),
		trivia:  action.Trivia,
		secrets: map[int]*Secret{},
		coins:   map[int]int{},
		ends:    time.Now().Add(secretsLength),
	}
	count := min(secretsPerGame, len(playing))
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
	for _, question := range g.trivia[:questionsPerGame-len(g.rounds)] {
		g.rounds = append(g.rounds, Round{Question: question})
	}
	rand.Shuffle(len(g.rounds), func(a, b int) { g.rounds[a], g.rounds[b] = g.rounds[b], g.rounds[a] })
	g.ask()
}

func (g *Overshoot) ask() {
	g.phase = phaseBid
	g.bid, g.bids, g.captain, g.off = -1, 0, 0, nil
	g.ends = time.Now().Add(firstBidLength)
}

func (g *Overshoot) round() Round { return g.rounds[g.current] }

// aboard reports whether a player may still raise the number or get off.
func (g *Overshoot) aboard(player int) bool {
	return g.phase == phaseBid && slices.Contains(g.playing, player) &&
		player != g.captain && player != g.round().about && !slices.Contains(g.off, player)
}

func (g *Overshoot) raise(player, number int) error {
	switch {
	case !g.aboard(player):
		return errNotAllowed
	case number <= g.bid:
		return errTooLow
	case !validNumber(number):
		return errBadRequest
	}
	g.bid, g.captain = number, player
	g.ends = time.Now().Add(max(shortestBid, longestBid-time.Duration(g.bids)*time.Second))
	g.bids++
	return nil
}

func (g *Overshoot) getOff(player int) error {
	if g.captain == 0 || !g.aboard(player) {
		return errNotAllowed
	}
	g.off = append(g.off, player)
	if !slices.ContainsFunc(g.playing, g.aboard) {
		g.reveal()
	}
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
		g.reveal()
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
	detail := OvershootDetail{Writing: g.writing(), Off: append([]int{}, g.off...), Coins: g.coins, Total: questionsPerGame}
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
	if g.phase == phaseReveal {
		detail.Reveal = &OvershootReveal{Answer: g.round().Answer, Over: g.isOver(), Changes: g.changes}
	}
	if g.phase == phaseResult {
		detail.Winners = g.winners()
	}
	return detail
}
