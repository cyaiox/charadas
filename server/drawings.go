package main

import (
	"math/rand/v2"
	"slices"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"
)

const (
	phaseDraw  = "draw"
	phaseGuess = "guess"
	phaseAlbum = "album"

	drawingsPlayers = 2
	mostSteps       = 6
	maxStrokes      = 300
	maxCoordinates  = 6000
	paperSize       = 1000
	penColors       = 7
	maxGuessLength  = 40

	drawLength     = 60 * time.Second
	guessLength    = 30 * time.Second
	deliveryLength = 3 * time.Second

	pointsForUnderstanding = 1
)

var (
	plainLetters = strings.NewReplacer("á", "a", "é", "e", "í", "i", "ó", "o", "ú", "u", "ü", "u", "ñ", "n")
	shapes       = []string{"background", "circle", "rectangle", "triangle"}
	articles     = []string{"el", "la", "los", "las", "un", "una", "unos", "unas", "the", "a", "an"}
)

// Stroke is one line of a drawing, with the x and y of each point one after another,
// or a shape between two corners.
type Stroke struct {
	Shape  string `json:"shape,omitempty"`
	Color  int    `json:"color"`
	Fill   *int   `json:"fill,omitempty"`
	Wide   bool   `json:"wide"`
	Points []int  `json:"points"`
}

func validColor(color int) bool { return color >= 0 && color < penColors }

func (s Stroke) valid() bool {
	if s.Shape != "" && (!slices.Contains(shapes, s.Shape) || len(s.Points) != 4) {
		return false
	}
	return len(s.Points) > 0 && len(s.Points)%2 == 0 && validColor(s.Color) && (s.Fill == nil || validColor(*s.Fill)) &&
		slices.Min(s.Points) >= 0 && slices.Max(s.Points) <= paperSize
}

// Page is a word or a drawing that one player added to a chain.
type Page struct {
	Player     int      `json:"player"`
	Text       string   `json:"text"`
	Drawing    []Stroke `json:"drawing"`
	Understood bool     `json:"understood"`
}

// Drawings passes words around the group, drawn by one player and guessed by the next.
type Drawings struct {
	Table
	spare    []string
	chains   [][]Page
	step     int
	sleepers map[int]bool
	album    int
	ends     time.Time
}

// DrawingsDetail is what one player may know about the game.
type DrawingsDetail struct {
	Step       int        `json:"step"`
	Steps      int        `json:"steps"`
	Word       string     `json:"word"`
	Drawing    []Stroke   `json:"drawing"`
	Done       bool       `json:"done"`
	MaySwap    bool       `json:"maySwap"`
	Waiting    []int      `json:"waiting"`
	MillisLeft int64      `json:"millisLeft"`
	Album      *AlbumView `json:"album,omitempty"`
	Understood int        `json:"understood"`
	Drawn      int        `json:"drawn"`
}

// AlbumView is one finished chain, which every phone shows at the same time.
type AlbumView struct {
	Number int    `json:"number"`
	Total  int    `json:"total"`
	Pages  []Page `json:"pages"`
}

func validDrawing(drawing []Stroke) bool {
	coordinates := 0
	for _, stroke := range drawing {
		coordinates += len(stroke.Points)
		if !stroke.valid() {
			return false
		}
	}
	return len(drawing) <= maxStrokes && coordinates <= maxCoordinates
}

// wordsOf splits a text into plain words, without accents, articles, or plurals.
func wordsOf(text string) []string {
	var words []string
	for _, word := range strings.FieldsFunc(plainLetters.Replace(strings.ToLower(text)), func(letter rune) bool {
		return !unicode.IsLetter(letter) && !unicode.IsDigit(letter)
	}) {
		if !slices.Contains(articles, word) {
			words = append(words, strings.TrimSuffix(word, "s"))
		}
	}
	return words
}

// understands reports whether a guess has every word the artist had to draw.
func understands(word, guess string) bool {
	asked, guessed := wordsOf(word), wordsOf(guess)
	return len(asked) > 0 && !slices.ContainsFunc(asked, func(word string) bool { return !slices.Contains(guessed, word) })
}

func dealDrawings(playing []int, action Action) (Game, error) {
	if len(playing) < drawingsPlayers {
		return nil, errTooFewPlayers
	}
	if !validWords(action.Words) || len(action.Words) < len(playing) {
		return nil, errBadRequest
	}
	rand.Shuffle(len(playing), func(a, b int) { playing[a], playing[b] = playing[b], playing[a] })
	game := &Drawings{
		Table:    newTable(phaseDraw, playing),
		spare:    slices.Clone(action.Words[len(playing):]),
		step:     1,
		sleepers: map[int]bool{},
		ends:     time.Now().Add(drawLength + deliveryLength),
	}
	for _, word := range action.Words[:len(playing)] {
		game.chains = append(game.chains, []Page{{Text: word}})
	}
	return game, nil
}

func (g *Drawings) name() string { return "drawings" }

func (g *Drawings) talkPhase() string { return "" }

// steps is even, so every drawing is guessed, and nobody sees the same chain twice.
func (g *Drawings) steps() int { return min(mostSteps, len(g.playing)/2*2) }

// chainOf is where a player writes now, or nil if they don't play.
func (g *Drawings) chainOf(player int) *[]Page {
	seat := slices.Index(g.playing, player)
	if seat < 0 || (g.phase != phaseDraw && g.phase != phaseGuess) {
		return nil
	}
	return &g.chains[(seat+g.step-1)%len(g.chains)]
}

func (g *Drawings) isDone(player int) bool { return len(*g.chainOf(player)) > g.step }

func (g *Drawings) act(player *Player, action Action, isHost bool) error {
	page := Page{Player: player.id}
	phase := phaseDraw
	switch action.Type {
	case "draw":
		if !validDrawing(action.Drawing) {
			return errBadRequest
		}
		page.Drawing = append([]Stroke{}, action.Drawing...)
	case "guess":
		page.Text, phase = strings.TrimSpace(action.Text), phaseGuess
		if utf8.RuneCountInString(page.Text) > maxGuessLength {
			return errBadRequest
		}
	case "swap":
		return g.swap(player.id)
	case "next":
		if !isHost || g.phase != phaseAlbum {
			return errNotAllowed
		}
		g.next()
		return nil
	default:
		return errBadRequest
	}
	chain := g.chainOf(player.id)
	if chain == nil || g.phase != phase || g.isDone(player.id) {
		return errNotAllowed
	}
	*chain = append(*chain, page)
	g.sleepers[player.id] = false
	if len(g.waiting()) == 0 {
		g.pass()
	}
	return nil
}

func (g *Drawings) maySwap(player int) bool {
	return g.step == 1 && len(g.spare) > 0 && g.chainOf(player) != nil && !g.isDone(player)
}

func (g *Drawings) swap(player int) error {
	if !g.maySwap(player) {
		return errNotAllowed
	}
	word := &(*g.chainOf(player))[0]
	g.spare = append(g.spare, word.Text)
	word.Text, g.spare = g.spare[0], g.spare[1:]
	return nil
}

// waiting lists who still has to finish a page, except those who also missed the last one.
func (g *Drawings) waiting() []int {
	waiting := []int{}
	for _, player := range g.playing {
		if g.chainOf(player) != nil && !g.isDone(player) && !g.sleepers[player] {
			waiting = append(waiting, player)
		}
	}
	return waiting
}

// pass leaves an empty page for whoever did not finish, and moves every chain to the next player.
func (g *Drawings) pass() {
	for _, player := range g.playing {
		if chain := g.chainOf(player); !g.isDone(player) {
			g.sleepers[player] = true
			*chain = append(*chain, Page{Player: player, Drawing: []Stroke{}})
		}
	}
	if g.step == g.steps() {
		g.finishAlbum()
		return
	}
	g.step++
	length := guessLength
	g.phase = phaseGuess
	if g.step%2 == 1 {
		g.phase, length = phaseDraw, drawLength
	}
	g.ends = time.Now().Add(length + deliveryLength)
}

// lastText is the latest thing written in a chain, which the next artist has to draw.
func lastText(pages []Page) string {
	for _, page := range slices.Backward(pages) {
		if page.Text != "" {
			return page.Text
		}
	}
	return ""
}

func (g *Drawings) finishAlbum() {
	g.phase = phaseAlbum
	for _, chain := range g.chains {
		for index := 2; index < len(chain); index += 2 {
			chain[index].Understood = understands(lastText(chain[:index]), chain[index].Text)
		}
	}
}

func (g *Drawings) next() {
	g.album++
	if g.album == len(g.chains) {
		g.phase = phaseResult
	}
}

func (g *Drawings) deadline() time.Time {
	if g.phase != phaseDraw && g.phase != phaseGuess {
		return time.Time{}
	}
	return g.ends
}

func (g *Drawings) timeUp() (over bool) {
	g.pass()
	return false
}

// understood counts the drawings someone understood, and all of them, by artist or guesser.
func (g *Drawings) understood() (points map[int]int, understood, drawn int) {
	points = map[int]int{}
	for _, chain := range g.chains {
		for index := 2; index < len(chain); index += 2 {
			drawn++
			if chain[index].Understood {
				understood++
				points[chain[index].Player] += pointsForUnderstanding
				points[chain[index-1].Player] += pointsForUnderstanding
			}
		}
	}
	return points, understood, drawn
}

func (g *Drawings) finish(room *Room) {
	points, _, _ := g.understood()
	for _, player := range room.players {
		player.score += points[player.id]
	}
}

func (g *Drawings) detail(player *Player) any {
	detail := DrawingsDetail{Step: g.step, Steps: g.steps(), Waiting: g.waiting()}
	switch g.phase {
	case phaseAlbum:
		detail.Album = &AlbumView{Number: g.album + 1, Total: len(g.chains), Pages: g.chains[g.album]}
		return detail
	case phaseResult:
		_, detail.Understood, detail.Drawn = g.understood()
		return detail
	}
	detail.MillisLeft = max(0, time.Until(g.ends.Add(-deliveryLength)).Milliseconds())
	if chain := g.chainOf(player.id); chain != nil {
		pages := *chain
		detail.Done, detail.MaySwap = g.isDone(player.id), g.maySwap(player.id)
		detail.Drawing = pages[len(pages)-1].Drawing
		if g.phase == phaseDraw {
			detail.Word = lastText(pages)
		} else {
			detail.Drawing = pages[g.step-1].Drawing
		}
	}
	return detail
}
