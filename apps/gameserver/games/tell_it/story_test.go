package tell_it

import (
	"fmt"
	"testing"
)

func TestNewStory(t *testing.T) {
	story := NewStory("user1", "Alice")

	if story.OwnerID != "user1" {
		t.Errorf("Expected OwnerID to be 'user1', got '%s'", story.OwnerID)
	}

	if len(story.Texts) != 0 {
		t.Errorf("Expected empty Texts array, got length %d", len(story.Texts))
	}
}

func TestStory_AddText(t *testing.T) {
	story := NewStory("user1", "Alice")
	story.AddText("Once upon a time", &User{})
	story.AddText("there was a brave knight", &User{})

	if len(story.Texts) != 2 {
		t.Errorf("Expected 2 texts, got %d", len(story.Texts))
	}

	if story.Texts[0] != "Once upon a time" {
		t.Errorf("Expected first text to be 'Once upon a time', got '%s'", story.Texts[0])
	}
}

func TestStory_GetLatestText(t *testing.T) {
	story := NewStory("user1", "Alice")

	// Test empty story
	if story.GetLatestText() != "" {
		t.Errorf("Expected empty string for empty story, got '%s'", story.GetLatestText())
	}

	story.AddText("First text", &User{})
	story.AddText("Second text", &User{})

	if story.GetLatestText() != "Second text" {
		t.Errorf("Expected 'Second text', got '%s'", story.GetLatestText())
	}
}

func TestStory_Serialize(t *testing.T) {
	story := NewStory("user1", "Alice")
	story.AddText("Once upon a time", &User{})
	story.AddText("there was a brave knight", &User{})
	story.AddText("who fought a dragon", &User{})

	expected := "Once upon a time. there was a brave knight. who fought a dragon"
	result := story.Serialize()

	if result != expected {
		t.Errorf("Expected '%s', got '%s'", expected, result)
	}
}

func TestStory_Stats(t *testing.T) {
	story := NewStory("user1", "Alice")
	story.AddText("Once upon a time", &User{})
	story.AddText("there was a brave knight", &User{})
	story.AddText("who fought a dragon", &User{})

	expectedTurns := 3
	expectedWords := 13
	expectedReadingTime := 3.9
	stats := story.GetStats()

	if stats.Turns != expectedTurns {
		t.Errorf("Expected %d turns, got %d", expectedTurns, stats.Turns)
	}

	if stats.Words != expectedWords {
		t.Errorf("Expected %d words, got %d", expectedWords, stats.Words)
	}

	if fmt.Sprintf("%.1f", stats.AvgReadingTime) != fmt.Sprintf("%.1f", expectedReadingTime) {
		t.Errorf("Expected %f avg reading time, got %f", expectedReadingTime, stats.AvgReadingTime)
	}
}
