package database

import (
	"context"
	"sync"

	"gameserver/games/owe_drahn/models"
	"gameserver/games/owe_drahn/utils"
)

// Memory keeps games and stats until the server stops. It stands in for Firestore in development.
type Memory struct {
	mu    sync.Mutex
	games []models.DBGame
	users map[string]*models.DBUser
}

func NewMemory() *Memory {
	return &Memory{users: make(map[string]*models.DBUser)}
}

func (m *Memory) StoreGame(_ context.Context, game models.DBGame) error {
	m.mu.Lock()
	defer m.mu.Unlock()

	m.games = append(m.games, game)
	for _, player := range game.Players {
		if player.UID != "" {
			user := m.user(player.UID)
			user.Username = player.Username
			user.Stats = MergeStats(user.Stats, utils.ExtractPlayerStats(player.UID, game))
		}
	}
	return nil
}

func (m *Memory) GetUserStats(_ context.Context, uid string) (*models.PlayerStats, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	stats := m.user(uid).Stats
	return &stats, nil
}

func (m *Memory) GetAllGames(context.Context) ([]models.DBGame, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	return append([]models.DBGame(nil), m.games...), nil
}

func (m *Memory) GetUser(_ context.Context, uid string) (*models.DBUser, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	user := *m.user(uid)
	return &user, nil
}

// user returns the stored user and creates it on first use. m.mu must be held.
func (m *Memory) user(uid string) *models.DBUser {
	if _, ok := m.users[uid]; !ok {
		m.users[uid] = &models.DBUser{UID: uid, Stats: utils.DefaultStats()}
	}
	return m.users[uid]
}
