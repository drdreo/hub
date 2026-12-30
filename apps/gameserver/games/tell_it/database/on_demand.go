package database

import (
	"context"
	"fmt"
	"gameserver/games/tell_it/models"
	"time"

	"github.com/rs/zerolog/log"
)

const (
	retryDelay     = time.Second
	attemptTimeout = 10 * time.Second
)

// OnDemand opens a connection for each operation and closes it afterwards.
//
// The hosted database sleeps when it is idle and refuses connections until it is awake. Connecting at
// server start would make every game depend on it, and an open connection would keep it from sleeping.
type OnDemand struct {
	open       func(ctx context.Context) (Database, error)
	retryDelay time.Duration
}

// NewOnDemand creates a database that calls open when it is needed
func NewOnDemand(open func(ctx context.Context) (Database, error)) *OnDemand {
	return &OnDemand{open: open, retryDelay: retryDelay}
}

// StoreStories waits for the database until ctx ends, then stores the stories
func (d *OnDemand) StoreStories(ctx context.Context, roomName string, stories []models.StoryDTO) error {
	db, err := d.connect(ctx)
	if err != nil {
		return err
	}
	defer db.Close()
	return db.StoreStories(ctx, roomName, stories)
}

// GetStories waits for the database until ctx ends, then retrieves all stories
func (d *OnDemand) GetStories(ctx context.Context) ([]models.DBStory, error) {
	db, err := d.connect(ctx)
	if err != nil {
		return nil, err
	}
	defer db.Close()
	return db.GetStories(ctx)
}

// Close does nothing, because no connection outlives an operation
func (d *OnDemand) Close() error {
	return nil
}

func (d *OnDemand) connect(ctx context.Context) (Database, error) {
	for {
		db, err := d.tryOpen(ctx)
		if err == nil {
			return db, nil
		}
		log.Warn().Err(err).Msg("tell-it database is not available yet")

		select {
		case <-ctx.Done():
			return nil, fmt.Errorf("database did not become available: %w", err)
		case <-time.After(d.retryDelay):
		}
	}
}

func (d *OnDemand) tryOpen(ctx context.Context) (Database, error) {
	ctx, cancel := context.WithTimeout(ctx, attemptTimeout)
	defer cancel()
	return d.open(ctx)
}
