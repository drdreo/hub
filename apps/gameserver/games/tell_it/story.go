package tell_it

import (
	"gameserver/games/tell_it/models"
	"slices"
	"strings"
)

type Story struct {
	ID      string   `json:"id"`
	OwnerID string   `json:"ownerId"`
	Author  string   `json:"author"` // name of the owner, also when they were kicked
	Texts   []string `json:"texts"`
	// writers has the writer of each text. Lines are anonymous: keep it unexported, so that no message or log line
	// can contain it.
	writers    []writer
	lastWriter *User // decides who gets the story next. As secret as writers.
}

// writer is who wrote a text, with the ID and name of that moment
type writer struct {
	id, name string
}

func NewStory(ownerID, author string) *Story {
	return &Story{
		OwnerID: ownerID,
		Author:  author,
		Texts:   make([]string, 0),
	}
}

func (s *Story) AddText(text string, by *User) {
	s.Texts = append(s.Texts, text)
	s.writers = append(s.writers, writer{id: by.ID, name: by.Name})
	s.lastWriter = by
}

func (s *Story) GetLatestText() string {
	if len(s.Texts) == 0 {
		return ""
	}
	return s.Texts[len(s.Texts)-1]
}

func (s *Story) Serialize() string {
	return strings.Join(s.Texts, ". ")
}

func (s *Story) GetStats() models.StoryStats {
	words := 0
	for _, text := range s.Texts {
		words += len(strings.Fields(text))
	}

	return models.StoryStats{
		Turns:          len(s.Texts),
		Words:          words,
		AvgReadingTime: calculateWordsPerSecond(words),
	}
}

func (s *Story) ToDTO(includeAll bool) *models.StoryDTO {
	dto := &models.StoryDTO{
		Text:     s.GetLatestText(),
		Author:   s.Author,
		AuthorID: s.OwnerID,
		Stats:    s.GetStats(),
	}
	if includeAll {
		dto.Text = s.Serialize()
		dto.Lines = slices.Clone(s.Texts)
	}
	return dto
}

func calculateWordsPerSecond(words int) float64 {
	wpm := float64(words) / 200
	return wpm * 60
}
