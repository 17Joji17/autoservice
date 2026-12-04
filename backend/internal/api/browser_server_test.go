package api

import (
	"context"
	"github.com/gin-gonic/gin"
	"golang.org/x/crypto/bcrypt"
	"net/http"
	"os"
	"testing"
	"time"
)

// Playwright starts this explicitly. Normal go test runs never start a server.
// All browser data lives in regressionServer's isolated temporary schema.
func TestBrowserServer(t *testing.T) {
	addr := os.Getenv("AUTOSERVICE_BROWSER_ADDR")
	if addr == "" {
		t.Skip("browser test fixture is disabled")
	}
	s, _ := regressionServer(t)
	hash, err := bcrypt.GenerateFromPassword([]byte("browserpass123"), bcrypt.DefaultCost)
	if err != nil {
		t.Fatal(err)
	}
	s.AllowedOrigin = "http://127.0.0.1:5180"
	_, err = s.DB.Exec(context.Background(), `INSERT INTO users(name,email,phone,password_hash,role) VALUES('Администратор','browser-admin@test.local','+79991234567',$1,'admin'),('Механик','browser-mechanic@test.local','+79991234568',$1,'mechanic'),('Руководитель','browser-manager@test.local','+79991234569',$1,'manager')`, string(hash))
	if err != nil {
		t.Fatal(err)
	}
	_, err = s.DB.Exec(context.Background(), `INSERT INTO services(name,description,price_cents,duration_minutes,category_id) VALUES('Диагностика браузер','Полная диагностика',250000,60,1)`)
	if err != nil {
		t.Fatal(err)
	}
	router := s.Router()
	server := &http.Server{Addr: addr, Handler: router, ReadHeaderTimeout: 5 * time.Second}
	router.POST("/__test/shutdown", func(c *gin.Context) {
		c.Status(204)
		go func() {
			ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
			defer cancel()
			_ = server.Shutdown(ctx)
		}()
	})
	if err = server.ListenAndServe(); err != nil && err != http.ErrServerClosed {
		t.Fatal(err)
	}
}
