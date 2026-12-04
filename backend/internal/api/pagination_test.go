package api

import (
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
)

func TestPagination(t *testing.T) {
	for _, tc := range []struct {
		query         string
		limit, offset int
		valid         bool
	}{
		{"", 100, 0, true}, {"?limit=1&offset=200", 1, 200, true},
		{"?limit=200", 200, 0, true}, {"?limit=0", 0, 0, false},
		{"?limit=201", 0, 0, false}, {"?offset=-1", 0, 0, false},
		{"?offset=2147483648", 0, 0, false}, {"?limit=abc", 0, 0, false},
		{"?limit=", 0, 0, false}, {"?offset=", 0, 0, false},
		{"?limit=1&limit=2", 0, 0, false},
	} {
		t.Run(tc.query, func(t *testing.T) {
			w := httptest.NewRecorder()
			c, _ := gin.CreateTestContext(w)
			c.Request = httptest.NewRequest("GET", "/orders"+tc.query, nil)
			page, ok := readPagination(c, 100)
			if ok != tc.valid || (ok && (page.Limit != tc.limit || page.Offset != tc.offset)) {
				t.Fatalf("got %+v valid=%v", page, ok)
			}
			if !ok && w.Code != 400 {
				t.Fatalf("got status %d", w.Code)
			}
		})
	}
}
