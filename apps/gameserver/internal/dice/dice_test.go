package dice

import "testing"

func TestScript(t *testing.T) {
	t.Cleanup(func() { Script("") })
	if err := Script("6, 6,3"); err != nil {
		t.Fatal(err)
	}
	for i, want := range []int{6, 6, 3} {
		if got := Roll(); got != want {
			t.Errorf("roll %d: got %d, want %d", i, got, want)
		}
	}
	for range 100 {
		if got := Roll(); got < 1 || got > 6 {
			t.Fatalf("random roll %d is not from 1 to 6", got)
		}
	}
	for _, invalid := range []string{"0", "7", "six"} {
		if Script(invalid) == nil {
			t.Errorf("script %q should be rejected", invalid)
		}
	}
}
