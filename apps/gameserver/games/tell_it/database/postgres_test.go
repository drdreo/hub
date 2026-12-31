package database

import (
	"context"
	"gameserver/games/tell_it/models"
	"os"
	"reflect"
	"slices"
	"testing"
	"time"
)

// Production uses Postgres, which has its own table definition and driver. The other tests use SQLite.
func TestPostgresStoresStories(t *testing.T) {
	url := os.Getenv("TELLIT_TEST_POSTGRES_URL")
	if url == "" {
		if os.Getenv("CI") != "" {
			t.Fatal("CI has to set TELLIT_TEST_POSTGRES_URL")
		}
		t.Skip("TELLIT_TEST_POSTGRES_URL is not set")
	}
	t.Setenv("TELLIT_DATABASE_URL", url)

	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	db, err := NewDatabaseFactory("production").OnDemand()
	if err != nil {
		t.Fatalf("OnDemand: %v", err)
	}
	before, err := db.GetStories(ctx)
	if err != nil {
		t.Fatalf("GetStories: %v", err)
	}

	stories := []models.StoryDTO{
		{Author: "Änne", Text: "It's \"late\". 100% of :all ? $1 texts 🎲"},
		{Author: "Bob", Text: "In a galaxy\nfar away"},
	}
	// The second game finds an existing table
	for range 2 {
		if err := db.StoreStories(ctx, "room", stories); err != nil {
			t.Fatalf("StoreStories: %v", err)
		}
	}

	stored, err := db.GetStories(ctx)
	if err != nil {
		t.Fatalf("GetStories: %v", err)
	}
	var got []models.StoryDTO
	for _, story := range stored[len(before):] {
		if story.ID == nil || story.CreatedAt.IsZero() {
			t.Errorf("story without ID or time: %+v", story)
		}
		got = append(got, models.StoryDTO{Author: story.Author, Text: story.Text})
	}
	if want := slices.Repeat(stories, 2); !reflect.DeepEqual(got, want) {
		t.Errorf("stored %+v, want %+v", got, want)
	}
}
