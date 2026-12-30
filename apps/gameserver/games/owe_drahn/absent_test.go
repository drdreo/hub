package owe_drahn

import (
	"encoding/json"
	"fmt"
	"testing"
	"testing/synctest"
	"time"

	"gameserver/games/owe_drahn/database"
	"gameserver/internal/client"
	"gameserver/internal/dice"
	"gameserver/internal/game"
	"gameserver/internal/interfaces"
	"gameserver/internal/room"
)

// liveTable has players that can lose their connection. Use it in a synctest bubble, there the delays pass immediately.
type liveTable struct {
	t        *testing.T
	registry *game.Registry
	room     *room.GameRoom
	clients  []*client.ClientMock
}

func sitLive(t *testing.T, players int) *liveTable {
	t.Helper()
	tb := &liveTable{t: t, registry: game.NewRegistry(), room: room.NewRoom(nil, "owedrahn", nil)}
	tb.registry.RegisterGame(NewGame(database.NewMemory()))
	if err := tb.registry.InitializeRoom(t.Context(), tb.room, nil); err != nil {
		t.Fatal(err)
	}
	for i := range players {
		c := client.NewClientMock(fmt.Sprintf("p%d", i))
		if err := tb.registry.HandleClientJoin(c, tb.room, interfaces.CreateRoomOptions{PlayerName: c.ID()}); err != nil {
			t.Fatal(err)
		}
		tb.clients = append(tb.clients, c)
	}
	return tb
}

func (tb *liveTable) must(player int, msgType string, data any) {
	tb.t.Helper()
	payload, _ := json.Marshal(data)
	if err := tb.registry.HandleMessage(tb.clients[player], msgType, payload); err != nil {
		tb.t.Fatalf("player %d can not send %s: %v", player, msgType, err)
	}
}

// start begins the game with the first player and decides the first rolls
func (tb *liveTable) start(rolls string) {
	tb.t.Helper()
	for i := range tb.clients {
		tb.must(i, "ready", true)
	}
	tb.change(func(s *GameState) { s.CurrentTurn = tb.clients[0].ID() })
	tb.script(rolls)
}

func (tb *liveTable) script(rolls string) {
	tb.t.Helper()
	tb.t.Cleanup(func() { dice.Script("") })
	if err := dice.Script(rolls); err != nil {
		tb.t.Fatal(err)
	}
}

func (tb *liveTable) change(fn func(s *GameState)) {
	tb.room.Run(func() error {
		fn(tb.room.State().(*GameState))
		return nil
	})
}

func (tb *liveTable) drop(player int) {
	tb.t.Helper()
	tb.room.Leave(tb.clients[player])
	if err := tb.registry.HandleClientDisconnect(tb.clients[player], tb.room); err != nil {
		tb.t.Fatal(err)
	}
}

func (tb *liveTable) leave(player int) {
	tb.t.Helper()
	if err := tb.registry.HandleClientLeave(tb.clients[player], tb.room); err != nil {
		tb.t.Fatal(err)
	}
	tb.room.Leave(tb.clients[player])
}

func (tb *liveTable) comeBack(player int) error {
	old := tb.clients[player].ID()
	c := client.NewClientMock(old + "'")
	err := tb.registry.HandleClientReconnect(c, tb.room, interfaces.SeatClaim{ClientID: old})
	if err == nil {
		tb.clients[player] = c
	}
	return err
}

func (tb *liveTable) mustComeBack(player int) {
	tb.t.Helper()
	if err := tb.comeBack(player); err != nil {
		tb.t.Fatal(err)
	}
}

func (tb *liveTable) wait(d time.Duration) {
	time.Sleep(d)
	synctest.Wait()
}

// expect checks who has the turn and the value of the dice
func (tb *liveTable) expect(when string, turn, value int) {
	tb.t.Helper()
	tb.change(func(s *GameState) {
		if s.CurrentTurn != tb.clients[turn].ID() || s.CurrentValue != value {
			tb.t.Fatalf("%s: turn of %s at %d, want %s at %d", when, s.CurrentTurn, s.CurrentValue, tb.clients[turn].ID(), value)
		}
	})
}

func (tb *liveTable) expectLobby(when string, players int, started bool) {
	tb.t.Helper()
	tb.change(func(s *GameState) {
		if len(s.Players) != players || len(s.PlayerOrder) != players || s.Started != started {
			tb.t.Fatalf("%s: %d players, started %t, want %d and %t", when, len(s.Players), s.Started, players, started)
		}
	})
}

func onLiveTable(t *testing.T, name string, players int, test func(t *testing.T, tb *liveTable)) {
	t.Run(name, func(t *testing.T) {
		synctest.Test(t, func(t *testing.T) { test(t, sitLive(t, players)) })
	})
}

func TestTurnOfAnAbsentPlayer(t *testing.T) {
	onLiveTable(t, "is played after the grace time", 3, func(t *testing.T, tb *liveTable) {
		tb.start("4,5")
		tb.drop(0)
		tb.wait(awayTime - time.Second)
		tb.expect("during the grace time", 0, 0)
		tb.wait(time.Second)
		tb.expect("after the grace time", 1, 4)
		tb.wait(time.Hour)
		tb.expect("later", 1, 4) // the next player is here and can take their time
		tb.must(1, "roll", nil)
	})
	onLiveTable(t, "starts with the grace time each time", 2, func(t *testing.T, tb *liveTable) {
		tb.start("1,1,1,1")
		tb.drop(1)
		tb.wait(time.Hour)
		for value := 1; value < 4; value += 2 {
			tb.must(0, "roll", nil)
			tb.wait(awayTime - time.Second)
			tb.expect("during the grace time", 1, value)
			tb.wait(time.Second)
			tb.expect("after the grace time", 0, value+1)
		}
	})
	onLiveTable(t, "belongs to them again when they are back in time", 2, func(t *testing.T, tb *liveTable) {
		tb.start("4")
		tb.drop(0)
		tb.wait(awayTime - time.Second)
		tb.mustComeBack(0)
		tb.wait(time.Hour)
		tb.expect("after coming back", 0, 0)
		tb.must(0, "roll", nil)
		tb.expect("after their move", 1, 4)
	})
	onLiveTable(t, "gets a new grace time after another drop", 2, func(t *testing.T, tb *liveTable) {
		tb.start("4")
		tb.drop(0)
		tb.wait(awayTime - time.Second)
		tb.mustComeBack(0)
		tb.drop(0)
		tb.wait(awayTime - time.Second)
		tb.expect("during the second grace time", 0, 0)
		tb.wait(time.Second)
		tb.expect("after the second grace time", 1, 4)
	})
	onLiveTable(t, "is not lost by the late end of a replaced connection", 2, func(t *testing.T, tb *liveTable) {
		tb.start("4")
		old := tb.clients[0]
		tb.mustComeBack(0)
		tb.registry.HandleClientDisconnect(old, tb.room)
		tb.wait(time.Hour)
		tb.expect("after the end", 0, 0)
	})
}

func TestMovesForAnAbsentPlayer(t *testing.T) {
	tests := []struct {
		name        string
		value, life int
		rolls       bool
	}{
		{"rolls when it is safe", 9, 6, true},
		{"rolls when the risk is small", 11, 6, true},
		{"gives up a life when it is risky", 12, 6, false},
		{"is more careful with few lives", 12, 2, true},
		{"gives up the second to last life", 13, 2, false},
		{"has to roll with the last life", 15, 1, true},
	}
	for _, tt := range tests {
		onLiveTable(t, tt.name, 3, func(t *testing.T, tb *liveTable) {
			tb.start("1")
			tb.change(func(s *GameState) {
				s.CurrentValue = tt.value
				s.Players["p0"].Life = tt.life
				s.Players["p1"].Life = 3
			})
			tb.drop(0)
			tb.wait(awayTime)
			if tt.rolls {
				want := tt.value + 1
				if want > 15 {
					want = 0
				}
				tb.expect("after the roll", 1, want)
				return
			}
			tb.expect("after giving up a life", 0, 0)
			tb.wait(playDelay)
			tb.expect("after choosing the one with the most lives", 2, 0)
			tb.change(func(s *GameState) {
				if p := s.Players["p0"]; p.Life != tt.life-1 || p.IsChoosing {
					t.Errorf("life %d, choosing %t", p.Life, p.IsChoosing)
				}
			})
		})
	}

	onLiveTable(t, "chooses the next player", 3, func(t *testing.T, tb *liveTable) {
		tb.start("")
		tb.change(func(s *GameState) {
			s.CurrentValue = 12
			s.Players["p1"].Life = 0
		})
		tb.must(0, "loseLife", nil)
		tb.drop(0)
		tb.wait(awayTime)
		tb.expect("after the grace time", 2, 0)
	})
}

func TestLeavingARunningGame(t *testing.T) {
	onLiveTable(t, "is played for without grace time, and the bets settle", 2, func(t *testing.T, tb *liveTable) {
		tb.must(0, "set_main_bet", interfaces.M{"amount": 5})
		tb.must(1, "sidebet_propose", interfaces.M{"opponentId": "p0", "amount": 3})
		var bet string
		tb.change(func(s *GameState) { bet = s.SideBets[0].ID })
		tb.must(0, "sidebet_accept", interfaces.M{"betId": bet})
		tb.start("6")
		tb.change(func(s *GameState) {
			s.CurrentValue = 15
			s.Players["p0"].Life = 1
		})
		tb.leave(0)
		tb.wait(playDelay)
		tb.change(func(s *GameState) {
			if !s.Over || s.Players["p0"].Balance != -8 || s.Players["p1"].Balance != 8 {
				t.Errorf("over %t, balances %v and %v", s.Over, s.Players["p0"].Balance, s.Players["p1"].Balance)
			}
		})
		tb.wait(5 * time.Second)
		tb.expectLobby("after the game", 1, false)
	})
	onLiveTable(t, "also counts when the turn comes later", 2, func(t *testing.T, tb *liveTable) {
		tb.start("1,1")
		tb.leave(1)
		tb.wait(time.Minute)
		tb.expect("while the other one thinks", 0, 0)
		tb.must(0, "roll", nil)
		tb.wait(playDelay)
		tb.expect("after both rolls", 0, 2)
	})
}

// The client keeps its connection, and with it the client ID, when somebody goes to the start page and joins again
func TestJoiningAgainAfterLeaving(t *testing.T) {
	joinAgain := func(t *testing.T, tb *liveTable, player int) {
		t.Helper()
		if err := tb.registry.HandleClientJoin(tb.clients[player], tb.room, interfaces.CreateRoomOptions{PlayerName: "again"}); err != nil {
			t.Fatal(err)
		}
	}
	onLiveTable(t, "gives the turn back", 2, func(t *testing.T, tb *liveTable) {
		tb.start("4")
		tb.leave(0)
		tb.wait(playDelay - time.Second)
		joinAgain(t, tb, 0)
		tb.wait(time.Hour)
		tb.expect("after joining again", 0, 0)
		tb.must(0, "roll", nil)
		tb.expect("after their move", 1, 4)
	})
	onLiveTable(t, "keeps the seat for the next game", 2, func(t *testing.T, tb *liveTable) {
		tb.start("6")
		tb.leave(1)
		joinAgain(t, tb, 1)
		tb.change(func(s *GameState) { s.CurrentValue = 15 })
		tb.must(0, "roll", nil)
		tb.wait(time.Hour)
		tb.expectLobby("after the game", 2, false)
		tb.must(1, "ready", true)
	})
}

func TestGameWaitsWhileNobodyIsThere(t *testing.T) {
	onLiveTable(t, "and continues with the first one back", 2, func(t *testing.T, tb *liveTable) {
		tb.start("4")
		tb.drop(0)
		tb.drop(1)
		tb.wait(3 * awayTime)
		tb.expect("while everyone is gone", 0, 0)
		tb.mustComeBack(1)
		tb.wait(awayTime)
		tb.expect("after one came back", 1, 4)
	})
	onLiveTable(t, "until the room closes", 2, func(t *testing.T, tb *liveTable) {
		tb.start("4")
		tb.drop(0)
		tb.leave(1)
		tb.wait(time.Minute)
		if !tb.room.IsClosed() {
			t.Error("the room is still open")
		}
		tb.expect("after closing", 0, 0)
		// synctest fails if anything still runs
	})
}

func TestAbsentPlayersAfterTheGame(t *testing.T) {
	onLiveTable(t, "have the grace time of the waiting room", 4, func(t *testing.T, tb *liveTable) {
		tb.start("6")
		tb.drop(1) // long before the end
		tb.wait(time.Minute)
		tb.change(func(s *GameState) {
			s.CurrentValue = 15
			s.Players["p1"].Life = 0
			s.Players["p2"].Life = 0
		})
		tb.must(0, "roll", nil)
		tb.drop(2) // just now
		tb.wait(5 * time.Second)
		tb.expectLobby("after the reset", 4, false)
		tb.must(0, "ready", true)
		tb.must(3, "ready", true)
		tb.wait(lobbyGrace - time.Second)
		tb.expectLobby("before the time is up", 4, false)
		tb.wait(time.Second)
		tb.expectLobby("after it", 2, true)
	})
}

func TestDroppingInTheWaitingRoom(t *testing.T) {
	onLiveTable(t, "loses the seat, and the others can start", 3, func(t *testing.T, tb *liveTable) {
		tb.must(0, "ready", true)
		tb.must(1, "ready", true)
		tb.drop(2)
		tb.wait(lobbyGrace - time.Second)
		tb.expectLobby("during the grace time", 3, false)
		tb.wait(time.Second)
		tb.expectLobby("after the grace time", 2, true)
		if err := tb.comeBack(2); err == nil {
			t.Error("came back to a seat that is gone")
		}
	})
	onLiveTable(t, "keeps the seat of somebody who is back in time", 2, func(t *testing.T, tb *liveTable) {
		tb.drop(1)
		tb.wait(lobbyGrace - time.Second)
		tb.mustComeBack(1)
		tb.wait(time.Hour)
		tb.expectLobby("later", 2, false)
	})
	onLiveTable(t, "does not start with too few players", 2, func(t *testing.T, tb *liveTable) {
		tb.must(0, "ready", true)
		tb.drop(1)
		tb.wait(time.Hour)
		tb.expectLobby("later", 1, false)
	})
	onLiveTable(t, "plays for somebody who was ready", 2, func(t *testing.T, tb *liveTable) {
		tb.must(1, "ready", true)
		tb.drop(1)
		tb.script("1,1,1")
		tb.must(0, "ready", true)
		tb.expectLobby("right away", 2, true)
		tb.wait(lobbyGrace)
		tb.expectLobby("after the grace time", 2, true)
		tb.change(func(s *GameState) {
			if s.CurrentTurn != "p0" {
				t.Errorf("turn of %s, want p0", s.CurrentTurn)
			}
		})
	})
	onLiveTable(t, "is not needed to start when leaving on purpose", 3, func(t *testing.T, tb *liveTable) {
		tb.must(0, "ready", true)
		tb.must(1, "ready", true)
		tb.leave(2)
		tb.expectLobby("right away", 2, true)
	})
}

func TestOthersSeeWhoIsConnected(t *testing.T) {
	onLiveTable(t, "", 2, func(t *testing.T, tb *liveTable) {
		connected := func() bool {
			messages := tb.clients[1].GetSentMessages()
			last := messages[len(messages)-1]
			if last.Type != "game_state" {
				t.Fatalf("last message is %s", last.Type)
			}
			return last.Data.(*GameStateDTO).Players[0].IsConnected
		}
		tb.must(0, "handshake", interfaces.M{})
		tb.drop(0)
		if connected() {
			t.Error("still connected after the drop")
		}
		tb.mustComeBack(0)
		if !connected() {
			t.Error("not connected after coming back")
		}
	})
}
