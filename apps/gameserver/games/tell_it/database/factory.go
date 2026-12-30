package database

import (
	"context"
	"errors"
	"gameserver/internal/database/sql"
	"gameserver/internal/interfaces"
	"github.com/rs/zerolog/log"
	"os"
)

// Factory creates and initializes database services
type Factory struct {
	env interfaces.Environment
}

// NewDatabaseFactory creates a new database factory
func NewDatabaseFactory(env interfaces.Environment) *Factory {
	return &Factory{
		env: env,
	}
}

// OnDemand returns a database that connects only while stories are stored or read
func (f *Factory) OnDemand() (*OnDemand, error) {
	if _, err := f.databaseURL(); err != nil {
		return nil, err
	}
	return NewOnDemand(func(ctx context.Context) (Database, error) {
		service, err := f.CreateDatabaseService(ctx)
		if err != nil {
			return nil, err
		}
		return service, nil
	}), nil
}

func (f *Factory) databaseURL() (string, error) {
	if dbURL := os.Getenv("TELLIT_DATABASE_URL"); dbURL != "" {
		return dbURL, nil
	}
	// Default to SQLite in development
	if f.env == interfaces.Development {
		return "file:./db.sqlite?cache=shared&mode=rwc", nil
	}
	return "", errors.New("TELLIT_DATABASE_URL environment variable not set")
}

// CreateDatabaseService creates and initializes a new database service
func (f *Factory) CreateDatabaseService(ctx context.Context) (*DatabaseService, error) {
	dbURL, err := f.databaseURL()
	if err != nil {
		return nil, err
	}

	// Create SQL client
	opts := sql.WithAllowedTables([]string{"stories"})
	db, err := sql.New(ctx, dbURL, opts)
	if err != nil {
		return nil, err
	}

	// Initialize database schema
	if err := f.initializeSchema(ctx, db); err != nil {
		db.Close()
		return nil, err
	}

	log.Info().Str("driver", db.Driver()).Msg("SQL database client initialized for tell-it")
	return NewDatabaseService(db), nil
}

// initializeSchema creates the necessary tables if they don't exist
func (f *Factory) initializeSchema(ctx context.Context, db sql.Database) error {
	// Create stories table
	var createStoriesTable string
	if db.Driver() == "postgres" {
		createStoriesTable = `
			CREATE TABLE IF NOT EXISTS stories (
				id SERIAL PRIMARY KEY,
				text TEXT NOT NULL,
				author TEXT NOT NULL,
				created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
				updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
			);
		`
	} else {
		createStoriesTable = `
			CREATE TABLE IF NOT EXISTS stories (
				id INTEGER PRIMARY KEY AUTOINCREMENT,
				text TEXT NOT NULL,
				author TEXT NOT NULL,
				created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
				updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
			);
		`
	}

	if err := db.Exec(ctx, createStoriesTable); err != nil {
		return err
	}

	return nil
}
