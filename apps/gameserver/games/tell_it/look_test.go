package tell_it

import (
	"slices"
	"testing"
)

func TestLookOfJoiningPlayer(t *testing.T) {
	for _, tt := range []struct {
		options string
		want    int
	}{
		{`{"look":0}`, 0},
		{`{"look":7}`, 7},
		{`{"look":31}`, 31},
		{`{"look":7,"isPublic":true,"minUsers":2}`, 7},
		{`{"look":32}`, -1},
		{`{"look":-1}`, -1},
		{`{"look":-7}`, -1},
		{`{"look":1e99}`, -1},
		{`{"look":7.5}`, -1},
		{`{"look":"7"}`, -1},
		{`{"look":[7]}`, -1},
		{`{"look":null}`, -1},
		{`{"minUsers":2}`, -1},
		{`{}`, -1},
		{`[]`, -1},
		{`"look"`, -1},
		{`null`, -1},
	} {
		t.Run(tt.options, func(t *testing.T) {
			tb := newTable(t, 1)
			player := tb.joinWith(tt.options)
			users := tb.users()
			if len(users) != 2 || users[1].ID != tb.ids[player] {
				t.Fatalf("players are %+v, want a second one", users)
			}
			if users[1].Look != tt.want {
				t.Errorf("look is %d, want %d", users[1].Look, tt.want)
			}
		})
	}
}

func TestJoinWithoutOptions(t *testing.T) {
	tb := newTable(t, 1)
	tb.send(0, "request_update", nil)
	tb.wantLast(0, "users_update", `{"users":[{"id":"player-0","name":"player-0","disconnected":false,"afk":false,`+
		`"kickVotes":[],"queuedStories":0,"look":-1,"hasStory":false}]}`)
}

func TestLookStays(t *testing.T) {
	tb := newTable(t, 1)
	player := tb.joinWith(`{"look":12}`)
	wantLook := func(when string) {
		t.Helper()
		if got := tb.users()[player].Look; got != 12 {
			t.Errorf("look is %d %s, want 12", got, when)
		}
	}
	tb.send(0, "start", nil)
	tb.dropConnection(player)
	tb.reconnect(player)
	wantLook("after a reconnect")
	tb.vote("vote_finish", 0, 1)
	tb.vote("vote_restart", 0, 1)
	tb.wantStatus(GameStatusWaiting)
	wantLook("after a restart")
}

func TestHasStory(t *testing.T) {
	tb := newGame(t, 2)
	want := func(when string, want ...bool) {
		t.Helper()
		var got []bool
		for _, user := range tb.users() {
			got = append(got, user.HasStory)
		}
		if !slices.Equal(got, want) {
			t.Errorf("hasStory is %v %s, want %v", got, when, want)
		}
	}
	want("before the first line", false, false)
	tb.submit(0, "a1")
	want("after the first line of player 0", true, false)
	tb.submit(1, "b1")
	want("after the first line of player 1", true, true)
	tb.submit(0, "a2")
	want("after a line in the story of somebody else", true, true)
	tb.dropConnection(0)
	tb.reconnect(0)
	want("after a reconnect", true, true)

	tb.vote("vote_finish", 0, 1)
	tb.vote("vote_restart", 0, 1)
	want("after a restart", false, false)
	tb.send(0, "start", nil)
	tb.submit(1, "new b1")
	want("in the next round", false, true)
}
