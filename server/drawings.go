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
	phaseWrite = "write"
	phaseDraw  = "draw"
	phaseGuess = "guess"
	phaseAlbum = "album"

	drawingsPlayers = 2
	mostPages       = 6
	ideasEach       = 3
	maxStrokes      = 300
	maxCoordinates  = 6000
	paperSize       = 1000
	penColors       = 7

	writeLength    = 40 * time.Second
	drawLength     = 60 * time.Second
	guessLength    = 30 * time.Second
	deliveryLength = 3 * time.Second

	pointsForUnderstanding = 1
)

var (
	plainLetters = strings.NewReplacer("á", "a", "é", "e", "í", "i", "ó", "o", "ú", "u", "ü", "u", "ñ", "n")
	shapes       = []string{"background", "circle", "rectangle", "triangle"}
	smallWords   = []string{
		"el", "la", "los", "las", "un", "una", "unos", "unas", "de", "del", "con", "y", "en",
		"the", "a", "an", "of", "and", "with", "in", "on",
	}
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
	ideas    map[int][]string
	page     int
	sleepers map[int]bool
	album    int
	ends     time.Time
}

// DrawingsDetail is what one player may know about the game.
type DrawingsDetail struct {
	Step       int        `json:"step"`
	Steps      int        `json:"steps"`
	Ideas      []string   `json:"ideas,omitempty"`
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

// wordsOf splits a text into plain words, without accents, plurals, or small words.
func wordsOf(text string) []string {
	var words []string
	for _, word := range strings.FieldsFunc(plainLetters.Replace(strings.ToLower(text)), func(letter rune) bool {
		return !unicode.IsLetter(letter) && !unicode.IsDigit(letter)
	}) {
		if !slices.Contains(smallWords, word) {
			words = append(words, strings.TrimSuffix(word, "s"))
		}
	}
	return words
}

// understands reports whether a guess has at least two thirds of the words the artist had to draw.
func understands(word, guess string) bool {
	asked, guessed := wordsOf(word), wordsOf(guess)
	shared := 0
	for _, word := range asked {
		if slices.Contains(guessed, word) {
			shared++
		}
	}
	return shared > 0 && shared*3 >= len(asked)*2
}

func dealDrawings(playing []int, action Action) (Game, error) {
	count := len(playing)
	if count < drawingsPlayers {
		return nil, errTooFewPlayers
	}
	if !validWords(action.Words) || len(action.Words) < count*ideasEach {
		return nil, errBadRequest
	}
	rand.Shuffle(count, func(a, b int) { playing[a], playing[b] = playing[b], playing[a] })
	game := &Drawings{
		Table:    newTable("", playing),
		chains:   make([][]Page, count),
		sleepers: map[int]bool{},
	}
	if count == drawingsPlayers {
		for index, word := range action.Words[:count] {
			game.chains[index] = []Page{{Text: word}}
		}
		game.spare = slices.Clone(action.Words[count:])
		game.open(1)
		return game, nil
	}
	game.ideas = map[int][]string{}
	for index, player := range playing {
		game.ideas[player] = action.Words[index*ideasEach : (index+1)*ideasEach]
	}
	game.open(0)
	return game, nil
}

func (g *Drawings) name() string { return "drawings" }

func (g *Drawings) talkPhase() string { return "" }

// firstPage is 1 with two people, who draw words from the game because nobody else could guess theirs.
func (g *Drawings) firstPage() int {
	if len(g.playing) == drawingsPlayers {
		return 1
	}
	return 0
}

// lastPage lets everyone work once on each chain, up to a limit.
func (g *Drawings) lastPage() int { return min(mostPages, len(g.playing)+g.firstPage()) - 1 }

// open starts a page: people write the first one, draw the odd ones, and guess the others.
func (g *Drawings) open(page int) {
	g.page = page
	length := guessLength
	switch {
	case page == 0:
		g.phase, length = phaseWrite, writeLength
	case page%2 == 1:
		g.phase, length = phaseDraw, drawLength
	default:
		g.phase = phaseGuess
	}
	g.ends = time.Now().Add(length + deliveryLength)
}

func (g *Drawings) isOpen() bool {
	return slices.Contains([]string{phaseWrite, phaseDraw, phaseGuess}, g.phase)
}

// chainOf is where a player works now, or nil if they don't play.
func (g *Drawings) chainOf(player int) *[]Page {
	seat := slices.Index(g.playing, player)
	if seat < 0 || !g.isOpen() {
		return nil
	}
	return &g.chains[(seat+g.page)%len(g.chains)]
}

func (g *Drawings) isDone(player int) bool { return len(*g.chainOf(player)) > g.page }

func (g *Drawings) act(player *Player, action Action, isHost bool) error {
	page := Page{Player: player.id, Text: strings.TrimSpace(action.Text)}
	switch action.Type {
	case phaseWrite, phaseGuess:
		if utf8.RuneCountInString(page.Text) > maxWordLength {
			return errBadRequest
		}
	case phaseDraw:
		if !validDrawing(action.Drawing) {
			return errBadRequest
		}
		page.Text, page.Drawing = "", append([]Stroke{}, action.Drawing...)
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
	if chain == nil || g.phase != action.Type || g.isDone(player.id) {
		return errNotAllowed
	}
	g.add(chain, page)
	g.sleepers[player.id] = false
	if len(g.waiting()) == 0 {
		g.pass()
	}
	return nil
}

// add puts a page in a chain, whose first word is an idea from the game if nobody wrote one.
func (g *Drawings) add(chain *[]Page, page Page) {
	if g.page == 0 && page.Text == "" {
		page.Text = g.ideas[page.Player][0]
	}
	*chain = append(*chain, page)
}

func (g *Drawings) maySwap(player int) bool {
	return g.page == 1 && len(g.spare) > 0 && g.chainOf(player) != nil && !g.isDone(player)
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
			g.add(chain, Page{Player: player, Drawing: []Stroke{}})
		}
	}
	if g.page == g.lastPage() {
		g.finishAlbum()
		return
	}
	g.open(g.page + 1)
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
	if !g.isOpen() {
		return time.Time{}
	}
	return g.ends
}

func (g *Drawings) timeUp() (over bool) {
	g.pass()
	return false
}

// understood counts the points of each player, the drawings that were understood, and the ones someone guessed.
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
	detail := DrawingsDetail{Step: g.page - g.firstPage() + 1, Steps: g.lastPage() - g.firstPage() + 1, Waiting: g.waiting()}
	switch g.phase {
	case phaseAlbum:
		detail.Album = &AlbumView{Number: g.album + 1, Total: len(g.chains), Pages: g.chains[g.album]}
		return detail
	case phaseResult:
		_, detail.Understood, detail.Drawn = g.understood()
		return detail
	}
	detail.MillisLeft = max(0, time.Until(g.ends.Add(-deliveryLength)).Milliseconds())
	chain := g.chainOf(player.id)
	if chain == nil {
		return detail
	}
	pages := *chain
	detail.Done, detail.MaySwap = g.isDone(player.id), g.maySwap(player.id)
	if g.phase == phaseGuess {
		detail.Drawing = pages[g.page-1].Drawing
		return detail
	}
	detail.Word = lastText(pages)
	if detail.Done {
		detail.Drawing = pages[g.page].Drawing
	} else if g.phase == phaseWrite {
		detail.Ideas = g.ideas[player.id]
	}
	return detail
}
