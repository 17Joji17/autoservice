package service

import (
	"autoservice/backend/internal/repository"
	"context"
	"github.com/stretchr/testify/require"
	"strings"
	"testing"
)

func TestInventoryValidationBeforeStorage(t *testing.T) {
	service := Operations{}
	for _, part := range []repository.Part{
		{Name: "Фильтр", SKU: "F-1", Quantity: -1, UnitPrice: 100},
		{Name: strings.Repeat("Я", 151), SKU: "F-1", Quantity: 1, UnitPrice: 100},
		{Name: "Фильтр", SKU: "", Quantity: 1, UnitPrice: 100},
		{Name: "Фильтр", SKU: "F-1", Quantity: 1, UnitPrice: 0},
	} {
		_, err := service.CreatePart(context.Background(), part)
		require.ErrorIs(t, err, ErrInvalid)
	}
	for _, delta := range []int{0, -1000001, 1000001} {
		_, err := service.AdjustPart(context.Background(), 1, delta, "Поставка")
		require.ErrorIs(t, err, ErrInvalid)
	}
}
