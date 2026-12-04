package api

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"strconv"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/service/s3"
	"github.com/gin-gonic/gin"
	"golang.org/x/crypto/bcrypt"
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
	_, err = s.DB.Exec(context.Background(), `INSERT INTO users(name,email,phone,password_hash,role) VALUES('Администратор','browser-admin@test.local','+79991234567',$1,'admin'),('Механик','browser-mechanic@test.local','+79991234568',$1,'mechanic'),('Руководитель','browser-manager@test.local','+79991234569',$1,'manager'),('Мастер','browser-master@test.local','+79991234560',$1,'master')`, string(hash))
	if err != nil {
		t.Fatal(err)
	}
	_, err = s.DB.Exec(context.Background(), `INSERT INTO services(name,description,price_cents,duration_minutes,category_id) VALUES('Диагностика браузер','Полная диагностика',250000,60,1)`)
	if err != nil {
		t.Fatal(err)
	}
	// An in-memory S3 transport exercises real upload/download handlers without
	// touching the user's MinIO bucket. This fixture is compiled only in tests.
	var storageFailure atomic.Bool
	var objectLock sync.Mutex
	objects := map[string][]byte{}
	store := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if storageFailure.Load() {
			http.Error(w, "test storage failure", http.StatusServiceUnavailable)
			return
		}
		objectLock.Lock()
		defer objectLock.Unlock()
		switch r.Method {
		case http.MethodPut:
			data, err := io.ReadAll(r.Body)
			if err != nil {
				http.Error(w, err.Error(), 400)
				return
			}
			objects[r.URL.Path] = data
			w.WriteHeader(200)
		case http.MethodGet:
			data, ok := objects[r.URL.Path]
			if !ok {
				http.NotFound(w, r)
				return
			}
			w.Header().Set("Content-Length", strconv.Itoa(len(data)))
			_, _ = w.Write(data)
		case http.MethodDelete:
			delete(objects, r.URL.Path)
			w.WriteHeader(204)
		default:
			w.WriteHeader(405)
		}
	}))
	defer store.Close()
	s.S3 = s3.New(s3.Options{Region: "us-east-1", BaseEndpoint: aws.String(store.URL), UsePathStyle: true, Credentials: credentialsProvider(), RetryMaxAttempts: 1})
	s.Bucket = "playwright-only"
	router := s.Router()
	router.POST("/__test/storage-failure", func(c *gin.Context) {
		var in struct {
			Enabled bool `json:"enabled"`
		}
		if err := c.ShouldBindJSON(&in); err != nil {
			c.Status(400)
			return
		}
		storageFailure.Store(in.Enabled)
		c.Status(204)
	})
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
