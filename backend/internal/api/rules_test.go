package api

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
)

func TestValidStart(t *testing.T) {
	zone, err := time.LoadLocation("Europe/Moscow")
	if err != nil {
		t.Fatal(err)
	}
	now := time.Date(2026, 11, 19, 8, 0, 0, 0, zone)
	for _, tc := range []struct {
		hour, minute, duration int
		want                   bool
	}{
		{9, 0, 60, true}, {17, 0, 60, true}, {17, 30, 60, false}, {9, 15, 60, false}, {8, 30, 30, false},
	} {
		start := time.Date(2026, 11, 19, tc.hour, tc.minute, 0, 0, zone)
		if got := validStart(start, tc.duration, now); got != tc.want {
			t.Fatalf("%v duration %d: got %v", start, tc.duration, got)
		}
	}
	if validStart(now.Add(-time.Minute), 30, now) {
		t.Fatal("past start accepted")
	}
}

func TestRejectInvalidTokenClaims(t *testing.T) {
	secret := []byte("test-secret")
	server := &Server{JWTSecret: secret}
	for _, tc := range []struct {
		name   string
		claims jwt.RegisteredClaims
	}{
		{"missing expiry", jwt.RegisteredClaims{Subject: "1", Issuer: "autoservice"}},
		{"wrong issuer", jwt.RegisteredClaims{Subject: "1", Issuer: "other", ExpiresAt: jwt.NewNumericDate(time.Now().Add(time.Hour))}},
		{"expired", jwt.RegisteredClaims{Subject: "1", Issuer: "autoservice", ExpiresAt: jwt.NewNumericDate(time.Now().Add(-time.Hour))}},
		{"invalid subject", jwt.RegisteredClaims{Subject: "-1", Issuer: "autoservice", ExpiresAt: jwt.NewNumericDate(time.Now().Add(time.Hour))}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			token, err := jwt.NewWithClaims(jwt.SigningMethodHS256, tc.claims).SignedString(secret)
			if err != nil {
				t.Fatal(err)
			}
			response := httptest.NewRecorder()
			context, _ := gin.CreateTestContext(response)
			context.Request = httptest.NewRequest(http.MethodGet, "/api/v1/me", nil)
			context.Request.Header.Set("Authorization", "Bearer "+token)
			server.authenticate(context)
			if response.Code != http.StatusUnauthorized {
				t.Fatalf("got HTTP %d, want 401", response.Code)
			}
		})
	}
}

func TestAttachmentValidation(t *testing.T) {
	jpeg := []byte{0xff, 0xd8, 0xff, 0xe0, 0, 16, 'J', 'F', 'I', 'F', 0}
	if kind, ok := validAttachment("photo.jpg", jpeg); !ok || kind != "image/jpeg" {
		t.Fatalf("JPEG rejected: %s %v", kind, ok)
	}
	if _, ok := validAttachment("photo.pdf", jpeg); ok {
		t.Fatal("mismatched extension accepted")
	}
	if _, ok := validAttachment("empty.png", nil); ok {
		t.Fatal("empty file accepted")
	}
}

func TestAccountPasswordByteLimit(t *testing.T) {
	input := accountInput{Name: "Иван", Email: "ivan@example.com", Phone: "+7 999 123 45 67", Password: "12345678"}
	for _, tc := range []struct {
		password string
		valid    bool
	}{
		{"12345678", true}, {"1234567", false}, {"Иван", false},
		{strings.Repeat("я", 7), false}, {strings.Repeat("я", 8), true},
		{strings.Repeat("я", 36), true}, {strings.Repeat("я", 37), false},
		{strings.Repeat("🚗", 7), false}, {strings.Repeat("🚗", 8), true},
		{strings.Repeat("🚗", 18), true}, {strings.Repeat("🚗", 19), false},
	} {
		input.Password = tc.password
		if got := validAccount(input); got != tc.valid {
			t.Errorf("password %q: got %v want %v", tc.password, got, tc.valid)
		}
	}
}
