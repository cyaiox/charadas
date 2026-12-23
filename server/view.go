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
	Game     string       `json:"game,omitempty"`
	Voted    int          `json:"voted"`
	Voters   int          `json:"voters"`
	YourVote int          `json:"yourVote,omitempty"`
	Votes    Choices      `json:"votes,omitempty"`
	Detail   any          `json:"detail,omitempty"`
}

// PlayerView is what everyone may know about a player.
type PlayerView struct {
	ID        int    `json:"id"`
	Name      string `json:"name"`
	Score     int    `json:"score"`
	Connected bool   `json:"connected"`
	Playing   bool   `json:"playing"`
}

func (r *Room) view(player *Player) View {
	view := View{Code: r.code, Phase: r.phase(), Round: r.rounds, You: player.id}
	if host := r.host(); host != nil {
		view.Host = host.id
	}
	table := &Table{}
	if r.game != nil {
		table = r.game.table()
		view.Game = r.game.name()
		view.Detail = r.game.detail(player)
	}
	for _, other := range r.players {
		view.Players = append(view.Players, PlayerView{
			ID:        other.id,
			Name:      other.name,
			Score:     other.score,
			Connected: other.connected(),
			Playing:   slices.Contains(table.playing, other.id),
		})
	}
	view.Playing = slices.Contains(table.playing, player.id)
	view.Voted = len(table.votes)
	view.Voters = len(table.playing)
	view.YourVote = table.votes[player.id]
	if table.phase == phaseResult {
		view.Votes = table.votes
	}
	return view
}
