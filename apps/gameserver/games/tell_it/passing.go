package tell_it

import (
	"slices"
	"time"

	"gameserver/internal/interfaces"

	"github.com/rs/zerolog/log"
)

// awayTime is how long stories wait for a player who lost the connection. Phones often lose it for a moment.
const awayTime = 30 * time.Second

// nextReader returns who gets a story: the first player who is here after the one who wrote its last line.
// If there is nobody else to continue, the story waits at the seat of a player who is gone, and passOn moves it later.
func (g *Game) nextReader(story *Story, state *GameState) *User {
	last := slices.IndexFunc(state.UserOrder, func(id string) bool { return state.Users[id] == story.lastWriter })
	somebodyElse := g.countActiveUsers(state) > 1
	var next *User
	for i := range state.UserOrder { // ends with the last writer, or starts at the first seat if they were kicked
		next = state.Users[state.UserOrder[(last+1+i)%len(state.UserOrder)]]
		if next.Disconnected != somebodyElse {
			break
		}
	}
	return next
}

// passOn moves the stories that wait for nothing: those of players who are gone for too long, and those that wait
// at the seat of their last writer. It does nothing until two players are here, so that nobody plays alone.
// Call it whenever a player goes or comes, and tell the players if it moved any.
func (g *Game) passOn(state *GameState) (moved bool) {
	if state.GameStatus != GameStatusStarted || g.countActiveUsers(state) < 2 {
		return false
	}

	var stories []*Story
	for _, id := range state.UserOrder {
		user := state.Users[id]
		gone := user.Disconnected && (user.left || time.Since(user.awaySince) >= g.AwayTime)
		user.StoryQueue = slices.DeleteFunc(user.StoryQueue, func(story *Story) bool {
			if !gone && story.lastWriter != user {
				return false
			}
			stories = append(stories, story)
			return true
		})
	}
	return g.handOut(stories, state)
}

func (g *Game) handOut(stories []*Story, state *GameState) (moved bool) {
	for _, story := range stories {
		if next := g.nextReader(story, state); next != nil {
			next.EnqueueStory(story)
		}
	}
	if len(stories) > 0 {
		log.Info().Str("room", state.RoomName).Int("stories", len(stories)).Msg("Passed on waiting stories")
	}
	return len(stories) > 0
}

// passOnAfterAwayTime passes on what waits for players who are still gone by then. A timer from an earlier absence of
// the same player finds nothing to do.
func (g *Game) passOnAfterAwayTime(state *GameState, room interfaces.Room) {
	room.After(g.AwayTime, func() {
		if g.passOn(state) {
			room.SetState(state)
			g.SendStoryUpdatesToOwners(state, room)
			g.SendUsersUpdate(state, room)
		}
	})
}
