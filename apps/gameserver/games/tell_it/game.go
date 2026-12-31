package tell_it

import (
	"context"
	"errors"
	"gameserver/games/tell_it/database"
	"gameserver/games/tell_it/models"
	"gameserver/internal/interfaces"
	"gameserver/internal/protocol"
	"gameserver/internal/safe"
	"regexp"
	"strings"
	"sync/atomic"
	"time"

	"github.com/getsentry/sentry-go"
	"github.com/rs/zerolog/log"
)

// storeTimeout leaves a sleeping database enough time to wake up
const storeTimeout = time.Minute

// maxPlayers is how many connected players a room seats. The maxUsers of a client is not enforced: clients send 8,
// but larger groups play as well.
const maxPlayers = 30

// minPlayers have to be connected to start, because nobody can play alone
const minPlayers = 2

// validPlace allows any short key, because only the clients know which places they can draw
var validPlace = regexp.MustCompile(`^[a-z0-9]{0,20}$`)

type GameStatus string

const (
	GameStatusWaiting GameStatus = "waiting"
	GameStatusStarted GameStatus = "started"
	GameStatusEnded   GameStatus = "ended"
)

func (gs GameStatus) String() string {
	return string(gs)
}

type Game struct {
	dbService database.Database
	AwayTime  time.Duration // see awayTime
}

type GameState struct {
	Ctx          context.Context
	RoomName     string            `json:"roomName"`
	Users        map[string]*User  `json:"users"`
	UserOrder    []string          `json:"userOrder"`
	Started      bool              `json:"started"`
	StartTime    time.Time         `json:"startTime"`
	GameStatus   GameStatus        `json:"gameStatus"`
	Stories      []*Story          `json:"stories"`
	FinishVotes  map[string]bool   `json:"finishVotes"`
	RestartVotes map[string]bool   `json:"restartVotes"`
	Config       models.RoomConfig `json:"config"`
	Place        string            `json:"place"` // where the players sit, empty if nobody chose. Stays for the next round.

	running atomic.Bool // see Running
}

// Running reports if players write right now. The room list asks for it, also outside of the events of the room.
func (s *GameState) Running() bool { return s.running.Load() }

// AddUser gives a player a seat. Whoever left and joins again over the same connection gets their old one back.
func (g *Game) AddUser(clientId string, name string, state *GameState) {
	if user := state.Users[clientId]; user != nil {
		user.Name = name
		user.Disconnected = false
		return
	}
	state.Users[clientId] = NewUser(clientId, name)
	state.UserOrder = append(state.UserOrder, clientId)
}

func (g *Game) GetUser(clientId string, state *GameState) *User {
	return state.Users[clientId]
}

func (g *Game) RemoveUser(clientID string, state *GameState) {
	user, exists := state.Users[clientID]
	if !exists {
		return
	}

	userName := user.Name
	delete(state.Users, clientID)

	for i, id := range state.UserOrder {
		if id == clientID {
			state.UserOrder = append(state.UserOrder[:i], state.UserOrder[i+1:]...)
			break
		}
	}

	log.Info().Str("user", userName).Str("room", state.RoomName).Msg("User removed from room")
}

// countActiveUsers returns the number of users who are not disconnected
func (g *Game) countActiveUsers(state *GameState) int {
	count := 0
	for _, user := range state.Users {
		if !user.Disconnected {
			count++
		}
	}
	return count
}

// presentVoters returns the players whose vote counts. Players who are gone keep their vote for when they return.
func (g *Game) presentVoters(votes map[string]bool, state *GameState) []string {
	voters := make([]string, 0, len(votes))
	for _, id := range state.UserOrder {
		if user, ok := state.Users[id]; ok && votes[id] && !user.Disconnected {
			voters = append(voters, id)
		}
	}
	return voters
}

// everyoneVoted reports if all players who are still here voted
func (g *Game) everyoneVoted(votes map[string]bool, state *GameState) bool {
	active := g.countActiveUsers(state)
	return active > 0 && len(g.presentVoters(votes, state)) == active
}

func (g *Game) sendVotes(msgType string, votes map[string]bool, state *GameState, room interfaces.Room) {
	room.Broadcast(protocol.NewSuccessResponse(msgType, interfaces.M{"votes": g.presentVoters(votes, state)}))
}

// recountVotes shows the running vote again after a player left or returned, and acts if everyone here voted
func (g *Game) recountVotes(state *GameState, room interfaces.Room) {
	switch {
	case state.GameStatus == GameStatusStarted && len(state.FinishVotes) > 0:
		g.sendVotes("finish_vote_update", state.FinishVotes, state, room)
		if g.everyoneVoted(state.FinishVotes, state) {
			g.EndGame(state, room)
		}
	case state.GameStatus == GameStatusEnded && len(state.RestartVotes) > 0:
		g.sendVotes("restart_vote_update", state.RestartVotes, state, room)
		if g.everyoneVoted(state.RestartVotes, state) {
			g.RestartGame(state, room)
		}
	}
}

// ReconnectUser handles reconnecting a user with a new client ID
// This patches all references to the old ID throughout the game state
func (g *Game) ReconnectUser(oldClientID, newClientID string, state *GameState) error {
	// Find the old user
	oldUser, ok := state.Users[oldClientID]
	if !ok {
		return errors.New("user not found")
	}

	// Update the user's ID and disconnected state
	oldUser.ID = newClientID
	oldUser.Disconnected = false

	// Move user to new ID in Users map
	delete(state.Users, oldClientID)
	state.Users[newClientID] = oldUser

	// Update UserOrder
	for i, uid := range state.UserOrder {
		if uid == oldClientID {
			state.UserOrder[i] = newClientID
			break
		}
	}

	// Update FinishVotes
	if voted, ok := state.FinishVotes[oldClientID]; ok {
		delete(state.FinishVotes, oldClientID)
		state.FinishVotes[newClientID] = voted
	}

	// Update RestartVotes
	if voted, ok := state.RestartVotes[oldClientID]; ok {
		delete(state.RestartVotes, oldClientID)
		state.RestartVotes[newClientID] = voted
	}

	// Update KickVotes for all users
	for _, user := range state.Users {
		for i, voterID := range user.KickVotes {
			if voterID == oldClientID {
				user.KickVotes[i] = newClientID
			}
		}
	}

	// Update Story owner
	for _, story := range state.Stories {
		if story.OwnerID == oldClientID {
			story.OwnerID = newClientID
			break
		}
	}

	log.Info().
		Str("user", oldUser.Name).
		Str("oldID", oldClientID).
		Str("newID", newClientID).
		Msg("User reconnected with new ID")

	return nil
}

func (g *Game) StartGame(state *GameState) {
	state.Started = true
	state.GameStatus = GameStatusStarted
	state.running.Store(true)
	state.StartTime = time.Now()
	state.FinishVotes = make(map[string]bool)
	state.RestartVotes = make(map[string]bool)
	log.Info().Str("room", state.RoomName).Msg("Game started")
}

func (g *Game) GetStories(state *GameState) []models.StoryDTO {
	stories := make([]models.StoryDTO, 0, len(state.Stories))
	for _, story := range state.Stories {
		stories = append(stories, *story.ToDTO(true))
	}
	return stories
}

func (g *Game) SubmitText(userID string, text string, state *GameState, room interfaces.Room) error {
	user := state.Users[userID]
	if user == nil {
		return errors.New("user not found")
	}

	if strings.TrimSpace(text) == "" {
		return errors.New("text is empty")
	}

	var story *Story

	// Check if this user already owns a story
	if g.isUserStoryOwner(userID, state) {
		// Try to dequeue the user's current story
		var err error
		story, err = user.DequeueStory()
		if err != nil {
			return errors.New("can't wait - no story to continue")
		}
	} else {
		// Create a new story
		story = NewStory(userID, user.Name)
		state.Stories = append(state.Stories, story)
	}

	story.AddText(text, user)
	g.nextReader(story, state).EnqueueStory(story)

	room.SetState(state)

	// Send story updates to all users who are story owners and have a queued story
	g.SendStoryUpdatesToOwners(state, room)
	g.SendUsersUpdate(state, room)

	return nil
}

// isUserStoryOwner checks if a user has created at least one story (submitted at least once)
func (g *Game) isUserStoryOwner(userID string, state *GameState) bool {
	for _, s := range state.Stories {
		if s.OwnerID == userID {
			return true
		}
	}
	return false
}

// SendStoryUpdatesToOwners sends story updates to all users who are story owners and have a queued story
// This prevents first-round stories from appearing before users submit their initial text,
// while ensuring all story owners with queued work are notified
func (g *Game) SendStoryUpdatesToOwners(state *GameState, room interfaces.Room) {
	// Iterate through all users in the room
	for _, userID := range state.UserOrder {
		g.SendStoryUpdate(userID, state, room)
	}
}

func (g *Game) SendStoryUpdate(userID string, state *GameState, room interfaces.Room) {
	user := state.Users[userID]
	if user == nil {
		return
	}

	log.Debug().Msg("send story update user exists")

	// Don't send story updates to users who haven't submitted yet
	if !g.isUserStoryOwner(userID, state) {
		log.Debug().Str("userId ", userID).Any("stories", state.Stories).Msg("send story update user is no owner")
		return
	}

	// intenionally a pointer, so that we can send an story_update with nil as well
	// to reset the story data on the client
	var storyData *models.StoryDTO

	story := user.GetCurrentStory()
	log.Debug().Any("story", story).Msg("sending story update")

	if story != nil {
		storyData = story.ToDTO(false)
	}

	msg := protocol.NewSuccessResponse("story_update", storyData)
	room.SendTo(msg, userID)
}

func (g *Game) SendUsersUpdate(state *GameState, room interfaces.Room) {
	users := make([]models.UserDTO, 0, len(state.UserOrder))
	for _, uid := range state.UserOrder {
		if user, ok := state.Users[uid]; ok {
			users = append(users, user.ToDTO(g.isUserStoryOwner(uid, state)))
		}
	}

	msg := protocol.NewSuccessResponse("users_update", interfaces.M{"users": users})
	room.Broadcast(msg)
}

// SetPlace chooses where the players sit. Nobody can move the others once the game runs.
func (g *Game) SetPlace(userID, place string, state *GameState, room interfaces.Room) error {
	if state.Users[userID] == nil {
		return errors.New("user not found")
	}
	if state.GameStatus != GameStatusWaiting {
		return errors.New("the game has already started")
	}
	if !validPlace.MatchString(place) {
		return errors.New("place is invalid")
	}

	state.Place = place
	room.SetState(state)
	room.Broadcast(placeUpdate(state))
	return nil
}

func placeUpdate(state *GameState) *protocol.Response {
	return protocol.NewSuccessResponse("place_update", interfaces.M{"place": state.Place})
}

func (g *Game) VoteFinish(userID string, state *GameState, room interfaces.Room) {
	user := state.Users[userID]
	if user == nil {
		log.Error().Str("userID", userID).Msg("User not found for finish vote")
		return
	}

	log.Info().Str("user", user.Name).Msg("User voted to finish the game")

	// Toggle vote
	if state.FinishVotes[user.ID] {
		delete(state.FinishVotes, user.ID)
	} else {
		state.FinishVotes[user.ID] = true
	}

	room.SetState(state)
	g.sendVotes("finish_vote_update", state.FinishVotes, state, room)

	if g.everyoneVoted(state.FinishVotes, state) {
		g.EndGame(state, room)
	}
}

func (g *Game) VoteRestart(userID string, state *GameState, room interfaces.Room) {
	user := state.Users[userID]
	if user == nil {
		log.Error().Str("userID", userID).Msg("User not found for restart vote")
		return
	}

	log.Info().Str("user", user.Name).Msg("User voted to restart the game")

	// Toggle vote
	if state.RestartVotes[user.ID] {
		delete(state.RestartVotes, user.ID)
	} else {
		state.RestartVotes[user.ID] = true
	}

	room.SetState(state)
	g.sendVotes("restart_vote_update", state.RestartVotes, state, room)

	if g.everyoneVoted(state.RestartVotes, state) {
		g.RestartGame(state, room)
	}
}

func (g *Game) EndGame(state *GameState, room interfaces.Room) {
	state.GameStatus = GameStatusEnded
	state.running.Store(false)
	room.SetState(state)

	log.Info().Str("room", state.RoomName).Msg("Game ended")

	stories := g.GetStories(state)
	msg := protocol.NewSuccessResponse("final_stories", interfaces.M{
		"stories": stories,
	})
	room.Broadcast(msg)

	msg = protocol.NewSuccessResponse("game_status", interfaces.M{
		"status": state.GameStatus.String(),
	})
	room.Broadcast(msg)

	if g.dbService == nil {
		log.Warn().Str("room", state.RoomName).Msg("dbService is nil; stories not persisted")
		return
	}

	// The database may need to wake up first, so the room does not wait for it
	roomName := state.RoomName
	safe.Go("store tell-it stories", func() {
		ctx, cancel := context.WithTimeout(context.Background(), storeTimeout)
		defer cancel()
		if err := g.dbService.StoreStories(ctx, roomName, stories); err != nil {
			log.Error().Err(err).Str("room", roomName).Msg("Failed to persist stories")
			sentry.CaptureException(err)
		}
	})
}

func (g *Game) RestartGame(state *GameState, room interfaces.Room) {
	state.Started = false
	state.GameStatus = GameStatusWaiting
	state.running.Store(false)
	state.Stories = make([]*Story, 0)
	state.FinishVotes = make(map[string]bool)
	state.RestartVotes = make(map[string]bool)

	for _, user := range state.Users {
		user.Reset()
	}

	room.SetState(state)

	g.SendUsersUpdate(state, room)

	msg := protocol.NewSuccessResponse("game_status", interfaces.M{
		"status": state.GameStatus.String(),
	})
	room.Broadcast(msg)

	// No story, in the same shape as SendStoryUpdate sends it
	room.Broadcast(protocol.NewSuccessResponse("story_update", (*models.StoryDTO)(nil)))

	g.sendVotes("finish_vote_update", state.FinishVotes, state, room)
	g.sendVotes("restart_vote_update", state.RestartVotes, state, room)

	log.Info().Str("room", state.RoomName).Msg("Game restarted")
}
