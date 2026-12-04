package api

import (
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
)

func TestCORSExplicitOrigins(t *testing.T) {
	for _, tc := range []struct {
		config, origin string
		allowed        bool
	}{
		{"http://localhost:5173,http://127.0.0.1:5173", "http://localhost:5173", true},
		{"http://localhost:5173, http://127.0.0.1:5173", "http://127.0.0.1:5173", true},
		{"http://localhost:5173", "http://localhost:5173", true},
		{"http://localhost:5173", "http://localhost:5173.evil.test", false},
		{"http://localhost:5173", "http://localhost:5174", false},
		{"", "http://localhost:5173", false},
		{"http://localhost:5173", "", false},
	} {
		for _, method := range []string{"GET", "OPTIONS"} {
			s := &Server{AllowedOrigin: tc.config}
			w := httptest.NewRecorder()
			c, _ := gin.CreateTestContext(w)
			c.Request = httptest.NewRequest(method, "/api/v1/services", nil)
			c.Request.Header.Set("Origin", tc.origin)
			s.cors(c)
			allowed := w.Header().Get("Access-Control-Allow-Origin")
			if (allowed != "") != tc.allowed || (tc.allowed && allowed != tc.origin) {
				t.Errorf("%s origin %q config %q: allowed=%q", method, tc.origin, tc.config, allowed)
			}
			if tc.allowed && w.Header().Get("Access-Control-Expose-Headers") == "" {
				t.Fatal("pagination headers not exposed")
			}
			if method == "OPTIONS" && w.Code != 204 {
				t.Fatalf("preflight status %d", w.Code)
			}
		}
	}
}
