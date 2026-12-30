package owe_drahn

import (
	"context"
	"errors"
	"reflect"
	"testing"

	googlefirestore "cloud.google.com/go/firestore"

	"gameserver/games/owe_drahn/database"
	"gameserver/games/owe_drahn/models"
	"gameserver/internal/database/firestore"
	"gameserver/internal/interfaces"
)

func TestStatsOfSignedInPlayers(t *testing.T) {
	tb := sit(t, 2)
	for i, uid := range []string{"anna", "bob"} {
		tb.must(i, "handshake", interfaces.M{"uid": uid})
	}
	// anna 4, bob 5 (9), anna 6 (15), bob 3 (15), anna 6 (21)
	tb.start("4,5,6,3,6")
	for i := range 5 {
		tb.must(i%2, "roll", nil)
	}
	tb.room.scheduled[0]()
	tb.start("5,5,6") // anna dies with 16
	for i := range 3 {
		tb.must(i%2, "roll", nil)
	}
	want := map[string]models.PlayerStats{
		"anna": {RolledDice: []int{0, 0, 0, 1, 1, 3}, TotalGames: 2, PerfectRoll: 1, WorstRoll: 1, Rolled21: 1, MaxLifeLoss: 2},
		"bob":  {RolledDice: []int{0, 0, 1, 0, 2, 0}, Wins: 2, TotalGames: 2, LuckiestRoll: 1},
	}
	for uid, w := range want {
		got, err := tb.db.GetUserStats(t.Context(), uid)
		if err != nil {
			t.Fatal(err)
		}
		if !reflect.DeepEqual(*got, w) {
			t.Errorf("%s: got %+v, want %+v", uid, *got, w)
		}
	}
}

func TestRankIsShownAfterSignIn(t *testing.T) {
	tb := sit(t, 2)
	tb.game.dbService = database.NewDatabaseService(&fakeFirestore{users: map[string]models.DBUser{
		"anna": {UID: "anna", Stats: models.PlayerStats{TotalGames: 20}},
	}})
	tb.must(0, "handshake", interfaces.M{"uid": "anna"})
	tb.must(1, "handshake", interfaces.M{"uid": ""})

	var state struct{ Players []struct{ Rank int } }
	tb.last(1, "game_state", &state)
	if state.Players[0].Rank != 22 || state.Players[1].Rank != 0 {
		t.Errorf("expected rank 22 and no rank for the guest, got %+v", state.Players)
	}
}

type fakeFirestore struct {
	firestore.Database
	games int
	users map[string]models.DBUser
}

func (f *fakeFirestore) Create(context.Context, string, any) error { f.games++; return nil }
func (f *fakeFirestore) Get(_ context.Context, _, id string, dest any) error {
	user, ok := f.users[id]
	if !ok {
		return errors.New("not found")
	}
	*dest.(*models.DBUser) = user
	return nil
}
func (f *fakeFirestore) Update(_ context.Context, _, id string, updates []googlefirestore.Update) error {
	user := f.users[id]
	user.Stats = updates[0].Value.(models.PlayerStats)
	f.users[id] = user
	return nil
}

func TestFirestoreKeepsStats(t *testing.T) {
	tb := sit(t, 2)
	db := &fakeFirestore{users: map[string]models.DBUser{"anna": {UID: "anna", Stats: models.PlayerStats{Wins: 3, TotalGames: 9}}}}
	tb.game.dbService = database.NewDatabaseService(db)
	tb.must(1, "handshake", interfaces.M{"uid": "anna"})
	tb.start("6,6,6")
	for i := range 3 {
		tb.must(i%2, "roll", nil)
	}
	if s := db.users["anna"].Stats; db.games != 1 || s.Wins != 4 || s.TotalGames != 10 {
		t.Errorf("games %d, stats %+v", db.games, s)
	}
}
