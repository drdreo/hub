// Package safe keeps a panic in one unit of work from ending the whole process.
//
// It can not catch Go's fatal runtime errors (concurrent map access, stack overflow, out of memory).
// Those have to be prevented, which is why room state is only touched inside Room.Run.
package safe

import (
	"errors"
	"fmt"
	"runtime/debug"

	"github.com/getsentry/sentry-go"
	"github.com/rs/zerolog/log"
)

// ErrPanic is returned by Do when fn panicked
var ErrPanic = errors.New("internal error")

// Do runs fn and turns a panic into ErrPanic. where names the work for logs and Sentry.
func Do(where string, fn func() error) (err error) {
	defer func() {
		if r := recover(); r != nil {
			log.Error().Str("where", where).Any("panic", r).Str("stack", string(debug.Stack())).Msg("recovered from panic")
			sentry.WithScope(func(scope *sentry.Scope) {
				scope.SetTag("panic.where", where)
				sentry.CurrentHub().Recover(r)
			})
			err = fmt.Errorf("%w in %s", ErrPanic, where)
		}
	}()
	return fn()
}

// Go runs fn in a goroutine that can not take down the process
func Go(where string, fn func()) {
	go Do(where, func() error {
		fn()
		return nil
	})
}
