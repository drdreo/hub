package tell_it

import (
	"encoding/json"
	"errors"
	"gameserver/games/tell_it/models"
	"slices"
	"time"
)

const (
	noLook  = -1
	maxLook = 31
)

// parseLook reads which person a player wants to be. Strange options must not keep anybody from joining.
func parseLook(options json.RawMessage) int {
	var wish struct {
		Look *int `json:"look"`
	}
	if err := json.Unmarshal(options, &wish); err != nil || wish.Look == nil {
		return noLook
	}
	if *wish.Look < 0 || *wish.Look > maxLook {
		return noLook
	}
	return *wish.Look
}

type User struct {
	ID           string   `json:"id"`
	Name         string   `json:"name"`
	Disconnected bool     `json:"disconnected"`
	AFK          bool     `json:"afk"`
	KickVotes    []string `json:"kickVotes"`
	StoryQueue   []*Story `json:"storyQueue"`
	Look         int      `json:"look"`

	// Only while Disconnected:
	awaySince time.Time
	left      bool // on purpose
}

func NewUser(id, name string) *User {
	return &User{
		ID:           id,
		Name:         name,
		Disconnected: false,
		AFK:          false,
		KickVotes:    make([]string, 0),
		StoryQueue:   make([]*Story, 0),
		Look:         noLook,
	}
}

func (u *User) ToDTO(hasStory bool) models.UserDTO {
	return models.UserDTO{
		ID:            u.ID,
		Name:          u.Name,
		Disconnected:  u.Disconnected,
		AFK:           u.AFK,
		KickVotes:     u.KickVotes,
		QueuedStories: len(u.StoryQueue),
		Look:          u.Look,
		HasStory:      hasStory,
	}
}

func (u *User) EnqueueStory(story *Story) {
	u.StoryQueue = append(u.StoryQueue, story)
}

func (u *User) DequeueStory() (*Story, error) {
	i := u.nextStory()
	if i < 0 {
		return nil, errors.New("no stories in queue")
	}
	story := u.StoryQueue[i]
	u.StoryQueue = slices.Delete(u.StoryQueue, i, i+1)
	return story, nil
}

func (u *User) GetCurrentStory() *Story {
	i := u.nextStory()
	if i < 0 {
		return nil
	}
	return u.StoryQueue[i]
}

// nextStory is the first story in the queue that the player can continue. A story can also wait here for somebody
// else, when there is no other seat or everybody else is gone. Nobody continues their own line.
func (u *User) nextStory() int {
	return slices.IndexFunc(u.StoryQueue, func(story *Story) bool { return story.lastWriter != u })
}

func (u *User) Reset() {
	u.AFK = false
	u.KickVotes = make([]string, 0)
	u.StoryQueue = make([]*Story, 0)
}
