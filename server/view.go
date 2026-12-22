package main

import "slices"

// View is everything one player's phone may know about the room.
type View struct {
	Code     string       `json:"code"`
	Phase    string       `json:"phase"`
	Round    int          `json:"round"`
	You      int          `json:"you"`
	Host     int          `json:"host"`
	Players  []PlayerView `json:"players"`
	Playing  bool         `json:"playing"`
	Deck     string       `json:"deck,omitempty"`
	Word     string       `json:"word,omitempty"`
	Impostor bool         `json:"impostor"`
	Starter  int          `json:"starter,omitempty"`
	Voted    int          `json:"voted"`
	Voters   int          `json:"voters"`
	YourVote int          `json:"yourVote,omitempty"`
	Result   *ResultView  `json:"result,omitempty"`
}

// PlayerView is what everyone may know about a player.
type PlayerView struct {
	ID        int    `json:"id"`
	Name      string `json:"name"`
	Score     int    `json:"score"`
	Connected bool   `json:"connected"`
	Playing   bool   `json:"playing"`
}

// ResultView reveals the round once the vote is over.
type ResultView struct {
	Impostor int         `json:"impostor"`
	Word     string      `json:"word"`
	Caught   bool        `json:"caught"`
	Votes    map[int]int `json:"votes"`
}

func (r *Room) view(player *Player) View {
	view := View{Code: r.code, Phase: r.phase(), Round: r.rounds, You: player.id}
	if host := r.host(); host != nil {
		view.Host = host.id
	}
	for _, other := range r.players {
		view.Players = append(view.Players, PlayerView{
			ID:        other.id,
			Name:      other.name,
			Score:     other.score,
			Connected: other.connected(),
			Playing:   r.round != nil && slices.Contains(r.round.playing, other.id),
		})
	}
	if r.round == nil {
		return view
	}
	view.Playing = slices.Contains(r.round.playing, player.id)
	view.Deck = r.round.deck
	view.Starter = r.round.starter
	view.Voted = len(r.round.votes)
	view.Voters = len(r.round.playing)
	view.YourVote = r.round.votes[player.id]
	view.Impostor = player.id == r.round.impostor
	if view.Playing && !view.Impostor {
		view.Word = r.round.word
	}
	if r.round.phase == phaseResult {
		view.Result = &ResultView{
			Impostor: r.round.impostor,
			Word:     r.round.word,
			Caught:   r.round.caught(),
			Votes:    r.round.votes,
		}
	}
	return view
}
