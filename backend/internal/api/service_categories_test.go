package api

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
)

func TestCategoryValidation(t *testing.T) {
	for _, tc := range []struct {
		in   categoryInput
		want bool
	}{
		{categoryInput{Name: "ТО"}, true},
		{categoryInput{Name: "  "}, false},
		{categoryInput{Name: strings.Repeat("я", 81)}, false},
		{categoryInput{Name: "Ремонт", Description: strings.Repeat("я", 501)}, false},
	} {
		if got := categoryValid(tc.in); got != tc.want {
			t.Errorf("category validity: got %v want %v", got, tc.want)
		}
	}
}

func TestCategoryChangesRequireAdmin(t *testing.T) {
	s := &Server{}
	for _, role := range []string{"", "client", "master", "mechanic"} {
		for _, handler := range []gin.HandlerFunc{s.createServiceCategory, s.updateServiceCategory} {
			recorder := httptest.NewRecorder()
			c, _ := gin.CreateTestContext(recorder)
			c.Set("role", role)
			c.Request = httptest.NewRequest(http.MethodPost, "/api/v1/service-categories", nil)
			handler(c)
			if recorder.Code != http.StatusForbidden {
				t.Fatalf("role %q: got %d want 403", role, recorder.Code)
			}
		}
	}
}
