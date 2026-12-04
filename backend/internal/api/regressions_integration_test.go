package api

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type queryCounter struct{ count atomic.Int64 }

func (q *queryCounter) TraceQueryStart(ctx context.Context, _ *pgx.Conn, _ pgx.TraceQueryStartData) context.Context {
	q.count.Add(1)
	return ctx
}
func (*queryCounter) TraceQueryEnd(context.Context, *pgx.Conn, pgx.TraceQueryEndData) {}

// Every run owns a new schema; existing application tables and rows are untouched.
func regressionServer(t *testing.T) (*Server, *queryCounter) {
	t.Helper()
	dsn := os.Getenv("AUTOSERVICE_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set AUTOSERVICE_TEST_DATABASE_URL to run PostgreSQL integration tests")
	}
	ctx := context.Background()
	admin, err := pgx.Connect(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	random := make([]byte, 8)
	if _, err = rand.Read(random); err != nil {
		t.Fatal(err)
	}
	schema := pgx.Identifier{"autoservice_test_" + hex.EncodeToString(random)}.Sanitize()
	if _, err = admin.Exec(ctx, "CREATE SCHEMA "+schema); err != nil {
		admin.Close(ctx)
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if _, err := admin.Exec(ctx, "DROP SCHEMA "+schema+" CASCADE"); err != nil {
			t.Error(err)
		}
		admin.Close(ctx)
	})
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	cfg.ConnConfig.RuntimeParams["search_path"] = schema + ",public"
	counter := &queryCounter{}
	cfg.ConnConfig.Tracer = counter
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	files, err := filepath.Glob("../../migrations/*.up.sql")
	if err != nil || len(files) == 0 {
		t.Fatalf("migration files: %v", err)
	}
	for _, file := range files {
		data, err := os.ReadFile(file)
		if err != nil {
			t.Fatal(err)
		}
		if _, err = pool.Exec(ctx, string(data)); err != nil {
			t.Fatalf("migration %s: %v", file, err)
		}
	}
	zone, err := time.LoadLocation("Europe/Moscow")
	if err != nil {
		t.Fatal(err)
	}
	return &Server{DB: pool, JWTSecret: []byte("regression-tests-only-secret"), Location: zone, AllowedOrigin: "http://127.0.0.1:5173"}, counter
}

func signedTestToken(t *testing.T, s *Server, id int64) string {
	t.Helper()
	token, err := jwt.NewWithClaims(jwt.SigningMethodHS256, jwt.RegisteredClaims{
		Subject: fmt.Sprint(id), Issuer: "autoservice", ExpiresAt: jwt.NewNumericDate(time.Now().Add(time.Hour)),
	}).SignedString(s.JWTSecret)
	if err != nil {
		t.Fatal(err)
	}
	return token
}

func TestAuthenticationDatabaseFailure(t *testing.T) {
	pool, err := pgxpool.New(context.Background(), "postgres://unused:unused@127.0.0.1:1/unused?sslmode=disable")
	if err != nil {
		t.Fatal(err)
	}
	pool.Close()
	s := &Server{DB: pool, JWTSecret: []byte("test-secret")}
	w := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(w)
	c.Request = httptest.NewRequest("GET", "/api/v1/me", nil)
	c.Request.Header.Set("Authorization", "Bearer "+signedTestToken(t, s, 1))
	s.authenticate(c)
	if w.Code != 503 || !c.IsAborted() || !strings.Contains(w.Body.String(), "database_unavailable") {
		t.Fatalf("database failure became %d: %s", w.Code, w.Body)
	}
}

func TestBackendRegressions(t *testing.T) {
	s, counter := regressionServer(t)
	ctx := context.Background()
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := s.DB.Exec(ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	exec(`INSERT INTO users(name,email,password_hash,role) VALUES
		('Клиент','client@test.local','unused','client'), ('Другой','other@test.local','unused','client'),
		('Механик','mechanic@test.local','unused','mechanic'), ('Админ','admin@test.local','unused','admin');
		INSERT INTO vehicles(owner_id,brand,model,year,license_plate) VALUES(1,'Toyota','Camry',2020,'A123BC78');
		INSERT INTO services(name,description,price_cents,duration_minutes,category_id) VALUES('Диагностика тест','Описание',250000,60,1);
		INSERT INTO appointments(client_id,vehicle_id,service_id,service_name,service_price_cents,duration_minutes,service_bay_id,starts_at,ends_at,problem_description)
		SELECT 1,1,1,'Диагностика тест',250000,60,1,
			((now() AT TIME ZONE 'Europe/Moscow')::date+n+7+time '09:00') AT TIME ZONE 'Europe/Moscow',
			((now() AT TIME ZONE 'Europe/Moscow')::date+n+7+time '10:00') AT TIME ZONE 'Europe/Moscow','Проверить автомобиль'
		FROM generate_series(1,205) n;
		INSERT INTO orders(appointment_id) SELECT id FROM appointments ORDER BY id;
		INSERT INTO order_jobs(order_id,name,quantity,unit_price_cents,mechanic_id,is_base_service)
		SELECT id,'Работа',2,12500,3,true FROM orders;
		INSERT INTO order_parts(order_id,name,quantity,unit_price_cents) SELECT id,'Деталь',3,1000 FROM orders;
		INSERT INTO order_attachments(order_id,object_key,name,mime_type,size_bytes)
		SELECT id,'test/'||id,'report.pdf','application/pdf',32 FROM orders`)
	router := s.Router()
	request := func(method, path, body string, user int64, status int) *httptest.ResponseRecorder {
		t.Helper()
		r := httptest.NewRequest(method, "/api/v1"+path, strings.NewReader(body))
		r.Header.Set("Content-Type", "application/json")
		r.Header.Set("Origin", s.AllowedOrigin)
		if user > 0 {
			r.Header.Set("Authorization", "Bearer "+signedTestToken(t, s, user))
		}
		w := httptest.NewRecorder()
		router.ServeHTTP(w, r)
		if w.Code != status {
			t.Fatalf("%s %s: want %d got %d: %s", method, path, status, w.Code, w.Body)
		}
		return w
	}

	t.Run("category omission null and invalid relations", func(t *testing.T) {
		for _, tc := range []struct {
			field  string
			want   *int64
			status int
		}{
			{"", ptrInt64(1), 200}, {`,"categoryId":null`, nil, 200},
			{`,"categoryId":1`, ptrInt64(1), 200}, {`,"categoryId":0`, nil, 422},
			{`,"categoryId":999999`, nil, 422},
		} {
			body := `{"name":"Диагностика тест","description":"Описание","price":2500,"durationMinutes":60,"isAvailable":true` + tc.field + `}`
			w := request("PATCH", "/services/1", body, 4, tc.status)
			if tc.status == 200 {
				var saved serviceRecord
				if err := json.Unmarshal(w.Body.Bytes(), &saved); err != nil || !reflect.DeepEqual(saved.CategoryID, tc.want) {
					t.Fatalf("wrong category: %s, error %v", w.Body, err)
				}
			}
		}
	})

	t.Run("pagination and grouped order loading", func(t *testing.T) {
		before := counter.count.Load()
		w := request("GET", "/orders", "", 1, 200)
		if queries := counter.count.Load() - before; queries != 5 { // auth + orders + three child tables
			t.Fatalf("list executed %d queries instead of 5", queries)
		}
		var first []orderRecord
		if err := json.Unmarshal(w.Body.Bytes(), &first); err != nil {
			t.Fatal(err)
		}
		if len(first) != 100 || first[0].ID != 205 || w.Header().Get("X-Next-Offset") != "100" || w.Header().Get("X-Has-More") != "true" {
			t.Fatalf("wrong default page: length=%d headers=%v", len(first), w.Header())
		}
		item := first[0]
		if item.ActualTotal.Cents() != 28000 || len(item.Works) != 1 || len(item.Parts) != 1 || len(item.Attachments) != 1 || !item.Works[0].IsBaseService || item.Works[0].MechanicID == nil {
			t.Fatalf("lost order details: %+v", item)
		}
		var detail orderRecord
		json.Unmarshal(request("GET", "/orders/205", "", 1, 200).Body.Bytes(), &detail)
		if !reflect.DeepEqual(item, detail) {
			t.Fatal("list and detail differ")
		}
		for _, path := range []string{"/orders", "/appointments"} {
			seen := map[int64]bool{}
			for offset := 0; offset < 205; offset += 37 {
				w := request("GET", fmt.Sprintf("%s?limit=37&offset=%d", path, offset), "", 1, 200)
				var page []struct{ ID int64 }
				if err := json.Unmarshal(w.Body.Bytes(), &page); err != nil {
					t.Fatal(err)
				}
				for _, item := range page {
					if seen[item.ID] {
						t.Fatalf("duplicate id %d", item.ID)
					}
					seen[item.ID] = true
				}
				if (w.Header().Get("X-Has-More") == "true") != (offset+37 < 205) {
					t.Fatalf("wrong has-more for %s offset %d", path, offset)
				}
			}
			if len(seen) != 205 {
				t.Fatalf("%s returned %d unique rows", path, len(seen))
			}
			w := request("GET", path+"?offset=205", "", 1, 200)
			if strings.TrimSpace(w.Body.String()) != "[]" || w.Header().Get("X-Has-More") != "false" || w.Header().Get("X-Next-Offset") != "" {
				t.Fatalf("wrong empty page: %s %v", w.Body, w.Header())
			}
			request("GET", path+"?limit=201", "", 1, 400)
			w = request("GET", path+"?offset=100", "", 2, 200)
			if strings.TrimSpace(w.Body.String()) != "[]" {
				t.Fatal("another client's records leaked")
			}
		}
		w = request("GET", "/orders?limit=1", "", 3, 200)
		if !strings.Contains(w.Header().Get("Access-Control-Expose-Headers"), "X-Next-Offset") {
			t.Fatal("pagination headers not exposed")
		}
		request("GET", "/orders", "", 999999, 401)
	})

	t.Run("appointment order link does not depend on order pagination", func(t *testing.T) {
		var page []appointmentRecord
		w := request("GET", "/appointments?limit=1&offset=204", "", 1, 200)
		if err := json.Unmarshal(w.Body.Bytes(), &page); err != nil {
			t.Fatal(err)
		}
		if len(page) != 1 || page[0].ID != 1 || page[0].OrderID == nil || *page[0].OrderID != 1 || page[0].OrderStatus == nil || *page[0].OrderStatus != "created" {
			t.Fatalf("missing order link outside first order page: %s", w.Body)
		}
	})

	t.Run("reschedule uses snapshot and excludes itself", func(t *testing.T) {
		var starts time.Time
		if err := s.DB.QueryRow(ctx, "SELECT starts_at FROM appointments WHERE id=1").Scan(&starts); err != nil {
			t.Fatal(err)
		}
		date := starts.In(s.Location).Format("2006-01-02")
		exec("UPDATE services SET duration_minutes=540,is_available=false WHERE id=1")
		path := "/appointments/1/availability?date=" + date
		request("GET", path, "", 0, 401)
		request("GET", path, "", 2, 404)
		request("GET", path, "", 4, 403)
		request("GET", "/availability?date="+date+"&serviceId=1", "", 0, 404)
		w := request("GET", path, "", 1, 200)
		var availability struct{ Slots []slot }
		if err := json.Unmarshal(w.Body.Bytes(), &availability); err != nil {
			t.Fatal(err)
		}
		found := map[string]bool{}
		for _, slot := range availability.Slots {
			if slot.BayID == 1 {
				found[slot.Time] = true
			}
		}
		if !found["09:00"] || !found["09:30"] || !found["17:00"] || found["17:30"] {
			t.Fatalf("wrong slots: %v", found)
		}
		w = request("POST", "/appointments/1/reschedule", `{"date":"`+date+`","time":"09:30","bayId":1}`, 1, 200)
		var moved appointmentRecord
		if err := json.Unmarshal(w.Body.Bytes(), &moved); err != nil || moved.EndsAt.Sub(moved.StartsAt) != time.Hour {
			t.Fatalf("wrong duration: %s, %v", w.Body, err)
		}
		exec(`INSERT INTO appointments(client_id,vehicle_id,service_id,service_name,service_price_cents,duration_minutes,service_bay_id,starts_at,ends_at,problem_description)
			VALUES(1,1,1,'Диагностика',250000,60,1,$1,$2,'Другая запись')`, moved.EndsAt, moved.EndsAt.Add(time.Hour))
		json.Unmarshal(request("GET", path, "", 1, 200).Body.Bytes(), &availability)
		for _, slot := range availability.Slots {
			if slot.BayID == 1 && slot.Time == "10:00" {
				t.Fatal("another appointment was excluded")
			}
		}
		exec("UPDATE orders SET status='in_progress' WHERE appointment_id=1")
		request("GET", path, "", 1, 409)
		request("GET", "/appointments/1/availability?date=invalid", "", 1, 409)
		exec("UPDATE orders SET status='created' WHERE appointment_id=1")
		request("GET", "/appointments/1/availability?date=invalid", "", 1, 400)
	})

	t.Run("order cancellation releases the appointment and slot", func(t *testing.T) {
		// The previous test moved appointment 1; appointment 2 still owns its original slot.
		var starts time.Time
		if err := s.DB.QueryRow(ctx, "SELECT starts_at FROM appointments WHERE id=2").Scan(&starts); err != nil {
			t.Fatal(err)
		}
		date := starts.In(s.Location).Format("2006-01-02")
		path := "/appointments/2/availability?date=" + date
		exec("UPDATE orders SET status='in_progress' WHERE id=2")
		request("GET", path, "", 1, 409)
		request("PATCH", "/orders/2/status", `{"status":"cancelled"}`, 4, 200)
		var status string
		if err := s.DB.QueryRow(ctx, "SELECT status FROM appointments WHERE id=2").Scan(&status); err != nil || status != "cancelled" {
			t.Fatalf("appointment not cancelled: %q, %v", status, err)
		}
		exec("UPDATE services SET duration_minutes=60,is_available=true WHERE id=1")
		var availability struct{ Slots []slot }
		w := request("GET", "/availability?date="+date+"&serviceId=1", "", 0, 200)
		if err := json.Unmarshal(w.Body.Bytes(), &availability); err != nil {
			t.Fatal(err)
		}
		found := false
		for _, slot := range availability.Slots {
			if slot.BayID == 1 && slot.Time == "09:00" {
				found = true
			}
		}
		if !found {
			t.Fatal("cancelled order still blocks the bay")
		}
		request("PATCH", "/orders/3/status", `{"status":"cancelled"}`, 4, 200)
		request("GET", path, "", 1, 409)
	})

	t.Run("repair migration cancels only appointments of cancelled orders", func(t *testing.T) {
		exec("UPDATE orders SET status='cancelled' WHERE id=4")
		data, err := os.ReadFile("../../migrations/000004_cancelled_order_appointments.up.sql")
		if err != nil {
			t.Fatal(err)
		}
		exec(string(data))
		exec(string(data)) // Repair is safe to repeat.
		var cancelled, untouched string
		if err := s.DB.QueryRow(ctx, "SELECT status FROM appointments WHERE id=4").Scan(&cancelled); err != nil {
			t.Fatal(err)
		}
		if err := s.DB.QueryRow(ctx, "SELECT status FROM appointments WHERE id=5").Scan(&untouched); err != nil {
			t.Fatal(err)
		}
		if cancelled != "cancelled" || untouched != "created" {
			t.Fatalf("repair result: %s %s", cancelled, untouched)
		}
	})

	t.Run("registration rejects short Unicode password", func(t *testing.T) {
		request(http.MethodPost, "/auth/register", `{"name":"Иван","email":"short@test.local","phone":"+79991234567","password":"Иван"}`, 0, 422)
		request(http.MethodPost, "/auth/register", `{"name":"Иван","email":"valid@test.local","phone":"+79991234567","password":"пароль12"}`, 0, 201)
	})
}

func ptrInt64(value int64) *int64 { return &value }
