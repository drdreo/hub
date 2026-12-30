package room

import (
	"testing"
	"testing/synctest"
	"time"

	"gameserver/internal/client"
)

func TestHowLongAnEmptyRoomStaysOpen(t *testing.T) {
	for _, tt := range []struct {
		name      string
		set       time.Duration
		staysOpen time.Duration
	}{
		{"usual", 0, 30 * time.Second},
		{"longer", 5 * time.Minute, 5 * time.Minute},
	} {
		t.Run(tt.name, func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				r := NewRoom(nil, "test", nil)
				r.KeepWhenEmpty(tt.set)
				c := client.NewClientMock("a")
				if err := r.Join(c); err != nil {
					t.Fatal(err)
				}
				r.Leave(c)
				time.Sleep(tt.staysOpen - time.Second)
				if r.IsClosed() {
					t.Fatal("closed too early")
				}
				time.Sleep(2 * time.Second)
				if !r.IsClosed() {
					t.Fatal("still open")
				}
			})
		})
	}
}
