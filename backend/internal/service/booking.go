package service

import (
	"autoservice/backend/internal/repository"
	"context"
	"errors"
)

var ErrBookingLocked = errors.New("booking is cancelled or its order has started")

func (s Operations) CancelBooking(ctx context.Context, id, owner int64) error {
	return s.Store.CancelBooking(ctx, id, owner, func(state repository.BookingState) error {
		if state.Status == "cancelled" || (state.OrderStatus != "" && state.OrderStatus != "created") {
			return ErrBookingLocked
		}
		return nil
	})
}
