package api

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/credentials"
	"github.com/aws/aws-sdk-go-v2/service/s3"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"sort"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func TestRequirementsWorkflow(t *testing.T) {
	s, _ := regressionServer(t)
	ctx := context.Background()
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := s.DB.Exec(ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	router := s.Router()
	call := func(method, path, body, token string, want int) []byte {
		t.Helper()
		r := httptest.NewRequest(method, "/api/v1"+path, strings.NewReader(body))
		r.Header.Set("Content-Type", "application/json")
		if token != "" {
			r.Header.Set("Authorization", "Bearer "+token)
		}
		w := httptest.NewRecorder()
		router.ServeHTTP(w, r)
		if w.Code != want {
			t.Fatalf("%s %s: %d != %d: %s", method, path, w.Code, want, w.Body)
		}
		return w.Body.Bytes()
	}
	obj := func(data []byte) map[string]any {
		t.Helper()
		var out map[string]any
		if err := json.Unmarshal(data, &out); err != nil {
			t.Fatal(err)
		}
		return out
	}
	credentials := `{"name":"Иван Клиент","email":"flow@test.local","phone":"+79991234567","password":"пароль123"}`
	client := obj(call("POST", "/auth/register", credentials, "", 201))
	clientID := int64(client["id"].(float64))
	call("POST", "/auth/login", `{"email":"flow@test.local","password":"wrong"}`, "", 401)
	session := obj(call("POST", "/auth/login", credentials, "", 200))
	token := session["accessToken"].(string)
	exec(`INSERT INTO users(name,email,phone,password_hash,role) VALUES('Админ','a@test.local','+79991234567','unused','admin'),('Механик','m@test.local','+79991234568','unused','mechanic'),('Руководитель','r@test.local','+79991234569','unused','manager'),('Другой','o@test.local','+79991234560','unused','client')`)
	admin := signedTestToken(t, s, 2)
	mechanic := signedTestToken(t, s, 3)
	manager := signedTestToken(t, s, 4)
	other := signedTestToken(t, s, 5)
	car := obj(call("POST", "/vehicles", `{"brand":"toyota","model":"camry","year":2020,"licensePlate":"A123BC78"}`, token, 201))
	catalog := obj(call("POST", "/services", `{"name":"Проверка","description":"Диагностика автомобиля","price":2500,"durationMinutes":60}`, admin, 201))
	date := time.Now().In(s.Location).AddDate(0, 0, 1).Format("2006-01-02")
	booking := fmt.Sprintf(`{"vehicleId":%.0f,"serviceId":%.0f,"bayId":1,"date":%q,"time":"09:00","problemDescription":"Проверить автомобиль"}`, car["id"], catalog["id"], date)
	a := obj(call("POST", "/appointments", booking, token, 201))
	aID := int64(a["id"].(float64))
	call("POST", "/appointments", booking, token, 409)
	createdStart := time.Now()
	order := obj(call("POST", "/orders", fmt.Sprintf(`{"appointmentId":%d}`, aID), admin, 201))
	elapsed := time.Since(createdStart)
	t.Logf("order creation: %s", elapsed)
	if elapsed > 3*time.Second {
		t.Fatalf("NFR-02: order creation took %s", elapsed)
	}
	orderID := int64(order["id"].(float64))
	orderPath := fmt.Sprintf("/orders/%d", orderID)
	call("GET", orderPath, "", other, 403)
	found := call("GET", "/orders?q=Toyota%20Camry", "", admin, 200)
	if !strings.Contains(string(found), "Toyota Camry") {
		t.Fatal("full vehicle name search missed the order")
	}
	call("PATCH", fmt.Sprintf("/appointments/%d/status", aID), `{"status":"confirmed"}`, admin, 200)
	call("GET", "/reports?from="+date+"&to="+date, "", token, 403)
	call("GET", "/inventory", "", manager, 403)
	part := obj(call("POST", "/inventory", `{"name":"Фильтр","sku":"F-01","quantity":2,"unitPrice":500}`, admin, 201))
	partID := int64(part["id"].(float64))
	call("POST", fmt.Sprintf("/inventory/%d/movements", partID), `{"quantity":-3,"note":"Проверка остатка"}`, admin, 409)
	stockBody := fmt.Sprintf(`{"inventoryPartId":%d,"quantity":2}`, partID)
	order = obj(call("POST", orderPath+"/parts", stockBody, admin, 201))
	if order["actualTotal"].(float64) != 3500 {
		t.Fatalf("wrong total: %v", order)
	}
	call("POST", orderPath+"/parts", stockBody, admin, 409)
	var remaining, parts int
	if err := s.DB.QueryRow(ctx, "SELECT quantity FROM inventory_parts WHERE id=$1", partID).Scan(&remaining); err != nil || remaining != 0 {
		t.Fatalf("stock: %d %v", remaining, err)
	}
	if err := s.DB.QueryRow(ctx, "SELECT count(*) FROM order_parts WHERE order_id=$1", orderID).Scan(&parts); err != nil || parts != 1 {
		t.Fatalf("partially committed part: %d %v", parts, err)
	}
	works := order["works"].([]any)
	workID := int64(works[0].(map[string]any)["id"].(float64))
	call("PATCH", fmt.Sprintf("%s/works/%d/assignee", orderPath, workID), `{"mechanicId":3}`, admin, 200)
	filtered := call("GET", "/appointments?mechanicId=3&q=Toyota&limit=1", "", admin, 200)
	var filteredAppointments []appointmentRecord
	if err := json.Unmarshal(filtered, &filteredAppointments); err != nil || len(filteredAppointments) != 1 || filteredAppointments[0].ID != aID {
		t.Fatalf("server mechanic filter: %s %v", filtered, err)
	}
	filtered = call("GET", "/appointments?mechanicId=unassigned", "", admin, 200)
	if string(filtered) != "[]" {
		t.Fatalf("assigned appointment in unassigned filter: %s", filtered)
	}
	call("GET", "/appointments?mechanicId=bad", "", admin, 400)
	call("PATCH", orderPath+"/status", `{"status":"in_progress"}`, admin, 200)
	call("POST", fmt.Sprintf("/appointments/%d/cancel", aID), "", token, 409)
	call("POST", orderPath+"/works", `{"name":"Дополнительная работа","quantity":1,"unitPrice":100}`, admin, 201)
	order = obj(call("GET", orderPath, "", admin, 200))
	works = order["works"].([]any)
	call("PATCH", orderPath+"/status", `{"status":"completed"}`, admin, 409)
	for _, raw := range works {
		w := raw.(map[string]any)
		id := int64(w["id"].(float64))
		path := fmt.Sprintf("%s/works/%d", orderPath, id)
		call("PATCH", path+"/assignee", `{"mechanicId":3}`, admin, 200)
		call("PATCH", path+"/status", `{"status":"in_progress"}`, mechanic, 200)
		call("PATCH", path+"/status", `{"status":"completed"}`, mechanic, 200)
	}
	call("PATCH", orderPath+"/status", `{"status":"completed"}`, admin, 200)
	today := time.Now().In(s.Location).Format("2006-01-02")
	report := obj(call("GET", "/reports?from="+today+"&to="+today, "", manager, 200))
	if report["revenue"].(float64) != 3600 || report["completedOrders"].(float64) != 1 {
		t.Fatalf("report: %v", report)
	}
	call("GET", "/reports?from=bad&to="+today, "", manager, 422)
	var notifications []map[string]any
	if err := json.Unmarshal(call("GET", "/notifications", "", token, 200), &notifications); err != nil || len(notifications) < 5 {
		t.Fatalf("notifications: %v %v", notifications, err)
	}
	nID := int64(notifications[0]["id"].(float64))
	nPath := fmt.Sprintf("/notifications/%d/read", nID)
	call("PATCH", nPath, "", other, 404)
	call("PATCH", nPath, "", token, 204)
	if got := string(call("GET", "/notifications", "", other, 200)); got != "[]" {
		t.Fatalf("foreign notifications: %s", got)
	}
	// A past planned time is not evidence that the actual work has started.
	exec(`INSERT INTO appointments(client_id,vehicle_id,service_id,service_name,service_price_cents,duration_minutes,service_bay_id,starts_at,ends_at,problem_description)
 VALUES($1,$2,$3,'Проверка',250000,60,1,now()-interval '2 days',now()-interval '47 hours','Проверить автомобиль')`, clientID, int64(car["id"].(float64)), int64(catalog["id"].(float64)))
	var past int64
	if err := s.DB.QueryRow(ctx, "SELECT max(id) FROM appointments").Scan(&past); err != nil {
		t.Fatal(err)
	}
	pastOrder := obj(call("POST", "/orders", fmt.Sprintf(`{"appointmentId":%d}`, past), admin, 201))
	pastPath := fmt.Sprintf("/orders/%.0f", pastOrder["id"])
	call("POST", pastPath+"/parts", fmt.Sprintf(`{"inventoryPartId":%d,"quantity":1}`, partID), admin, 409)
	call("POST", fmt.Sprintf("/inventory/%d/movements", partID), `{"quantity":3,"note":"Поставка фильтров"}`, admin, 200)
	call("POST", pastPath+"/parts", fmt.Sprintf(`{"inventoryPartId":%d,"quantity":1}`, partID), admin, 201)
	call("POST", fmt.Sprintf("/appointments/%d/cancel", past), "", token, 200)
	if err := s.DB.QueryRow(ctx, "SELECT quantity FROM inventory_parts WHERE id=$1", partID).Scan(&remaining); err != nil || remaining != 3 {
		t.Fatalf("return: %d %v", remaining, err)
	}
	// Staff editing blocks both future logins and existing JWTs.
	staffBody := `{"name":"Руководитель","email":"r@test.local","phone":"+79991234569","role":"manager","isActive":false}`
	call("PATCH", "/staff/4", staffBody, admin, 200)
	call("GET", "/reports?from="+today+"&to="+today, "", manager, 401)
	call("PATCH", "/staff/2", `{"name":"Админ","email":"a@test.local","phone":"+79991234567","role":"admin","isActive":false}`, admin, 409)
	// Files are private, failed uploads leave no metadata, and errors can be removed after completion.
	var storageFailure atomic.Bool
	var objectLock sync.Mutex
	objects := map[string][]byte{}
	store := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		objectLock.Lock()
		defer objectLock.Unlock()
		if storageFailure.Load() {
			http.Error(w, "storage failure", 500)
			return
		}
		switch r.Method {
		case "PUT":
			objects[r.URL.Path], _ = io.ReadAll(r.Body)
			w.WriteHeader(200)
		case "GET":
			data, ok := objects[r.URL.Path]
			if !ok {
				http.NotFound(w, r)
				return
			}
			w.Header().Set("Content-Type", "application/pdf")
			_, _ = w.Write(data)
		case "DELETE":
			delete(objects, r.URL.Path)
			w.WriteHeader(204)
		}
	}))
	defer store.Close()
	s.S3 = s3.New(s3.Options{Region: "us-east-1", BaseEndpoint: aws.String(store.URL), UsePathStyle: true, Credentials: credentialsProvider(), RetryMaxAttempts: 1})
	s.Bucket = "test"
	fileRequest := func(path string, want int) []byte {
		t.Helper()
		var b bytes.Buffer
		form := multipart.NewWriter(&b)
		f, _ := form.CreateFormFile("file", "report.pdf")
		_, _ = f.Write([]byte("%PDF-1.4\n%%EOF\n"))
		_ = form.Close()
		r := httptest.NewRequest("POST", "/api/v1"+path, &b)
		r.Header.Set("Content-Type", form.FormDataContentType())
		r.Header.Set("Authorization", "Bearer "+admin)
		w := httptest.NewRecorder()
		router.ServeHTTP(w, r)
		if w.Code != want {
			t.Fatalf("file: %d %s", w.Code, w.Body)
		}
		return w.Body.Bytes()
	}
	// Use a new open order for upload; complete it only after the attachment exists.
	exec("UPDATE orders SET status='in_progress' WHERE id=$1", orderID)
	storageFailure.Store(true)
	fileRequest(orderPath+"/attachments", 503)
	storageFailure.Store(false)
	var count int
	if err := s.DB.QueryRow(ctx, "SELECT count(*) FROM order_attachments WHERE order_id=$1", orderID).Scan(&count); err != nil || count != 0 {
		t.Fatalf("phantom attachment: %d %v", count, err)
	}
	attached := obj(fileRequest(orderPath+"/attachments", 201))
	attachmentPath := fmt.Sprintf("%s/attachments/%.0f", orderPath, attached["id"])
	call("GET", attachmentPath, "", "", 401)
	call("GET", attachmentPath, "", other, 403)
	call("GET", attachmentPath, "", token, 200)
	call("PATCH", orderPath+"/status", `{"status":"completed"}`, admin, 200)
	call("DELETE", attachmentPath, "", admin, 204)
}

func credentialsProvider() aws.CredentialsProvider {
	return credentials.NewStaticCredentialsProvider("test", "test", "")
}

func TestReadPerformance20Users(t *testing.T) {
	s, _ := regressionServer(t)
	ctx := context.Background()
	_, err := s.DB.Exec(ctx, `INSERT INTO users(name,email,password_hash,role) SELECT 'Клиент '||n,'load'||n||'@test.local','unused','client' FROM generate_series(1,20) n`)
	if err != nil {
		t.Fatal(err)
	}
	_, err = s.DB.Exec(ctx, `INSERT INTO vehicles(owner_id,brand,model,year,license_plate) SELECT id,'Toyota','Camry',2020,'LOAD'||id FROM users;
 INSERT INTO services(name,description,price_cents,duration_minutes) VALUES('Нагрузочная диагностика','Тест',250000,60);
 INSERT INTO appointments(client_id,vehicle_id,service_id,service_name,service_price_cents,duration_minutes,service_bay_id,starts_at,ends_at,problem_description)
 SELECT v.owner_id,v.id,1,'Нагрузочная диагностика',250000,60,1,
 timestamptz '2090-01-01 09:00:00+03'+((v.id-1)*100+n)*interval '1 day',
 timestamptz '2090-01-01 10:00:00+03'+((v.id-1)*100+n)*interval '1 day','Проверить автомобиль'
 FROM vehicles v CROSS JOIN generate_series(1,100) n`)
	if err != nil {
		t.Fatal(err)
	}
	server := httptest.NewServer(s.Router())
	defer server.Close()
	tokens := make([]string, 20)
	for i := range tokens {
		tokens[i] = signedTestToken(t, s, int64(i+1))
	}
	var wg sync.WaitGroup
	var mu sync.Mutex
	durations := make([]time.Duration, 0, 200)
	failures := 0
	for _, token := range tokens {
		wg.Add(1)
		go func(token string) {
			defer wg.Done()
			for range 10 {
				start := time.Now()
				r, _ := http.NewRequest("GET", server.URL+"/api/v1/appointments", nil)
				r.Header.Set("Authorization", "Bearer "+token)
				res, err := server.Client().Do(r)
				ok := err == nil
				if err == nil {
					_, _ = io.Copy(io.Discard, res.Body)
					_ = res.Body.Close()
					ok = res.StatusCode == 200
				}
				mu.Lock()
				durations = append(durations, time.Since(start))
				if !ok {
					failures++
				}
				mu.Unlock()
			}
		}(token)
	}
	wg.Wait()
	sort.Slice(durations, func(i, j int) bool { return durations[i] < durations[j] })
	p95 := durations[(len(durations)*95-1)/100]
	t.Logf("20 concurrent users, %d HTTP requests, p95=%s, failures=%d", len(durations), p95, failures)
	if failures != 0 || p95 > 2*time.Second {
		t.Fatalf("NFR-01 failed: p95=%s failures=%d", p95, failures)
	}
}

func TestConcurrentInventoryConsumption(t *testing.T) {
	s, _ := regressionServer(t)
	ctx := context.Background()
	_, err := s.DB.Exec(ctx, `INSERT INTO users(name,email,password_hash,role) VALUES('Клиент','c@test.local','unused','client'),('Админ','a@test.local','unused','admin');
 INSERT INTO vehicles(owner_id,brand,model,year,license_plate) VALUES(1,'Toyota','Camry',2020,'A123BC78');
 INSERT INTO services(name,price_cents,duration_minutes) VALUES('Проверка',100,60);
 INSERT INTO appointments(client_id,vehicle_id,service_id,service_name,service_price_cents,duration_minutes,service_bay_id,starts_at,ends_at,problem_description)
 SELECT 1,1,1,'Проверка',100,60,1,now()+n*interval '1 day',now()+n*interval '1 day'+interval '1 hour','Проверить автомобиль' FROM generate_series(1,2) n;
 INSERT INTO orders(appointment_id) SELECT id FROM appointments;
 INSERT INTO inventory_parts(name,sku,quantity,unit_price_cents) VALUES('Фильтр','ONE',1,50000);`)
	if err != nil {
		t.Fatal(err)
	}
	server := httptest.NewServer(s.Router())
	defer server.Close()
	token := signedTestToken(t, s, 2)
	codes := make(chan int, 2)
	for id := 1; id <= 2; id++ {
		go func(id int) {
			r, _ := http.NewRequest("POST", fmt.Sprintf("%s/api/v1/orders/%d/parts", server.URL, id), strings.NewReader(`{"inventoryPartId":1,"quantity":1}`))
			r.Header.Set("Content-Type", "application/json")
			r.Header.Set("Authorization", "Bearer "+token)
			res, err := server.Client().Do(r)
			if err != nil {
				codes <- 0
				return
			}
			_, _ = io.Copy(io.Discard, res.Body)
			_ = res.Body.Close()
			codes <- res.StatusCode
		}(id)
	}
	got := []int{<-codes, <-codes}
	sort.Ints(got)
	if got[0] != 201 || got[1] != 409 {
		t.Fatalf("overselling: %v", got)
	}
	var remaining, lines int
	if err = s.DB.QueryRow(ctx, "SELECT quantity,(SELECT count(*) FROM order_parts) FROM inventory_parts WHERE id=1").Scan(&remaining, &lines); err != nil || remaining != 0 || lines != 1 {
		t.Fatalf("partial inventory update: %d %d %v", remaining, lines, err)
	}
}
