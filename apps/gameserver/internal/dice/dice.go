// Package dice rolls the dice of all games, so that tests and local servers can decide the next rolls.
package dice

import (
	"fmt"
	"math/rand"
	"strconv"
	"strings"
	"sync"
)

var (
	mu       sync.Mutex
	scripted []int
)

// Roll returns the next scripted value, or a random one from 1 to 6
func Roll() int {
	mu.Lock()
	defer mu.Unlock()
	if len(scripted) > 0 {
		value := scripted[0]
		scripted = scripted[1:]
		return value
	}
	return rand.Intn(6) + 1
}

// Script sets the next rolls of the whole process, for example "6,6,3". An empty script makes all rolls random again.
func Script(rolls string) error {
	var values []int
	for _, field := range strings.FieldsFunc(rolls, func(r rune) bool { return r == ',' || r == ' ' }) {
		value, err := strconv.Atoi(field)
		if err != nil || value < 1 || value > 6 {
			return fmt.Errorf("dice roll %q is not a number from 1 to 6", field)
		}
		values = append(values, value)
	}
	mu.Lock()
	defer mu.Unlock()
	scripted = values
	return nil
}
