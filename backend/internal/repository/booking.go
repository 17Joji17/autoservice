package repository

import "context"

type BookingState struct {
	Status      string
	OrderStatus string
}

// The service owns the cancellation policy; the repository owns locks and atomic writes.
func (s Store) CancelBooking(ctx context.Context, id, owner int64, check func(BookingState) error) error {
	tx, err := s.DB.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	var state BookingState
	if err = tx.QueryRow(ctx, "SELECT status FROM appointments WHERE id=$1 AND client_id=$2 FOR UPDATE", id, owner).Scan(&state.Status); err != nil {
		return err
	}
	rows, err := tx.Query(ctx, "SELECT status FROM orders WHERE appointment_id=$1 FOR UPDATE", id)
	if err != nil {
		return err
	}
	if rows.Next() {
		err = rows.Scan(&state.OrderStatus)
	}
	if err == nil {
		err = rows.Err()
	}
	rows.Close()
	if err != nil {
		return err
	}
	if err = check(state); err != nil {
		return err
	}
	if _, err = tx.Exec(ctx, "UPDATE appointments SET status='cancelled' WHERE id=$1", id); err != nil {
		return err
	}
	if _, err = tx.Exec(ctx, "UPDATE orders SET status='cancelled',updated_at=now() WHERE appointment_id=$1", id); err != nil {
		return err
	}
	return tx.Commit(ctx)
}
