package database

import (
	"context"
	"errors"
	"fmt"
	"gameserver/games/tell_it/models"
	"path/filepath"
	"sync"
	"testing"
	"time"
)

type recordingDB struct {
	DatabaseServiceMock
	stored int
	closed int
}

func (r *recordingDB) StoreStories(_ context.Context, _ string, stories []models.StoryDTO) error {
	r.stored += len(stories)
	return nil
}

func (r *recordingDB) Close() error {
	r.closed++
	return nil
}

func TestOnDemandWaitsForSleepingDatabase(t *testing.T) {
	db := &recordingDB{}
	attempts := 0
	onDemand := NewOnDemand(func(context.Context) (Database, error) {
		attempts++
		if attempts < 3 {
			return nil, errors.New("connection refused")
		}
		return db, nil
	})
	onDemand.retryDelay = time.Millisecond

	if attempts != 0 {
		t.Fatal("connected before the database was needed")
	}
	if err := onDemand.StoreStories(context.Background(), "room", make([]models.StoryDTO, 2)); err != nil {
		t.Fatalf("StoreStories: %v", err)
	}
	if attempts != 3 || db.stored != 2 || db.closed != 1 {
		t.Fatalf("attempts=%d stored=%d closed=%d, want 3, 2, 1", attempts, db.stored, db.closed)
	}
}

func TestOnDemandGivesUpWhenContextEnds(t *testing.T) {
	refused := errors.New("connection refused")
	onDemand := NewOnDemand(func(context.Context) (Database, error) { return nil, refused })
	onDemand.retryDelay = time.Millisecond

	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Millisecond)
	defer cancel()
	if err := onDemand.StoreStories(ctx, "room", nil); !errors.Is(err, refused) {
		t.Fatalf("got %v, want %v", err, refused)
	}
}

func TestOnDemandStoresFromSeveralRoomsAtOnce(t *testing.T) {
	t.Setenv("TELLIT_DATABASE_URL", "file:"+filepath.Join(t.TempDir(), "stories.sqlite")+"?_pragma=busy_timeout(5000)&_busy_timeout=5000")
	onDemand, err := NewDatabaseFactory("production").OnDemand()
	if err != nil {
		t.Fatalf("OnDemand: %v", err)
	}

	const rooms = 8
	var wg sync.WaitGroup
	for i := range rooms {
		wg.Go(func() {
			stories := []models.StoryDTO{{Text: "Once upon a time", Author: fmt.Sprint(i)}}
			if err := onDemand.StoreStories(context.Background(), fmt.Sprint("room", i), stories); err != nil {
				t.Errorf("StoreStories in room %d: %v", i, err)
			}
		})
	}
	wg.Wait()

	stored, err := onDemand.GetStories(context.Background())
	if err != nil || len(stored) != rooms {
		t.Fatalf("got %d stories, error %v, want %d stories", len(stored), err, rooms)
	}
}

func TestOnDemandNeedsDatabaseURLInProduction(t *testing.T) {
	t.Setenv("TELLIT_DATABASE_URL", "")
	if _, err := NewDatabaseFactory("production").OnDemand(); err == nil {
		t.Fatal("expected an error without TELLIT_DATABASE_URL")
	}
}
