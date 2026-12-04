package api

import (
	"bytes"
	"image"
	"image/jpeg"
	"image/png"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
)

func TestVehiclePhotoValidation(t *testing.T) {
	photo := image.NewRGBA(image.Rect(0, 0, 2, 2))
	var jpegData, pngData, wideData bytes.Buffer
	if err := jpeg.Encode(&jpegData, photo, nil); err != nil {
		t.Fatal(err)
	}
	if err := png.Encode(&pngData, photo); err != nil {
		t.Fatal(err)
	}
	if err := png.Encode(&wideData, image.NewRGBA(image.Rect(0, 0, 12001, 1))); err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		name  string
		data  []byte
		kind  string
		valid bool
	}{
		{"jpeg", jpegData.Bytes(), "image/jpeg", true},
		{"png", pngData.Bytes(), "image/png", true},
		{"truncated png with valid dimensions", pngData.Bytes()[:33], "", false},
		{"truncated jpeg with valid dimensions", jpegData.Bytes()[:len(jpegData.Bytes())-16], "", false},
		{"pdf is not a car photo", []byte("%PDF-1.4"), "", false},
		{"empty", nil, "", false},
		{"oversized", make([]byte, maxVehiclePhotoSize+1), "", false},
		{"fake jpeg header", []byte{0xff, 0xd8, 0xff, 0xe0, 0, 16, 'J', 'F', 'I', 'F'}, "", false},
		{"extreme dimensions", wideData.Bytes(), "", false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			kind, valid := validVehiclePhoto(tc.data)
			if kind != tc.kind || valid != tc.valid {
				t.Fatalf("got (%s, %v), want (%s, %v)", kind, valid, tc.kind, tc.valid)
			}
		})
	}
}

func TestVehiclePhotosRequireClientRole(t *testing.T) {
	s := &Server{}
	for _, role := range []string{"", "master", "mechanic", "admin"} {
		for _, handler := range []gin.HandlerFunc{s.uploadVehiclePhoto, s.vehiclePhoto, s.deleteVehiclePhoto} {
			recorder := httptest.NewRecorder()
			c, _ := gin.CreateTestContext(recorder)
			c.Set("role", role)
			c.Request = httptest.NewRequest(http.MethodGet, "/api/v1/vehicles/1/photo", nil)
			handler(c)
			if recorder.Code != http.StatusForbidden {
				t.Fatalf("role %q: got %d, want 403", role, recorder.Code)
			}
		}
	}
}
