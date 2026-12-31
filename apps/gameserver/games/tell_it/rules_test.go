package tell_it

import (
	"encoding/json"
	"fmt"
	"gameserver/games/tell_it/models"
	"gameserver/internal/interfaces"
	"gameserver/internal/session"
	"gameserver/internal/testicles"
	"reflect"
	"slices"
	"sync"
	"testing"
	"time"
)

var initSessions = sync.OnceFunc(func() { session.InitGlobalStore(900) })

// table is a room with players who act and see only what the server sends them
type table struct {
	*testing.T
	th   *testicles.TestHelper
	ids  []string // current client ID of each player
	db   *storeRecorder
	game *Game
	room interfaces.Room
}

func newTable(t *testing.T, players int) *table {
	t.Helper()
	initSessions()
	db := &storeRecorder{stored: make(chan storedGame, 10)}
	tb := &table{T: t, th: testicles.NewTestHelper(t), db: db, game: NewGame(db)}
	tb.th.RegisterGame(tb.game)
	tb.th.CreateRoom(tb.th.CreateClient("player-0"), "tellit", "player-0")
	tb.ids = []string{"player-0"}
	for i := 1; i < players; i++ {
		tb.join()
	}
	room, err := tb.th.GetRoom()
	if err != nil {
		t.Fatalf("GetRoom: %v", err)
	}
	tb.room = room
	return tb
}

// newGame is a table where the game already runs
func newGame(t *testing.T, players int) *table {
	t.Helper()
	tb := newTable(t, players)
	tb.send(0, "start", nil)
	tb.wantStatus(GameStatusStarted)
	return tb
}

func (tb *table) join() int {
	id := fmt.Sprintf("player-%d", len(tb.ids))
	tb.th.JoinRoom(tb.th.CreateClient(id), tb.th.RoomID, id)
	tb.ids = append(tb.ids, id)
	return len(tb.ids) - 1
}

// joinWith joins with the options of a client
func (tb *table) joinWith(options string) int {
	tb.Helper()
	id := fmt.Sprintf("player-%d", len(tb.ids))
	tb.th.CreateClient(id)
	tb.ids = append(tb.ids, id)
	tb.send(len(tb.ids)-1, "join_room", map[string]any{
		"gameType": "tellit", "roomId": tb.th.RoomID, "playerName": id, "options": json.RawMessage(options),
	})
	return len(tb.ids) - 1
}

func (tb *table) send(player int, msgType string, data any) {
	tb.Helper()
	tb.th.SendMessage(tb.ids[player], msgType, data)
}

func (tb *table) submit(player int, text string) {
	tb.Helper()
	tb.send(player, "submit_text", map[string]string{"text": text})
}

func (tb *table) vote(msgType string, players ...int) {
	tb.Helper()
	for _, player := range players {
		tb.send(player, msgType, nil)
	}
}

func (tb *table) voteKick(player, target int) {
	tb.Helper()
	tb.send(player, "vote_kick", map[string]string{"kickUserID": tb.ids[target]})
}

// dropConnection ends the connection without leave_room and tells the game about it
func (tb *table) dropConnection(player int) {
	c := tb.th.Clients[tb.ids[player]]
	c.Close() // stores the session
	tb.room.Leave(c)
	if err := tb.th.Registry.HandleClientDisconnect(c, tb.room); err != nil {
		tb.Error(err)
	}
}

// isConnected uses that the mock stores a session when it is closed
func (tb *table) isConnected(player int) bool {
	_, closed := session.GetSessionStore().GetSession(tb.ids[player])
	return !closed
}

func (tb *table) reconnect(player int) {
	tb.Helper()
	oldID := tb.ids[player]
	tb.ids[player] = oldID + "-again"
	tb.th.CreateClient(tb.ids[player])
	tb.send(player, "reconnect", map[string]string{"clientId": oldID})
}

type received struct {
	Success bool
	Error   string
	Data    json.RawMessage
}

// last returns the newest message of a type that a player got, the way a browser sees it
func (tb *table) last(player int, msgType string) received {
	tb.Helper()
	for _, m := range slices.Backward(tb.th.Clients[tb.ids[player]].GetSentMessages()) {
		if m.Type != msgType {
			continue
		}
		var r received
		if err := json.Unmarshal(m.ToBytes(), &r); err != nil {
			tb.Fatal(err)
		}
		return r
	}
	tb.Fatalf("player %d got no %s", player, msgType)
	return received{}
}

func (tb *table) wantLast(player int, msgType, data string) {
	tb.Helper()
	if r := tb.last(player, msgType); !r.Success || string(r.Data) != data {
		tb.Errorf("player %d got %s %s %s, want %s", player, msgType, r.Data, r.Error, data)
	}
}

func (tb *table) wantError(player int, msgType, text string) {
	tb.Helper()
	if r := tb.last(player, msgType); r.Success || r.Error != text {
		tb.Errorf("player %d got %s %s %q, want the error %q", player, msgType, r.Data, r.Error, text)
	}
}

func (tb *table) wantStatus(want GameStatus) {
	tb.Helper()
	tb.wantLast(0, "game_status", fmt.Sprintf(`{"status":%q}`, want))
	if got := tb.room.State().(*GameState).GameStatus; got != want {
		tb.Errorf("status is %s, want %s", got, want)
	}
}

// wantVotes checks who voted according to the newest message
func (tb *table) wantVotes(msgType string, players ...int) {
	tb.Helper()
	ids := make([]string, 0, len(players))
	for _, player := range players {
		ids = append(ids, tb.ids[player])
	}
	data, _ := json.Marshal(map[string][]string{"votes": ids})
	tb.wantLast(0, msgType, string(data))
}

func (tb *table) users() []models.UserDTO {
	tb.Helper()
	var data struct{ Users []models.UserDTO }
	if err := json.Unmarshal(tb.last(0, "users_update").Data, &data); err != nil {
		tb.Fatal(err)
	}
	return data.Users
}

func (tb *table) wantStory(player int, text string) {
	tb.Helper()
	var story *models.StoryDTO
	if err := json.Unmarshal(tb.last(player, "story_update").Data, &story); err != nil {
		tb.Fatal(err)
	}
	if story == nil || story.Text != text {
		tb.Errorf("player %d sees %+v, want %q", player, story, text)
	}
}

// texts turns stories into "author: text"
func texts(stories []models.StoryDTO) []string {
	lines := make([]string, 0, len(stories))
	for _, story := range stories {
		lines = append(lines, story.Author+": "+story.Text)
	}
	return lines
}

func (tb *table) wantFinalStories(player int, want ...string) {
	tb.Helper()
	var data struct{ Stories []models.StoryDTO }
	if err := json.Unmarshal(tb.last(player, "final_stories").Data, &data); err != nil {
		tb.Fatal(err)
	}
	if got := texts(data.Stories); !slices.Equal(got, want) {
		tb.Errorf("player %d got the stories %q, want %q", player, got, want)
	}
}

// wantStored waits until the background stored a game
func (tb *table) wantStored(want ...string) {
	tb.Helper()
	select {
	case stored := <-tb.db.stored:
		if got := texts(stored.stories); !slices.Equal(got, want) {
			tb.Errorf("stored %q, want %q", got, want)
		}
		if stored.timeLeft < 30*time.Second {
			tb.Errorf("storing gives up after %s, but a sleeping database needs time to wake up", stored.timeLeft)
		}
	case <-time.After(5 * time.Second):
		tb.Error("nothing was stored")
	}
}

func (tb *table) wantNothingStored() {
	tb.Helper()
	select {
	case stored := <-tb.db.stored:
		tb.Errorf("stored %q, want nothing", texts(stored.stories))
	case <-time.After(50 * time.Millisecond):
	}
}

func TestStoriesGoAroundAndAreStored(t *testing.T) {
	tb := newGame(t, 2)
	tb.submit(0, "a1")
	tb.submit(1, "b1")
	tb.wantStory(0, "b1")
	tb.wantStory(1, "a1")

	tb.submit(0, "a2")
	tb.wantStory(1, "a1") // the first one in the queue stays
	queued := []int{tb.users()[0].QueuedStories, tb.users()[1].QueuedStories}
	if want := []int{0, 2}; !slices.Equal(queued, want) {
		t.Errorf("queued stories are %v, want %v", queued, want)
	}

	tb.submit(1, "b2")
	tb.wantStory(0, "b2") // only the newest text, never the story so far
	tb.wantStory(1, "a2")

	tb.vote("vote_finish", 0, 1)
	want := []string{"player-0: a1. b2", "player-1: b1. a2"}
	tb.wantFinalStories(0, want...)
	tb.wantFinalStories(1, want...)
	tb.wantStored(want...)
	tb.wantNothingStored()
}

func TestSubmitTextRefusesEmptyText(t *testing.T) {
	for _, text := range []string{"", "   ", " \n\t"} {
		t.Run(fmt.Sprintf("%q", text), func(t *testing.T) {
			tb := newGame(t, 2)
			tb.submit(0, text)
			tb.wantError(0, "submit_text", "text is empty")

			tb.submit(0, "a1")
			tb.submit(1, "b1")
			tb.submit(1, text) // must not cost the queued story
			tb.wantError(1, "submit_text", "text is empty")
			tb.submit(1, " b2 ")

			tb.vote("vote_finish", 0, 1)
			tb.wantFinalStories(0, "player-0: a1.  b2 ", "player-1: b1")
		})
	}
}

// wantNoStart lets player 0 try to start
func (tb *table) wantNoStart() {
	tb.Helper()
	tb.send(0, "start", nil)
	tb.wantError(0, "start", "not enough players")
	if state := tb.room.State().(*GameState); state.GameStatus != GameStatusWaiting || state.Started {
		tb.Errorf("status is %s, started %t", state.GameStatus, state.Started)
	}
}

func TestTextsNeedARunningGame(t *testing.T) {
	tb := newTable(t, 2)
	wantRefused := func(when string) {
		t.Helper()
		state := tb.room.State().(*GameState)
		before := len(state.Stories)
		for player := range tb.ids {
			tb.th.ClearAllMessages()
			tb.submit(player, "too early or too late")
			tb.wantError(player, "submit_text", "no game is running")
			if got := len(tb.th.Clients[tb.ids[player]].GetSentMessages()); got != 1 {
				t.Errorf("player %d got %d messages %s, want only the error", player, got, when)
			}
		}
		if got := len(state.Stories); got != before {
			t.Errorf("there are %d stories %s, want %d", got, when, before)
		}
	}

	wantRefused("before the start")
	tb.send(0, "start", nil)
	tb.submit(0, "a1")
	tb.submit(1, "b1") // both could go on
	tb.vote("vote_finish", 0, 1)
	wantRefused("after the end")
	tb.send(0, "request_stories", nil)
	tb.wantFinalStories(0, "player-0: a1", "player-1: b1")

	tb.vote("vote_restart", 0, 1)
	wantRefused("before the next round")
	tb.send(0, "start", nil)
	tb.submit(0, "a2")
	tb.vote("vote_finish", 0, 1)
	tb.wantFinalStories(0, "player-0: a2")
}

func TestStart(t *testing.T) {
	t.Run("needs a second player", func(t *testing.T) {
		tb := newTable(t, 1)
		tb.wantNoStart()
		tb.join()
		tb.send(0, "start", nil)
		tb.wantStatus(GameStatusStarted)
	})
	t.Run("does not count players who are gone", func(t *testing.T) {
		tb := newTable(t, 3)
		tb.send(1, "leave_room", nil)
		tb.dropConnection(2)
		tb.wantNoStart()
		tb.reconnect(2)
		tb.send(0, "start", nil)
		tb.wantStatus(GameStatusStarted)
	})
	// createdWith is a table where the first player created the room with these options
	createdWith := func(t *testing.T, options string) *table {
		t.Helper()
		tb := newTable(t, 1)
		tb.th.RoomID, tb.ids = "created with options", nil
		tb.joinWith(options)
		room, err := tb.th.GetRoom()
		if err != nil {
			t.Fatal(err)
		}
		tb.room = room
		return tb
	}
	for _, options := range []string{`{"minUsers":1}`, `{"minUsers":0}`, `{"minUsers":-5}`, `{"minUsers":1,"maxUsers":"many"}`} {
		t.Run("needs a second player with "+options, func(t *testing.T) {
			createdWith(t, options).wantNoStart()
		})
	}
	t.Run("needs more players if the client wants that", func(t *testing.T) {
		tb := createdWith(t, `{"minUsers":3}`)
		tb.join()
		tb.wantNoStart()
		tb.join()
		tb.send(0, "start", nil)
		tb.wantStatus(GameStatusStarted)
	})
	t.Run("does nothing while a game runs", func(t *testing.T) {
		tb := newGame(t, 2)
		tb.vote("vote_finish", 0)
		tb.send(1, "start", nil)
		tb.vote("vote_finish", 1) // the first vote still counts
		tb.wantStatus(GameStatusEnded)
	})
}

func TestVotesNeedEveryoneAndCanBeWithdrawn(t *testing.T) {
	tb := newGame(t, 3)
	for _, round := range []struct {
		vote, update  string
		before, after GameStatus
	}{
		{"vote_finish", "finish_vote_update", GameStatusStarted, GameStatusEnded},
		{"vote_restart", "restart_vote_update", GameStatusEnded, GameStatusWaiting},
	} {
		tb.vote(round.vote, 0, 1)
		tb.wantVotes(round.update, 0, 1)
		tb.vote(round.vote, 0)
		tb.wantVotes(round.update, 1)
		tb.vote(round.vote, 2)
		tb.wantVotes(round.update, 1, 2)
		tb.wantStatus(round.before)
		tb.vote(round.vote, 0)
		tb.wantStatus(round.after)
	}
}

func TestRestartNeedsAnEndedGame(t *testing.T) {
	tb := newTable(t, 2)
	tb.vote("vote_restart", 0, 1)
	tb.wantError(1, "vote_restart", "the game has not ended")
	tb.send(0, "start", nil)
	tb.submit(0, "a1")
	tb.vote("vote_restart", 0, 1)
	tb.wantError(0, "vote_restart", "the game has not ended")
	tb.wantStatus(GameStatusStarted)
}

func TestRestartLeavesNothingBehind(t *testing.T) {
	tb := newGame(t, 2)
	tb.submit(0, "old")
	tb.vote("vote_finish", 0, 1)
	tb.wantStored("player-0: old")
	tb.vote("vote_restart", 0, 1)

	tb.wantStatus(GameStatusWaiting)
	// the same shapes as in every other message of these types
	tb.wantLast(0, "finish_vote_update", `{"votes":[]}`)
	tb.wantLast(0, "restart_vote_update", `{"votes":[]}`)
	tb.wantLast(0, "story_update", `null`)
	if queued := tb.users()[1].QueuedStories; queued != 0 {
		t.Errorf("player 1 still has %d queued stories", queued)
	}

	tb.send(0, "start", nil)
	tb.submit(1, "new b1")
	tb.submit(0, "new a1")
	tb.wantStory(0, "new b1")
	tb.wantStory(1, "new a1")
	tb.vote("vote_finish", 0, 1)
	tb.wantStored("player-1: new b1", "player-0: new a1")
}

func TestStoriesStayHiddenUntilTheEnd(t *testing.T) {
	tb := newTable(t, 2)
	tb.send(1, "request_stories", nil)
	tb.wantError(1, "request_stories", "the game has not ended")

	tb.send(0, "start", nil)
	tb.submit(0, "secret")
	tb.th.ClearAllMessages()
	tb.send(1, "request_stories", nil)
	tb.wantError(1, "request_stories", "the game has not ended")
	if tb.th.VerifyMessageReceived(tb.ids[1], "final_stories") {
		t.Error("got the stories of a running game")
	}

	tb.vote("vote_finish", 0, 1)
	tb.th.ClearAllMessages()
	tb.send(1, "request_stories", nil)
	tb.wantFinalStories(1, "player-0: secret")
}

// Whoever is gone must not hold up the others, however they went
func TestGonePlayerDoesNotHoldUpVotes(t *testing.T) {
	ways := map[string]func(tb *table, player int){
		"leaves":               func(tb *table, player int) { tb.send(player, "leave_room", nil) },
		"loses the connection": func(tb *table, player int) { tb.dropConnection(player) },
		"is kicked": func(tb *table, player int) {
			tb.voteKick(0, player)
			tb.voteKick(1, player)
		},
	}
	for name, goAway := range ways {
		t.Run(name+" before the votes", func(t *testing.T) {
			tb := newGame(t, 3)
			goAway(tb, 2)
			tb.vote("vote_finish", 0)
			tb.wantStatus(GameStatusStarted)
			tb.vote("vote_finish", 1)
			tb.wantStatus(GameStatusEnded)
		})
		t.Run(name+" after the votes", func(t *testing.T) {
			tb := newGame(t, 3)
			tb.submit(0, "a1")
			tb.vote("vote_finish", 0, 1)
			tb.wantStatus(GameStatusStarted)
			goAway(tb, 2)
			tb.wantStatus(GameStatusEnded)
			tb.wantFinalStories(1, "player-0: a1")
			tb.wantStored("player-0: a1")
		})
		t.Run(name+" after the votes to restart", func(t *testing.T) {
			tb := newGame(t, 3)
			tb.vote("vote_finish", 0, 1, 2)
			tb.wantStored()
			tb.vote("vote_restart", 0, 1)
			tb.wantStatus(GameStatusEnded)
			goAway(tb, 2)
			tb.wantStatus(GameStatusWaiting)
			tb.wantNothingStored()
		})
		t.Run(name+" after voting", func(t *testing.T) {
			tb := newGame(t, 3)
			tb.vote("vote_finish", 2)
			goAway(tb, 2)
			tb.wantVotes("finish_vote_update")
			tb.vote("vote_finish", 0)
			tb.wantVotes("finish_vote_update", 0)
			tb.wantStatus(GameStatusStarted)
			tb.vote("vote_finish", 1)
			tb.wantStatus(GameStatusEnded)
		})
	}
}

func TestLeavingAloneEndsNothing(t *testing.T) {
	t.Run("without votes", func(t *testing.T) {
		tb := newGame(t, 2)
		tb.dropConnection(1)
		tb.dropConnection(0)
		if got := tb.room.State().(*GameState).GameStatus; got != GameStatusStarted {
			t.Errorf("status is %s, want the game to wait for its players", got)
		}
		tb.wantNothingStored()
	})
	t.Run("with a vote to restart a running game", func(t *testing.T) {
		tb := newGame(t, 2)
		tb.vote("vote_restart", 0)
		tb.send(1, "leave_room", nil)
		tb.wantStatus(GameStatusStarted)
	})
}

func TestReconnectUndoesDisconnect(t *testing.T) {
	tb := newGame(t, 3)
	tb.vote("vote_finish", 2)
	tb.dropConnection(2)
	if !tb.users()[2].Disconnected {
		t.Error("player 2 is shown as connected")
	}

	tb.reconnect(2)
	if tb.users()[2].Disconnected {
		t.Error("player 2 is still shown as disconnected")
	}
	tb.wantVotes("finish_vote_update", 2) // the vote is back

	tb.vote("vote_finish", 2) // withdrawn, and needed again
	tb.vote("vote_finish", 0, 1)
	tb.wantStatus(GameStatusStarted)
	tb.vote("vote_finish", 2)
	tb.wantStatus(GameStatusEnded)
}

// Nobody was here to end the game, so the kept vote has to do it
func TestReturningVoterCompletesTheVote(t *testing.T) {
	for _, tt := range []struct {
		vote          string
		before, after GameStatus
	}{
		{"vote_finish", GameStatusStarted, GameStatusEnded},
		{"vote_restart", GameStatusEnded, GameStatusWaiting},
	} {
		t.Run(tt.vote, func(t *testing.T) {
			tb := newGame(t, 2)
			if tt.before == GameStatusEnded {
				tb.vote("vote_finish", 0, 1)
			}
			tb.vote(tt.vote, 0)
			tb.dropConnection(0)
			tb.send(1, "leave_room", nil)
			if got := tb.room.State().(*GameState).GameStatus; got != tt.before {
				t.Fatalf("status is %s before anybody returned", got)
			}
			tb.reconnect(0)
			tb.wantStatus(tt.after)
		})
	}
}

func TestReconnectShowsTheGame(t *testing.T) {
	tb := newGame(t, 2)
	tb.submit(0, "a1")
	tb.submit(1, "b1")

	// A reconnected player has a new client, so all it got came after the reconnect
	tb.dropConnection(0)
	tb.reconnect(0)
	tb.wantStatus(GameStatusStarted)
	tb.wantStory(0, "b1")

	tb.vote("vote_finish", 0, 1)
	tb.dropConnection(0)
	tb.reconnect(0)
	tb.wantStatus(GameStatusEnded)
	tb.wantFinalStories(0, "player-0: a1", "player-1: b1")
}

func TestKickNeedsMajority(t *testing.T) {
	withClock(t, "", 3, func(t *testing.T, tb *table) {
		names := func() (names []string) {
			for _, user := range tb.users() {
				names = append(names, user.Name)
			}
			return names
		}

		tb.voteKick(0, 2)
		tb.voteKick(0, 2) // withdrawn
		tb.voteKick(1, 2)
		if got, want := names(), []string{"player-0", "player-1", "player-2"}; !slices.Equal(got, want) {
			t.Fatalf("one of three votes changed the players to %v", got)
		}

		tb.voteKick(0, 2)
		if got, want := names(), []string{"player-0", "player-1"}; !slices.Equal(got, want) {
			t.Errorf("players are %v, want %v", got, want)
		}
		tb.wantLast(0, "user_kicked", `{"kickedUser":"player-2"}`)
		tb.wait(kickDelay - time.Millisecond)
		if !tb.th.VerifyMessageReceived(tb.ids[2], "user_kicked") || !tb.isConnected(2) {
			t.Error("the kicked player lost the connection before they were told")
		}
		tb.wait(time.Millisecond)
		if tb.isConnected(2) {
			t.Error("the kicked player is still connected")
		}

		// Stories go around without them
		tb.submit(0, "a1")
		tb.submit(1, "b1")
		tb.wantStory(0, "b1")
		tb.wantStory(1, "a1")
	})
}

func TestKickedPlayerCanGoToAnotherRoom(t *testing.T) {
	withClock(t, "", 3, func(t *testing.T, tb *table) {
		tb.voteKick(0, 2)
		tb.voteKick(1, 2)
		tb.leave(2)
		tb.send(2, "join_room", map[string]any{"gameType": "tellit", "roomId": "another", "playerName": "p"})
		tb.wait(longAfter)
		if !tb.isConnected(2) {
			t.Error("the player lost the connection in the other room")
		}
	})
}

func TestRoomSeatsThirtyPlayers(t *testing.T) {
	tb := newTable(t, 30)
	late := tb.join()
	tb.wantError(late, "error", "Game is full")
	if got := len(tb.users()); got != 30 {
		t.Errorf("%d players have a seat, want 30", got)
	}
	tb.send(0, "start", nil)
	tb.submit(late, "hello")
	tb.wantError(late, "submit_text", "user not found")

	tb.send(1, "leave_room", nil)
	next := tb.join()
	if last := tb.users()[len(tb.users())-1]; last.ID != tb.ids[next] {
		t.Errorf("the free seat went to %s, want %s", last.ID, tb.ids[next])
	}
}

// The web client always sends maxUsers 8, but larger groups were never refused
func TestMaxUsersOfClientIsNotEnforced(t *testing.T) {
	tb := newTable(t, 1)
	options, _ := json.Marshal(models.RoomConfig{IsPublic: true, MinUsers: 2, MaxUsers: 8})
	if err := tb.game.InitializeRoom(t.Context(), tb.room, options); err != nil {
		t.Fatal(err)
	}
	if got := tb.room.State().(*GameState).Config.MaxUsers; got != 8 {
		t.Fatalf("maxUsers is %d, want 8", got)
	}
	want := []string{}
	for range 9 {
		want = append(want, tb.ids[tb.join()])
	}
	var got []string
	for _, user := range tb.users() {
		got = append(got, user.ID)
	}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("players are %v, want %v", got, want)
	}
}
