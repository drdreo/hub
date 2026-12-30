package database

import (
	"testing"

	"gameserver/games/owe_drahn/models"
)

func TestMemoryKeepsStats(t *testing.T) {
	db := NewMemory()
	winner := &models.FormattedPlayer{UID: "anna", Username: "Anna", Life: 3}
	loser := &models.FormattedPlayer{Username: "guest"}
	game := models.DBGame{
		Players: []*models.FormattedPlayer{winner, loser},
		Rolls:   []models.Roll{{Player: winner, Dice: 6, Total: 6}},
	}
	before, err := db.GetUserStats(t.Context(), "anna")
	if err != nil {
		t.Fatal(err)
	}
	for range 2 {
		if err := db.StoreGame(t.Context(), game); err != nil {
			t.Fatal(err)
		}
	}
	stats, err := db.GetUserStats(t.Context(), "anna")
	if err != nil {
		t.Fatal(err)
	}
	if stats.TotalGames != 2 || stats.Wins != 2 || stats.RolledDice[5] != 2 {
		t.Errorf("expected 2 games, 2 wins and 2 sixes, got %+v", stats)
	}
	if before.RolledDice[5] != 0 {
		t.Errorf("stats from before the games changed to %+v", before)
	}
	if games, _ := db.GetAllGames(t.Context()); len(games) != 2 {
		t.Errorf("expected 2 stored games, got %d", len(games))
	}
}
