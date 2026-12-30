package owe_drahn_2

import (
	"encoding/json"
	"math/rand/v2"
	"os"
	"reflect"
	"testing"
)

func norm(t *testing.T, v any) any {
	t.Helper()
	b, err := json.Marshal(v)
	if err != nil {
		t.Fatal(err)
	}
	var out any
	_ = json.Unmarshal(b, &out)
	return out
}

// TestGolden replays games recorded from the TypeScript rules and expects the same state and events.
func TestGolden(t *testing.T) {
	raw, err := os.ReadFile("testdata/golden.json")
	if err != nil {
		t.Fatal(err)
	}
	var games [][]struct {
		Action Action    `json:"a"`
		Bot    *Action   `json:"b"`
		Rng    []float64 `json:"r"`
		Error  string    `json:"error"`
		Events any       `json:"e"`
		State  any       `json:"s"`
	}
	if err := json.Unmarshal(raw, &games); err != nil {
		t.Fatal(err)
	}
	if len(games) < 19 {
		t.Fatalf("only %d games recorded", len(games))
	}
	for gi, game := range games {
		s := newState()
		for i, st := range game {
			n := 0
			rng := func() float64 { n++; return st.Rng[n-1] }
			if st.Bot != nil {
				if got := botAction(&s, *s.Turn, rng); got != *st.Bot || n != len(st.Rng) {
					t.Fatalf("game %d step %d: bot chose %+v with %d draws, want %+v with %d", gi, i, got, n, *st.Bot, len(st.Rng))
				}
				continue
			}
			ev, err := s.step(st.Action, rng)
			if st.Error != "" {
				if err == nil || err.Error() != st.Error {
					t.Fatalf("game %d step %d: want error %q, got %v", gi, i, st.Error, err)
				}
				continue
			}
			if err != nil {
				t.Fatalf("game %d step %d %+v: %v", gi, i, st.Action, err)
			}
			if n != len(st.Rng) {
				t.Fatalf("game %d step %d %+v: %d random numbers used, want %d", gi, i, st.Action, n, len(st.Rng))
			}
			if got := norm(t, ev); !reflect.DeepEqual(got, st.Events) {
				t.Fatalf("game %d step %d events\n got %v\nwant %v", gi, i, got, st.Events)
			}
			if got := norm(t, s); !reflect.DeepEqual(got, st.State) {
				t.Fatalf("game %d step %d state\n got %v\nwant %v", gi, i, got, st.State)
			}
		}
	}
}

func TestBotsAlwaysFinish(t *testing.T) {
	for g := range 300 {
		s, n := newState(), 2+g%(maxPlayers-1)
		for i := range n {
			id := string(rune('A' + i))
			if _, err := s.step(Action{Type: "join", ID: id, Name: id, Bot: true}, rand.Float64); err != nil {
				t.Fatal(err)
			}
		}
		if _, err := s.step(Action{Type: "ready", ID: "A", Ready: true}, rand.Float64); err != nil {
			t.Fatal(err)
		}
		for i := 0; s.Phase == "playing"; i++ {
			if i > 20000 {
				t.Fatal("endless game")
			}
			if _, err := s.step(botAction(&s, *s.Turn, rand.Float64), rand.Float64); err != nil {
				t.Fatal(err)
			}
		}
		if len(s.alive()) != 1 {
			t.Fatalf("want one survivor, got %d", len(s.alive()))
		}
	}
}

func TestTableIsFullAtMaxPlayers(t *testing.T) {
	s := newState()
	for i := range 30 {
		id := string(rune('A' + i))
		if _, err := s.step(Action{Type: "join", ID: id, Name: id}, rand.Float64); err != nil {
			t.Fatalf("player %d: %v", i+1, err)
		}
	}
	if _, err := s.step(Action{Type: "join", ID: "late", Name: "Late"}, rand.Float64); err == nil {
		t.Fatal("one more than maxPlayers got a seat")
	}
}
