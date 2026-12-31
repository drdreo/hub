package tell_it

import (
	"bytes"
	"encoding/json"
	"fmt"
	"reflect"
	"slices"
	"strings"
	"testing"

	"github.com/rs/zerolog"
)

func TestFinalStoriesHaveLines(t *testing.T) {
	tb := newGame(t, 2)
	tb.submit(0, "One. Two.")
	tb.submit(1, " b1 ")
	tb.submit(0, "a2")
	tb.submit(1, "b2\nb3")
	tb.vote("vote_finish", 0, 1)

	type story struct {
		Text, Author string
		Lines        []string
	}
	want := []story{
		{Text: "One. Two.. b2\nb3", Author: "player-0", Lines: []string{"One. Two.", "b2\nb3"}},
		{Text: " b1 . a2", Author: "player-1", Lines: []string{" b1 ", "a2"}},
	}
	tb.send(1, "request_stories", nil)
	for player := range tb.ids {
		var got struct{ Stories []story }
		if err := json.Unmarshal(tb.last(player, "final_stories").Data, &got); err != nil {
			t.Fatal(err)
		}
		if !reflect.DeepEqual(got.Stories, want) {
			t.Errorf("player %d got %+v, want %+v", player, got.Stories, want)
		}
	}
}

func TestRunningStoriesHaveNoLines(t *testing.T) {
	tb := newGame(t, 2)
	tb.submit(0, "a1")
	tb.submit(1, "b1")
	tb.wantLast(1, "story_update", `{"text":"a1","author":"player-0","authorId":"player-0","stats":{"avgReadingTime":0.3,"words":1,"turns":1}}`)
}

func TestWritersAreRemembered(t *testing.T) {
	tb := newGame(t, 2)
	tb.submit(0, "a1")
	tb.submit(1, "b1")
	tb.dropConnection(1)
	tb.reconnect(1)
	tb.submit(1, "b2")

	want := []writer{{"player-0", "player-0"}, {"player-1-again", "player-1"}}
	if got := tb.room.State().(*GameState).Stories[0].writers; !slices.Equal(got, want) {
		t.Errorf("writers are %+v, want %+v", got, want)
	}
}

func TestNobodyLearnsWhoWroteALine(t *testing.T) {
	const secret = "the-writer"
	tb := newGame(t, 3)
	state := tb.room.State().(*GameState)
	// Names and IDs of players are in many messages, so the writers get some that are nowhere else
	markWriters := func() {
		for _, story := range state.Stories {
			for i := range story.writers {
				story.writers[i] = writer{id: secret, name: secret}
			}
		}
	}
	wantHidden := func(where, text string) {
		t.Helper()
		if strings.Contains(text, secret) {
			t.Errorf("%s tells who wrote a line: %s", where, text)
		}
	}

	for round := range 3 {
		for player := range tb.ids {
			tb.submit(player, fmt.Sprintf("line %d", round))
			markWriters()
		}
	}
	tb.send(0, "request_update", nil)
	tb.dropConnection(1)
	tb.reconnect(1)

	tb.vote("vote_finish", 0, 1, 2)
	tb.wantStatus(GameStatusEnded)
	tb.send(0, "request_stories", nil)
	tb.send(0, "request_update", nil)
	tb.dropConnection(2)
	tb.reconnect(2)
	for _, client := range tb.th.Clients {
		for _, m := range client.GetSentMessages() {
			wantHidden(m.Type, string(m.ToBytes()))
		}
	}

	var final struct{ Stories []map[string]any }
	if err := json.Unmarshal(tb.last(0, "final_stories").Data, &final); err != nil {
		t.Fatal(err)
	}
	for _, story := range final.Stories {
		for field := range story {
			if !slices.Contains([]string{"text", "lines", "author", "authorId", "stats"}, field) {
				t.Errorf("a finished story has the unknown field %s", field)
			}
		}
	}

	stateJSON, err := json.Marshal(state)
	if err != nil {
		t.Fatal(err)
	}
	wantHidden("the game state", string(stateJSON))
	var logged bytes.Buffer
	logger := zerolog.New(&logged)
	logger.Log().Any("stories", state.Stories).Any("story", state.Stories[0]).Msg("")
	wantHidden("the log", logged.String())
}
