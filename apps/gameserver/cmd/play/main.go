// Command play plays games on a running game server and prints every message.
//
//	go run ./cmd/play -game owedrahn -players 3            play one game to its end
//	go run ./cmd/play -game owedrahn -manual < moves.txt   send your own moves, see playtest.Manual
//
// It exits with 1 if the server rejects a move, drops a player or the game does not end in time.
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"os"
	"strings"
	"time"

	"gameserver/internal/playtest"
)

func main() {
	var o playtest.Options
	flag.StringVar(&o.URL, "url", "ws://localhost:6969/ws", "game server, started with STAGE=development")
	flag.StringVar(&o.Game, "game", "", "game to play: "+strings.Join(playtest.Games(), ", "))
	flag.IntVar(&o.Players, "players", 0, "number of players (default: the minimum of the game)")
	flag.StringVar(&o.Room, "room", "", "room to join, so that a browser can sit at the same table (default: a new room)")
	flag.IntVar(&o.ReconnectAfter, "reconnect-after", 0, "drop and reconnect the first player after this many of its moves")
	flag.IntVar(&o.VanishAfter, "vanish-after", 0, "drop the first player for good after this many of its moves")
	flag.IntVar(&o.LeaveAfter, "leave-after", 0, "let the first player leave after this many of its moves")
	flag.DurationVar(&o.ReactionTime, "reaction-time", 0, "pause before each move, use 2s when a browser plays along")
	manual := flag.Bool("manual", false, "read moves from stdin instead of playing automatically")
	quiet := flag.Bool("quiet", false, "print only the result")
	timeout := flag.Duration("timeout", 2*time.Minute, "how long the game may take, raise it when a browser plays along")
	flag.Parse()

	if err := checkFlags(*manual); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(2)
	}

	if !*quiet {
		o.Print = func(line string) { fmt.Println(line) }
	}
	if err := run(o, *manual, *timeout); err != nil {
		fmt.Fprintln(os.Stderr, "FAILED:", err)
		os.Exit(1)
	}
}

// checkFlags rejects options that -manual would ignore
func checkFlags(manual bool) (err error) {
	flag.Visit(func(f *flag.Flag) {
		switch f.Name {
		case "timeout", "reconnect-after", "vanish-after", "leave-after", "reaction-time":
			if manual {
				err = errors.Join(err, fmt.Errorf("-%s has no effect with -manual, see playtest.Manual for its commands", f.Name))
			}
		}
	})
	return err
}

func run(o playtest.Options, manual bool, timeout time.Duration) error {
	if manual {
		return playtest.Manual(o, os.Stdin)
	}
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	result, err := playtest.Play(ctx, o)
	if err != nil {
		return err
	}
	fmt.Printf("DONE: %s after %d moves in %s\n", result.Outcome, result.Moves, result.Took.Round(time.Millisecond))
	return nil
}
