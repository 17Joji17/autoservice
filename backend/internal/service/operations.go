package service

import (
	"autoservice/backend/internal/repository"
	"context"
	"errors"
	"strings"
	"time"
)

var ErrInvalid = errors.New("invalid operation data")

type Operations struct{ Store repository.Store }

func (s Operations) CreatePart(ctx context.Context, p repository.Part) (repository.Part, error) {
	p.Name = strings.TrimSpace(p.Name)
	p.SKU = strings.TrimSpace(p.SKU)
	if len([]rune(p.Name)) < 2 || len([]rune(p.Name)) > 150 || len([]rune(p.SKU)) < 1 || len([]rune(p.SKU)) > 80 || p.Quantity < 0 || p.Quantity > 1000000000 || p.UnitPrice <= 0 || p.UnitPrice > 1000000000 {
		return p, ErrInvalid
	}
	return s.Store.CreatePart(ctx, p)
}
func (s Operations) AdjustPart(ctx context.Context, id int64, delta int, note string) (repository.Part, error) {
	note = strings.TrimSpace(note)
	if delta == 0 || delta < -1000000 || delta > 1000000 || len([]rune(note)) < 2 || len([]rune(note)) > 500 {
		return repository.Part{}, ErrInvalid
	}
	return s.Store.AdjustPart(ctx, id, delta, note)
}
func (s Operations) Report(ctx context.Context, fromDate, toDate string, zone *time.Location) (repository.Report, error) {
	from, err := time.ParseInLocation("2006-01-02", fromDate, zone)
	if err != nil {
		return repository.Report{}, ErrInvalid
	}
	to, err := time.ParseInLocation("2006-01-02", toDate, zone)
	if err != nil || to.Before(from) {
		return repository.Report{}, ErrInvalid
	}
	return s.Store.Report(ctx, from, to.AddDate(0, 0, 1))
}
