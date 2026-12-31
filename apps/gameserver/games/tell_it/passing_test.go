package tell_it

import (
	"fmt"
	"math/rand/v2"
	"slices"
	"strings"
	"sync"
	"testing"
	"testing/synctest"
	"time"

	"gameserver/internal/room"
)

// longAfter is later than any timer, but a player can still come back
const longAfter = 10 * time.Minute

// withClock runs a game in which hours pass at once
func withClock(t *testing.T, name string, players int, test func(t *testing.T, tb *table)) {
	t.Run(name, func(t *testing.T) {
		initSessions() // its cleanup never ends, so it has to stay outside
		synctest.Test(t, func(t *testing.T) {
			tb := newGame(t, players)
			defer tb.th.RoomManager.(*room.RoomManager).Stop()
			test(t, tb)
		})
	})
}

func (tb *table) wait(d time.Duration) {
	time.Sleep(d)
	synctest.Wait()
}

func (tb *table) leave(player int) {
	tb.Helper()
	tb.send(player, "leave_room", nil)
}

// rejoin sits down again after leave, over the same connection
func (tb *table) rejoin(player int) {
	tb.Helper()
	id := tb.ids[player]
	tb.send(player, "join_room", map[string]any{"gameType": "tellit", "roomId": tb.th.RoomID, "playerName": id})
}

func (tb *table) state() *GameState { return tb.room.State().(*GameState) }

// wantQueues checks the last lines of the stories that wait for each player, separated by spaces.
// Players are in the order of their seats.
func (tb *table) wantQueues(when string, want ...string) {
	tb.Helper()
	var got []string
	tb.room.Run(func() error {
		for _, id := range tb.state().UserOrder {
			var lines []string
			for _, story := range tb.state().Users[id].StoryQueue {
				lines = append(lines, story.GetLatestText())
			}
			got = append(got, strings.Join(lines, " "))
		}
		return nil
	})
	if !slices.Equal(got, want) {
		tb.Fatalf("%s: stories wait like %q, want %q", when, got, want)
	}
}

func (tb *table) wantLines(want ...string) {
	tb.Helper()
	var got []string
	for _, story := range tb.state().Stories {
		got = append(got, story.Author+": "+strings.Join(story.Texts, " "))
	}
	if !slices.Equal(got, want) {
		tb.Errorf("stories are %q, want %q", got, want)
	}
}

func TestStoriesSkipPlayersWhoAreGone(t *testing.T) {
	withClock(t, "from the first moment on", 3, func(t *testing.T, tb *table) {
		tb.dropConnection(1)
		tb.submit(0, "a1")
		tb.submit(2, "c1")
		tb.wantQueues("two of three play", "c1", "", "a1")
		for i := 2; i < 30; i++ {
			tb.submit(0, fmt.Sprintf("a%d", i))
			tb.submit(2, fmt.Sprintf("c%d", i))
			tb.wantStory(0, fmt.Sprintf("c%d", i))
		}
		tb.reconnect(1)
		tb.wantQueues("right after the return", "c29", "", "a29")
		tb.submit(0, "a30")
		tb.wantQueues("the next story reaches them", "", "a30", "a29")
	})
	withClock(t, "also several in a row", 5, func(t *testing.T, tb *table) {
		tb.dropConnection(4)
		tb.leave(0)
		tb.submit(3, "d1")
		tb.wantQueues("around the end of the table", "", "d1", "", "", "")
	})
}

func TestStoriesWaitForALostConnection(t *testing.T) {
	// Player 1 has three stories, all from player 0
	full := func(tb *table) {
		tb.submit(0, "a1")
		tb.submit(1, "b1")
		tb.submit(2, "c1")
		tb.submit(0, "a2")
		tb.dropConnection(2)
		tb.reconnect(2) // a short absence of somebody else changes nothing
		tb.wantQueues("before the drop", "", "a1 a2", "b1")
	}
	withClock(t, "and go on in their order", 3, func(t *testing.T, tb *table) {
		full(tb)
		tb.dropConnection(1)
		tb.wait(tb.game.AwayTime - time.Second)
		tb.wantQueues("during the grace time", "", "a1 a2", "b1")
		tb.th.ClearAllMessages()
		tb.wait(time.Second)
		tb.wantQueues("after the grace time", "", "", "b1 a1 a2")
		tb.wantStory(2, "b1") // what they write right now stays
		if got := tb.users()[2].QueuedStories; got != 3 {
			t.Errorf("the others see %d stories, want 3", got)
		}
		tb.reconnect(1)
		tb.wait(longAfter)
		tb.wantQueues("after a late return", "", "", "b1 a1 a2")
	})
	withClock(t, "who is back in time", 3, func(t *testing.T, tb *table) {
		full(tb)
		tb.dropConnection(1)
		tb.wait(tb.game.AwayTime - time.Second)
		tb.reconnect(1)
		tb.wantStory(1, "a1")
		tb.wait(longAfter)
		tb.wantQueues("much later", "", "a1 a2", "b1")
	})
	withClock(t, "from the start for every absence", 3, func(t *testing.T, tb *table) {
		full(tb)
		tb.dropConnection(1)
		tb.wait(tb.game.AwayTime - time.Second)
		tb.reconnect(1)
		tb.dropConnection(1)
		tb.wait(tb.game.AwayTime - time.Second)
		tb.wantQueues("the first timer is over", "", "a1 a2", "b1")
		tb.wait(time.Second)
		tb.wantQueues("the second timer is over", "", "", "b1 a1 a2")
	})
	withClock(t, "of a player who has not begun a story", 3, func(t *testing.T, tb *table) {
		tb.submit(0, "a1")
		tb.submit(2, "c1")
		tb.dropConnection(1)
		tb.wait(tb.game.AwayTime)
		tb.wantQueues("after the grace time", "c1", "", "a1")
		tb.wantStory(2, "a1")
		tb.reconnect(1)
		tb.submit(1, "b1")
		tb.wantLines("player-0: a1", "player-2: c1", "player-1: b1")
	})
	withClock(t, "and stay secret for a receiver who has not begun", 3, func(t *testing.T, tb *table) {
		tb.submit(0, "a1")
		tb.submit(1, "b1") // hidden from player 2 until they wrote their own first line
		tb.dropConnection(1)
		tb.wait(tb.game.AwayTime)
		tb.wantQueues("after the grace time", "", "", "b1 a1")
		if tb.th.VerifyMessageReceived(tb.ids[2], "story_update") {
			t.Error("player 2 saw a line before they began their own story")
		}
		tb.submit(2, "c1")
		tb.wantStory(2, "b1")
	})
}

func TestStoriesOfALeavingPlayerGoOnAtOnce(t *testing.T) {
	kick := func(tb *table, player int) {
		for voter := range 3 {
			if voter != player {
				tb.voteKick(voter, player)
			}
		}
	}
	for name, goAway := range map[string]func(tb *table, player int){"leaves": (*table).leave, "is kicked": kick} {
		withClock(t, name, 3, func(t *testing.T, tb *table) {
			tb.submit(0, "a1")
			tb.submit(1, "b1")
			tb.submit(2, "c1")
			tb.submit(2, "c2")
			tb.submit(0, "a2")
			tb.wantQueues("before", "c2", "a1 a2", "")
			tb.wantLast(2, "story_update", "null")
			goAway(tb, 1)
			tb.wantStory(2, "a1") // at once
			tb.submit(2, "c3")
			tb.wantStory(2, "a2")
			tb.vote("vote_finish", 0, 2)
			want := []string{"player-0: a1. c3", "player-1: b1. c2", "player-2: c1. a2"}
			tb.wantFinalStories(0, want...) // nobody is "Unknown"
			tb.wantStored(want...)
		})
	}
	withClock(t, "is kicked while they are away", 3, func(t *testing.T, tb *table) {
		tb.submit(0, "a1")
		tb.dropConnection(1)
		kick(tb, 1)
		tb.wantQueues("right after", "", "a1")
		tb.wait(longAfter)
		tb.wantQueues("much later", "", "a1")
	})
	withClock(t, "wrote the last line of a story that has to move", 4, func(t *testing.T, tb *table) {
		tb.submit(1, "b1")
		for _, voter := range []int{0, 2, 3} {
			tb.voteKick(voter, 1)
		}
		tb.wantQueues("after the kick", "", "b1", "")
		tb.leave(2)
		tb.wantQueues("without its last writer", "b1", "", "")
	})
}

func TestLeavingAndJoiningAgain(t *testing.T) {
	withClock(t, "gives the old seat back", 3, func(t *testing.T, tb *table) {
		tb.submit(0, "a1")
		tb.leave(1)
		tb.wantQueues("after leaving", "", "", "a1")
		tb.rejoin(1)
		tb.submit(2, "c1")
		tb.submit(0, "c2")
		tb.wantQueues("back at the old seat", "", "c2", "a1")
		if got := len(tb.users()); got != 3 {
			t.Errorf("there are %d seats, want 3", got)
		}
	})
	withClock(t, "brings the waiting story to the other one", 2, func(t *testing.T, tb *table) {
		tb.submit(0, "a1")
		tb.leave(1)
		tb.rejoin(1)
		tb.wantQueues("back", "", "a1")
	})
	withClock(t, "counts as one voter", 2, func(t *testing.T, tb *table) {
		tb.leave(1)
		tb.rejoin(1)
		tb.vote("vote_finish", 1)
		tb.wantStatus(GameStatusStarted)
		tb.vote("vote_finish", 0)
		tb.wantStatus(GameStatusEnded)
	})
	withClock(t, "brings an earlier vote back", 3, func(t *testing.T, tb *table) {
		tb.vote("vote_finish", 1)
		tb.leave(1)
		tb.wantVotes("finish_vote_update")
		tb.rejoin(1)
		tb.wantVotes("finish_vote_update", 1)
	})
	withClock(t, "leaves nothing behind after a kick", 5, func(t *testing.T, tb *table) {
		tb.leave(1)
		tb.rejoin(1)
		for _, voter := range []int{0, 2, 3} {
			tb.voteKick(voter, 1)
		}
		tb.submit(0, "a1")
		tb.vote("vote_finish", 0, 2, 3)
		tb.dropConnection(4)
		tb.wantStatus(GameStatusEnded)
		tb.wantFinalStories(0, "player-0: a1")
	})
}

func TestNobodyPlaysAlone(t *testing.T) {
	withClock(t, "with two seats", 2, func(t *testing.T, tb *table) {
		tb.submit(0, "a1")
		tb.submit(1, "b1")
		tb.dropConnection(1)
		tb.wait(longAfter)
		tb.submit(0, "a2")
		tb.wantLast(0, "story_update", "null")
		tb.submit(0, "a3")
		tb.wantError(0, "submit_text", "can't wait - no story to continue")
		tb.wantQueues("alone", "", "a1 a2")

		tb.reconnect(1)
		tb.wantStory(1, "a1")
		tb.submit(1, "b2")
		tb.wantQueues("together again", "b2", "a2")
	})
	withClock(t, "and can still finish", 3, func(t *testing.T, tb *table) {
		tb.submit(0, "a1")
		tb.submit(1, "b1")
		tb.dropConnection(1)
		tb.dropConnection(2)
		tb.wait(longAfter)
		tb.vote("vote_finish", 0)
		tb.wantStatus(GameStatusEnded)
		tb.wantFinalStories(0, "player-0: a1", "player-1: b1")
	})
	withClock(t, "until anybody returns", 3, func(t *testing.T, tb *table) {
		tb.submit(0, "a1")
		tb.submit(1, "b1")
		tb.submit(2, "c1")
		tb.dropConnection(1)
		tb.dropConnection(2)
		tb.th.ClearAllMessages()
		tb.wait(longAfter)
		if tb.th.VerifyMessageReceived(tb.ids[0], "story_update") {
			t.Error("stories moved while only one player is here")
		}
		tb.submit(0, "a2")
		tb.wantQueues("alone", "", "a1 a2", "b1")
		tb.reconnect(2)
		tb.wantQueues("the other one is back", "", "", "b1 a1 a2")
		tb.wantStory(2, "b1")
	})
	withClock(t, "and a return also helps the one who waited", 3, func(t *testing.T, tb *table) {
		tb.submit(0, "a1")
		tb.submit(1, "b1")
		tb.dropConnection(1)
		tb.dropConnection(2)
		tb.wait(longAfter)
		tb.wantLast(0, "story_update", "null")
		tb.reconnect(1)
		tb.wantStory(0, "b1") // waited at player 2, who is still gone
		tb.wantStory(1, "a1")
	})
	withClock(t, "until somebody new joins", 2, func(t *testing.T, tb *table) {
		tb.submit(0, "a1")
		tb.leave(1)
		tb.wantQueues("alone", "", "a1")
		late := tb.join()
		tb.wantQueues("not alone anymore", "", "", "a1")
		tb.submit(late, "c1")
		tb.wantStory(late, "a1")
		tb.wantStory(0, "c1")
	})
	withClock(t, "also when only the last writer is left to wait at", 3, func(t *testing.T, tb *table) {
		tb.submit(1, "b1")
		tb.dropConnection(1)
		tb.voteKick(2, 2)
		tb.voteKick(0, 2)
		tb.wantQueues("waits at its last writer", "", "b1")
		tb.reconnect(1)
		tb.wantQueues("nobody continues their own line", "b1", "")
	})
	withClock(t, "after coming back to their own line", 3, func(t *testing.T, tb *table) {
		tb.submit(1, "b1")
		tb.dropConnection(1)
		tb.voteKick(2, 2)
		tb.voteKick(0, 2)
		tb.dropConnection(0)
		tb.reconnect(1)
		tb.wantQueues("alone", "", "b1")
		tb.wantLast(1, "story_update", "null")
		tb.submit(1, "mine")
		tb.wantError(1, "submit_text", "can't wait - no story to continue")
		tb.reconnect(0)
		tb.wantQueues("not alone anymore", "b1", "")
	})
	withClock(t, "at the only seat", 3, func(t *testing.T, tb *table) {
		tb.submit(1, "b1")
		tb.submit(0, "a1")
		tb.voteKick(2, 1)
		tb.voteKick(0, 2)
		tb.voteKick(1, 2)
		tb.voteKick(0, 1) // the vote of player 2 still counts
		tb.wantQueues("alone", "b1 a1")
		tb.wantStory(0, "b1")
		tb.submit(0, "b2")
		tb.wantQueues("nothing left to continue", "a1 b2")
		tb.wantLast(0, "story_update", "null")
		tb.submit(0, "mine")
		tb.wantError(0, "submit_text", "can't wait - no story to continue")

		tb.submit(tb.join(), "c1")
		tb.wantQueues("not alone anymore", "c1", "a1 b2")
	})
}

func TestEverybodyGone(t *testing.T) {
	withClock(t, "and back", 3, func(t *testing.T, tb *table) {
		tb.submit(0, "a1")
		tb.submit(1, "b1")
		tb.submit(2, "c1")
		for _, player := range []int{0, 1, 2} {
			tb.dropConnection(player)
		}
		tb.wait(20 * time.Second)
		for _, player := range []int{2, 0, 1} {
			tb.reconnect(player)
		}
		tb.wait(longAfter)
		tb.wantQueues("nothing changed", "c1", "a1", "b1")
	})
	withClock(t, "and back one by one, later than the grace time", 3, func(t *testing.T, tb *table) {
		tb.submit(0, "a1")
		tb.submit(1, "b1")
		tb.submit(2, "c1")
		tb.dropConnection(0)
		tb.wait(20 * time.Second)
		tb.dropConnection(1)
		tb.dropConnection(2)
		tb.wait(20 * time.Second)
		tb.wantQueues("nobody is here", "c1", "a1", "b1")
		tb.reconnect(1)
		tb.wait(time.Minute)
		tb.wantQueues("one is here", "c1", "a1", "b1")
		tb.reconnect(2)
		tb.wantQueues("two are here", "", "a1 c1", "b1")
	})
	withClock(t, "closes the room while timers run", 2, func(t *testing.T, tb *table) {
		tb.submit(0, "a1")
		tb.dropConnection(0)
		tb.dropConnection(1)
		tb.wait(longAfter)
		if !tb.room.IsClosed() {
			t.Error("the room is still open")
		}
		tb.wantQueues("in the closed room", "", "a1")
	})
}

func TestPassingOnAroundVotes(t *testing.T) {
	withClock(t, "a drop completes the finish vote", 3, func(t *testing.T, tb *table) {
		tb.submit(0, "a1")
		tb.submit(1, "b1")
		tb.vote("vote_finish", 0, 2)
		tb.dropConnection(1)
		tb.wantStatus(GameStatusEnded)
		tb.th.ClearAllMessages()
		tb.wait(longAfter)
		if tb.th.VerifyMessageReceived(tb.ids[0], "story_update") {
			t.Error("a story moved after the end")
		}
		tb.send(0, "request_stories", nil)
		tb.wantFinalStories(0, "player-0: a1", "player-1: b1")
	})
	withClock(t, "a finish vote goes on while stories move", 3, func(t *testing.T, tb *table) {
		tb.submit(0, "a1")
		tb.vote("vote_finish", 0)
		tb.dropConnection(1)
		tb.wait(tb.game.AwayTime)
		tb.wantQueues("after the grace time", "", "", "a1")
		tb.wantVotes("finish_vote_update", 0)
		tb.wantStatus(GameStatusStarted)
	})
	withClock(t, "a restart during the grace time", 3, func(t *testing.T, tb *table) {
		tb.submit(0, "old")
		tb.dropConnection(1)
		tb.vote("vote_finish", 0, 2)
		tb.vote("vote_restart", 0, 2)
		tb.send(0, "start", nil)
		tb.submit(0, "a1")
		tb.submit(2, "c1")
		tb.wait(longAfter)
		tb.wantQueues("in the new round", "c1", "", "a1")
		tb.reconnect(1)
		tb.submit(1, "b1")
		tb.wantLines("player-0: a1", "player-2: c1", "player-1: b1")
	})
}

// TestStoriesSurviveAnything lets players do random things and checks what always has to be true
func TestStoriesSurviveAnything(t *testing.T) {
	for seed := range uint64(20) {
		withClock(t, fmt.Sprintf("seed %d", seed), 4, func(t *testing.T, tb *table) {
			random := rand.New(rand.NewPCG(seed, 0))
			const present, dropped, left, away = "present", "dropped", "left", "away"
			is := []string{present, present, present, present}
			submitted := 0
			for step := range 400 {
				player := random.IntN(len(is))
				action := random.IntN(20)
				switch {
				case action < 12 && is[player] == present:
					tb.submit(player, fmt.Sprintf("line%d", step))
					if tb.countLines() > submitted {
						submitted++
					}
				case action < 14 && is[player] == present && slices.Index(is, present) != player:
					tb.dropConnection(player) // the first one stays, so that the room does not close
					is[player] = dropped
				case action < 16 && is[player] == dropped:
					tb.reconnect(player)
					is[player] = present
					if tb.state().Users[tb.ids[player]] == nil {
						is[player] = away // too late
					}
				case action == 16 && is[player] == present && slices.Index(is, present) != player:
					tb.leave(player)
					is[player] = left
				case action < 18 && is[player] == left:
					tb.rejoin(player)
					is[player] = present
				case action == 17 && tb.game.countActiveUsers(tb.state()) < 5:
					tb.join()
					is = append(is, present)
				case action == 18 && is[player] != away && len(tb.state().Users) > 3 && slices.Index(is, present) != player:
					for voter := range is {
						if voter != player && is[voter] == present && tb.state().Users[tb.ids[player]] != nil {
							tb.voteKick(voter, player)
						}
					}
					if tb.state().Users[tb.ids[player]] == nil {
						is[player] = away
					}
				default:
					tb.wait(time.Duration(random.IntN(20)) * time.Second)
				}
				tb.room.Run(func() error {
					tb.checkStories(submitted)
					return nil
				})
				if t.Failed() {
					t.Fatalf("after step %d", step)
				}
			}
			if submitted < 40 {
				t.Errorf("only %d lines were written", submitted)
			}
		})
	}
}

func (tb *table) countLines() (lines int) {
	for _, story := range tb.state().Stories {
		lines += len(story.Texts)
	}
	return lines
}

func (tb *table) checkStories(lines int) {
	tb.Helper()
	state := tb.state()
	if got := tb.countLines(); got != lines {
		tb.Errorf("there are %d lines, want %d", got, lines)
	}
	seats := map[*Story]int{}
	together := tb.game.countActiveUsers(state) > 1
	for _, user := range state.Users {
		for _, story := range user.StoryQueue {
			seats[story]++
			if together && story.lastWriter == user {
				tb.Errorf("%s has to continue their own line %q", user.Name, story.GetLatestText())
			}
			if together && user.Disconnected && (user.left || time.Since(user.awaySince) >= tb.game.AwayTime) {
				tb.Errorf("%q is stuck at %s", story.GetLatestText(), user.Name)
			}
		}
	}
	for _, story := range state.Stories {
		if seats[story] != 1 {
			tb.Errorf("%q waits at %d seats", story.GetLatestText(), seats[story])
		}
		for i := 1; i < len(story.writers); i++ {
			if story.writers[i].name == story.writers[i-1].name {
				tb.Errorf("%s wrote two lines in a row", story.writers[i].name)
			}
		}
	}
	if len(seats) != len(state.Stories) {
		tb.Errorf("%d stories wait, but there are %d", len(seats), len(state.Stories))
	}
}

// The timers run at the same time as the messages of the players. Useful with -race.
func TestPassingOnWhileOthersWrite(t *testing.T) {
	tb := newTable(t, 5)
	tb.game.AwayTime = 100 * time.Microsecond
	tb.send(0, "start", nil)

	var players sync.WaitGroup
	for player := range 3 {
		c := tb.th.Clients[tb.ids[player]]
		players.Go(func() {
			for range 300 {
				tb.th.Router.HandleMessage(c, []byte(`{"type":"submit_text","data":{"text":"x"}}`))
			}
		})
	}
	for i := range 60 {
		player := 3 + i%2
		tb.submit(player, "y")
		tb.dropConnection(player)
		time.Sleep(time.Duration(i%3) * 100 * time.Microsecond)
		tb.reconnect(player)
	}
	players.Wait()
	time.Sleep(20 * time.Millisecond)
	tb.room.Run(func() error {
		tb.checkStories(tb.countLines())
		return nil
	})
}
