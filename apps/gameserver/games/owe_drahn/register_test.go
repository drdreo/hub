package owe_drahn

import (
	"os"
	"path/filepath"
	"testing"

	"gameserver/games/owe_drahn/database"
	"gameserver/internal/game"
	"gameserver/internal/interfaces"
)

// Only a development server without credentials may keep games in memory.
func TestRegisterGameWithoutFirestore(t *testing.T) {
	tests := []struct {
		name        string
		stage       interfaces.Environment
		credentials string // content of service-account.json, empty for no file
		inMemory    bool
	}{
		{"development without credentials", interfaces.Development, "", true},
		{"development with broken credentials", interfaces.Development, "not JSON", false},
		{"production without credentials", interfaces.Production, "", false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Setenv("GCS_CREDENTIALS", "")
			dir := t.TempDir()
			if tt.credentials != "" {
				if err := os.WriteFile(filepath.Join(dir, "service-account.json"), []byte(tt.credentials), 0o600); err != nil {
					t.Fatal(err)
				}
			}

			registry := game.NewRegistry()
			err := RegisterGame(t.Context(), registry, GameConfig{Stage: tt.stage, CredentialsDir: dir})
			if !tt.inMemory {
				if err == nil || registry.HasGame("owedrahn") {
					t.Fatalf("expected an error and no game, got error %v and games %v", err, registry.ListGames())
				}
				return
			}
			if err != nil {
				t.Fatal(err)
			}
			g, err := registry.GetGame("owedrahn")
			if err != nil {
				t.Fatal(err)
			}
			if _, ok := g.(*Game).dbService.(*database.Memory); !ok {
				t.Errorf("expected games in memory, got %T", g.(*Game).dbService)
			}
		})
	}
}
