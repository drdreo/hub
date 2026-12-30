package owe_drahn

import (
	"encoding/json"
	"testing"
	"time"

	"gameserver/games/owe_drahn/database"
	"gameserver/games/owe_drahn/models"
	"gameserver/internal/dice"
	"gameserver/internal/interfaces"
	"gameserver/internal/testicles"
)

// delayedRoom collects what the game schedules, so that tests decide when it runs
type delayedRoom struct {
	interfaces.Room
	scheduled []func()
}

func (r *delayedRoom) After(_ time.Duration, fn func()) {
	r.scheduled = append(r.scheduled, fn)
}

// table plays games by sending the same messages as the client
type table struct {
	t     *testing.T
	game  *Game
	room  *delayedRoom
	state *GameState
	db    *database.Memory
	th    *testicles.TestHelper
	ids   []string
}

func sit(t *testing.T, players int) *table {
	t.Helper()
	g, th, ids, state, room := setup(t, players)
	tb := &table{t: t, game: g, room: &delayedRoom{Room: room}, state: state, db: database.NewMemory(), th: th, ids: ids}
	g.dbService = tb.db
	for _, id := range ids {
		th.Clients[id].SetRoom(tb.room)
	}
	return tb
}

func (tb *table) send(player int, msgType string, data any) error {
	tb.t.Helper()
	payload, err := json.Marshal(data)
	if err != nil {
		tb.t.Fatal(err)
	}
	return tb.game.HandleMessage(tb.th.Clients[tb.ids[player]], tb.room, msgType, payload)
}

func (tb *table) must(player int, msgType string, data any) {
	tb.t.Helper()
	if err := tb.send(player, msgType, data); err != nil {
		tb.t.Fatalf("player %d can not send %s: %v", player, msgType, err)
	}
}

func (tb *table) refused(player int, msgType string, data any) {
	tb.t.Helper()
	if err := tb.send(player, msgType, data); err == nil {
		tb.t.Errorf("player %d should not be able to send %s", player, msgType)
	}
}

// start begins the next game with the first player and decides all of its rolls
func (tb *table) start(rolls string) {
	tb.t.Helper()
	for i := range tb.ids {
		tb.must(i, "ready", true)
	}
	if !tb.state.Started {
		tb.t.Fatal("game did not start")
	}
	tb.state.CurrentTurn = tb.ids[0]
	tb.t.Cleanup(func() { dice.Script("") })
	if err := dice.Script(rolls); err != nil {
		tb.t.Fatal(err)
	}
}

func (tb *table) bet(challenger, opponent int, amount float64) string {
	tb.t.Helper()
	tb.must(challenger, "sidebet_propose", interfaces.M{"opponentId": tb.ids[opponent], "amount": amount})
	return tb.state.SideBets[len(tb.state.SideBets)-1].ID
}

func (tb *table) assertBalances(want ...float64) {
	tb.t.Helper()
	for i, id := range tb.ids {
		testicles.AssertFloatEquals(tb.t, tb.state.Players[id].Balance, want[i], "balance of player %d", i)
	}
	// Until the game is over, the main bets of the dead players are still in the pot
	if tb.state.Over && !tb.game.ValidateZeroSum(tb.state) {
		tb.t.Error("balances do not add up to zero")
	}
}

func (tb *table) assertFinished(games int) {
	tb.t.Helper()
	stored, _ := tb.db.GetAllGames(tb.state.Ctx)
	if len(stored) != games {
		tb.t.Errorf("expected %d stored games, got %d", games, len(stored))
	}
	if len(tb.room.scheduled) != games {
		tb.t.Errorf("expected %d scheduled resets, got %d", games, len(tb.room.scheduled))
	}
}

func TestBustPaysMainAndSideBets(t *testing.T) {
	tb := sit(t, 3)
	tb.must(0, "set_main_bet", interfaces.M{"amount": 5})
	tb.must(1, "sidebet_accept", interfaces.M{"betId": tb.bet(0, 1, 3)})
	tb.must(2, "sidebet_accept", interfaces.M{"betId": tb.bet(1, 2, 2.5)})
	tb.must(2, "sidebet_decline", interfaces.M{"betId": tb.bet(0, 2, 40)})
	tb.bet(2, 0, 70) // stays unanswered

	tb.start("5,5,6,6,6,6")
	tb.must(0, "roll", nil)
	tb.must(1, "roll", nil)
	tb.assertBalances(0, 0, 0)
	tb.must(2, "roll", nil) // 16
	tb.assertBalances(0, 2.5, -7.5)
	if tb.state.Over {
		t.Fatal("two players are still alive")
	}

	tb.must(0, "roll", nil)
	tb.must(1, "roll", nil)
	tb.must(0, "roll", nil) // 18
	tb.assertBalances(-8, 15.5, -7.5)
	if !tb.state.Over {
		t.Fatal("one player is left, the game should be over")
	}
	tb.assertFinished(1)
}

func TestGameIsFinishedOnce(t *testing.T) {
	tb := sit(t, 2)
	tb.must(1, "sidebet_accept", interfaces.M{"betId": tb.bet(0, 1, 3)})
	tb.start("6,4,6,6,6")
	tb.must(0, "roll", nil)
	tb.must(1, "roll", nil)
	tb.must(0, "roll", nil) // 16
	tb.assertBalances(-4, 4)

	for i := range tb.ids {
		tb.refused(i, "roll", nil)
		tb.refused(i, "loseLife", nil)
		tb.refused(i, "chooseNextPlayer", interfaces.M{"nextPlayerId": tb.ids[1]})
		tb.refused(i, "ready", true)
	}
	tb.assertBalances(-4, 4)
	tb.assertFinished(1)

	tb.room.scheduled[0]()
	tb.refused(0, "roll", nil)
	tb.start("6,6,6")
	tb.must(0, "roll", nil)
	if tb.state.CurrentValue != 6 || tb.state.Players[tb.ids[0]].Life != 6 {
		t.Error("the next game should start fresh")
	}
	tb.must(1, "roll", nil)
	tb.must(0, "roll", nil) // 18
	tb.assertBalances(-5, 5)
	tb.assertFinished(2)
}

func TestReadyDoesNotRestartRunningGame(t *testing.T) {
	tb := sit(t, 2)
	tb.start("6")
	tb.must(0, "roll", nil)
	started := tb.state.StartedAt
	tb.refused(0, "ready", true)
	tb.refused(1, "ready", true)
	if tb.state.StartedAt != started || tb.state.CurrentTurn != tb.ids[1] {
		t.Error("the running game should go on")
	}
}

func TestLastLifeCanNotBeGivenAway(t *testing.T) {
	tb := sit(t, 3)
	tb.start("6,6,6,6")
	tb.state.Players[tb.ids[0]].Life = 2
	rollTo12 := func() {
		tb.must(0, "roll", nil)
		tb.must(1, "roll", nil)
		tb.state.CurrentTurn = tb.ids[0]
	}
	rollTo12()
	tb.must(0, "loseLife", nil)
	rollTo12()
	tb.refused(0, "loseLife", nil)
	if life := tb.state.Players[tb.ids[0]].Life; life != 1 {
		t.Errorf("expected 1 life, got %d", life)
	}
	tb.assertBalances(0, 0, 0)
}

func TestSideBetPermissions(t *testing.T) {
	const challenger, opponent, other = 0, 1, 2
	statuses := map[string]models.BetStatus{
		"pending":  models.BetStatusPending,
		"accepted": models.BetStatusAccepted,
		"declined": models.BetStatusDeclined,
		"resolved": models.BetStatusResolved,
	}
	allowed := map[string]int{"sidebet_accept": opponent, "sidebet_decline": opponent, "sidebet_cancel": challenger}

	for name, status := range statuses {
		for action, owner := range allowed {
			for player := range 3 {
				t.Run(name+" "+action+" by "+[]string{"challenger", "opponent", "other"}[player], func(t *testing.T) {
					tb := sit(t, 3)
					id := tb.bet(challenger, opponent, 5)
					tb.state.SideBets[0].Status = status

					if status == models.BetStatusPending && player == owner {
						tb.must(player, action, interfaces.M{"betId": id})
						return
					}
					tb.refused(player, action, interfaces.M{"betId": id})
					if len(tb.state.SideBets) != 1 || tb.state.SideBets[0].Status != status {
						t.Error("the bet should not change")
					}
				})
			}
		}
	}
}

func TestSettledSideBetStaysSettled(t *testing.T) {
	tb := sit(t, 3)
	id := tb.bet(0, 1, 3)
	tb.must(1, "sidebet_accept", interfaces.M{"betId": id})
	tb.start("5,5,6,6,6,6")
	tb.state.CurrentTurn = tb.ids[1]
	tb.must(1, "roll", nil)
	tb.must(2, "roll", nil)
	tb.must(0, "roll", nil) // 16
	tb.assertBalances(-4, 3, 0)

	tb.refused(1, "sidebet_accept", interfaces.M{"betId": id})
	tb.must(1, "roll", nil)
	tb.must(2, "roll", nil)
	tb.must(1, "roll", nil) // 18
	tb.assertBalances(-4, 2, 2)
}

func TestSideBetNeedsBothPlayersAlive(t *testing.T) {
	tb := sit(t, 3)
	early := tb.bet(0, 1, 3)
	late := tb.bet(0, 1, 7)
	tb.start("5,5,6")
	tb.must(1, "sidebet_accept", interfaces.M{"betId": early})
	tb.state.CurrentTurn = tb.ids[1]
	tb.must(1, "roll", nil)
	tb.must(2, "roll", nil)
	tb.must(0, "roll", nil) // 16

	tb.refused(1, "sidebet_accept", interfaces.M{"betId": late})
	tb.must(1, "sidebet_decline", interfaces.M{"betId": late})
}

func TestSideBetWithMissingPlayerCanNotBeAccepted(t *testing.T) {
	tb := sit(t, 3)
	id := tb.bet(0, 1, 3)
	tb.game.OnClientLeave(tb.th.Clients[tb.ids[0]], tb.room)
	tb.refused(1, "sidebet_accept", interfaces.M{"betId": id})
	tb.must(1, "sidebet_decline", interfaces.M{"betId": id})
}

// The client replaces its bets with the ones in the result
func TestCancelledSideBetIsSentToClients(t *testing.T) {
	tb := sit(t, 2)
	kept, cancelled := tb.bet(0, 1, 3), tb.bet(0, 1, 5)
	tb.must(0, "sidebet_cancel", interfaces.M{"betId": cancelled})

	msg, ok := testicles.FindMessageByType(tb.th.Clients[tb.ids[1]].GetSentMessages(), "sidebet_cancel_result")
	if !ok {
		t.Fatal("no sidebet_cancel_result")
	}
	raw, err := json.Marshal(msg.Data)
	if err != nil {
		t.Fatal(err)
	}
	var result struct {
		BetID string
		Bets  []struct{ ID string }
	}
	if err := json.Unmarshal(raw, &result); err != nil {
		t.Fatalf("%s: %v", raw, err)
	}
	if result.BetID != cancelled || len(result.Bets) != 1 || result.Bets[0].ID != kept {
		t.Errorf("unexpected result %s", raw)
	}
}

func TestOpenSideBetsAreLimited(t *testing.T) {
	tb := sit(t, 3)
	proposal := interfaces.M{"opponentId": tb.ids[1], "amount": 1}
	first := tb.bet(0, 1, 1)
	for range maxOpenSideBets - 1 {
		tb.bet(0, 1, 1)
	}
	tb.refused(0, "sidebet_propose", proposal)
	tb.must(1, "sidebet_accept", interfaces.M{"betId": first})
	tb.refused(0, "sidebet_propose", proposal) // an accepted bet is still open
	tb.bet(2, 1, 1)                            // others are not affected

	tb.must(1, "sidebet_decline", interfaces.M{"betId": tb.state.SideBets[1].ID})
	tb.must(0, "sidebet_propose", proposal)
	if want := maxOpenSideBets + 1; len(tb.state.SideBets) != want {
		t.Errorf("expected only the %d open bets to be kept, got %d", want, len(tb.state.SideBets))
	}
}

func TestSideBetsOfPlayersWhoLeftDoNotCount(t *testing.T) {
	tb := sit(t, 3)
	for range maxOpenSideBets {
		tb.must(1, "sidebet_accept", interfaces.M{"betId": tb.bet(0, 1, 1)})
	}
	tb.game.OnClientLeave(tb.th.Clients[tb.ids[1]], tb.room)
	tb.bet(0, 2, 1)
	if len(tb.state.SideBets) != 1 {
		t.Errorf("expected only the new bet, got %d", len(tb.state.SideBets))
	}
}

// Amounts beyond what a float can add exactly, or at all, would make the balances wrong
func TestHugeBetsAreRefused(t *testing.T) {
	tb := sit(t, 3)
	for _, amount := range []float64{maxBet + 1, 1e17, 1e308} {
		tb.refused(0, "set_main_bet", interfaces.M{"amount": amount})
		tb.refused(0, "sidebet_propose", interfaces.M{"opponentId": tb.ids[1], "amount": amount})
	}
	tb.must(0, "set_main_bet", interfaces.M{"amount": maxBet})
	tb.bet(0, 1, maxBet)
}

// Players drop, come back with a new ID and leave during the game, and the money still adds up
func TestBalancesWithReconnectsAndLeavers(t *testing.T) {
	tb := sit(t, 3)
	reconnect := func(player int) {
		t.Helper()
		old, id := tb.ids[player], tb.ids[player]+"-back"
		c := tb.th.CreateClient(id)
		c.SetRoom(tb.room)
		if err := tb.game.OnClientReconnect(c, tb.room, old); err != nil {
			t.Fatal(err)
		}
		tb.ids[player] = id
	}
	tb.must(0, "set_main_bet", interfaces.M{"amount": 2.5})
	tb.must(1, "sidebet_accept", interfaces.M{"betId": tb.bet(0, 1, 3)})
	pending := tb.bet(1, 2, 4)
	reconnect(2)
	tb.must(2, "sidebet_accept", interfaces.M{"betId": pending})

	tb.start("5,5,6,6,6,6")
	tb.must(0, "roll", nil)
	reconnect(1)
	tb.must(1, "roll", nil)
	tb.game.OnClientLeave(tb.th.Clients[tb.ids[1]], tb.room)
	tb.must(2, "roll", nil) // 16
	tb.assertBalances(0, 4, -6.5)
	reconnect(0)
	tb.must(0, "roll", nil)
	tb.room.scheduled[0]() // the game rolls for the one who left
	tb.room.scheduled = nil
	tb.must(0, "roll", nil) // 18
	tb.assertBalances(-5.5, 12, -6.5)
	tb.assertFinished(1)

	reconnect(0) // while the result is shown
	tb.room.scheduled[0]()
	tb.assertBalances(-5.5, 12, -6.5)
	if !tb.game.ValidateZeroSum(tb.state) {
		t.Error("balances do not add up to zero after the reset")
	}
}
