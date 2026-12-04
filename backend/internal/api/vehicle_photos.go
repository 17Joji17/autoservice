package api

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"image"
	_ "image/jpeg"
	_ "image/png"
	"io"
	"log"
	"net/http"
	"time"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/service/s3"
	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5"
)

const maxVehiclePhotoSize = 5 * 1024 * 1024

func validVehiclePhoto(data []byte) (string, bool) {
	if len(data) == 0 || len(data) > maxVehiclePhotoSize {
		return "", false
	}
	config, kind, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil || config.Width <= 0 || config.Height <= 0 || config.Width > 12000 || config.Height > 12000 || int64(config.Width)*int64(config.Height) > 40000000 {
		return "", false
	}
	// Check dimensions before allocating pixels, then reject truncated/corrupt data.
	if _, decodedKind, err := image.Decode(bytes.NewReader(data)); err != nil || decodedKind != kind {
		return "", false
	}
	switch kind {
	case "jpeg":
		return "image/jpeg", true
	case "png":
		return "image/png", true
	default:
		return "", false
	}
}

func (s *Server) cleanupVehiclePhoto(key string) {
	if key == "" {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if _, err := s.S3.DeleteObject(ctx, &s3.DeleteObjectInput{Bucket: aws.String(s.Bucket), Key: aws.String(key)}); err != nil {
		log.Printf("cleanup vehicle photo %q: %v", key, err)
	}
}

func (s *Server) uploadVehiclePhoto(c *gin.Context) {
	if !require(c, "client") {
		return
	}
	id, ok := pathID(c, "id")
	if !ok {
		return
	}
	var owned bool
	if err := s.DB.QueryRow(c.Request.Context(), "SELECT EXISTS(SELECT 1 FROM vehicles WHERE id=$1 AND owner_id=$2)", id, userID(c)).Scan(&owned); err != nil {
		dbFail(c, err)
		return
	}
	if !owned {
		fail(c, 404, "not_found", "Vehicle not found")
		return
	}
	if s.S3 == nil {
		fail(c, 503, "storage_unavailable", "Photo storage unavailable")
		return
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, maxVehiclePhotoSize+1024*1024)
	file, header, err := c.Request.FormFile("file")
	if err != nil {
		fail(c, 422, "invalid_photo", "JPEG or PNG photo up to 5 MiB required")
		return
	}
	defer file.Close()
	if c.Request.MultipartForm != nil {
		defer c.Request.MultipartForm.RemoveAll()
	}
	if header.Size <= 0 || header.Size > maxVehiclePhotoSize {
		fail(c, 422, "invalid_photo", "Photo size must be 1 byte to 5 MiB")
		return
	}
	data, err := io.ReadAll(io.LimitReader(file, maxVehiclePhotoSize+1))
	if err != nil {
		fail(c, 422, "invalid_photo", "Cannot read photo")
		return
	}
	kind, valid := validVehiclePhoto(data)
	if !valid {
		fail(c, 422, "invalid_photo", "JPEG or PNG up to 5 MiB and 40 megapixels required")
		return
	}
	random := make([]byte, 16)
	if _, err = rand.Read(random); err != nil {
		dbFail(c, err)
		return
	}
	version := hex.EncodeToString(random)
	key := fmt.Sprintf("vehicles/%d/%s", id, version)
	if _, err = s.S3.PutObject(c.Request.Context(), &s3.PutObjectInput{
		Bucket: aws.String(s.Bucket), Key: aws.String(key), Body: bytes.NewReader(data), ContentType: aws.String(kind),
	}); err != nil {
		fail(c, 503, "storage_unavailable", "Photo upload failed")
		return
	}
	keep := false
	defer func() {
		if !keep {
			s.cleanupVehiclePhoto(key)
		}
	}()
	tx, err := s.DB.Begin(c.Request.Context())
	if err != nil {
		dbFail(c, err)
		return
	}
	defer tx.Rollback(c.Request.Context())
	var oldKey string
	if err = tx.QueryRow(c.Request.Context(), "SELECT COALESCE(photo_object_key,'') FROM vehicles WHERE id=$1 AND owner_id=$2 FOR UPDATE", id, userID(c)).Scan(&oldKey); err != nil {
		dbFail(c, err)
		return
	}
	var out vehicleRecord
	err = tx.QueryRow(c.Request.Context(), `UPDATE vehicles SET photo_object_key=$3,photo_mime_type=$4,photo_version=$5
		WHERE id=$1 AND owner_id=$2 RETURNING id,brand,model,year,license_plate,photo_version`, id, userID(c), key, kind, version).
		Scan(&out.ID, &out.Brand, &out.Model, &out.Year, &out.LicensePlate, &out.PhotoVersion)
	if err != nil {
		dbFail(c, err)
		return
	}
	if err = tx.Commit(c.Request.Context()); err != nil {
		dbFail(c, err)
		return
	}
	keep = true
	s.cleanupVehiclePhoto(oldKey)
	c.JSON(200, out)
}

func (s *Server) vehiclePhoto(c *gin.Context) {
	if !require(c, "client") {
		return
	}
	id, ok := pathID(c, "id")
	if !ok {
		return
	}
	var key, kind string
	err := s.DB.QueryRow(c.Request.Context(), `SELECT photo_object_key,photo_mime_type FROM vehicles
		WHERE id=$1 AND owner_id=$2 AND photo_object_key IS NOT NULL`, id, userID(c)).Scan(&key, &kind)
	if err == pgx.ErrNoRows {
		fail(c, 404, "not_found", "Vehicle photo not found")
		return
	}
	if err != nil {
		dbFail(c, err)
		return
	}
	if s.S3 == nil {
		fail(c, 503, "storage_unavailable", "Photo storage unavailable")
		return
	}
	obj, err := s.S3.GetObject(c.Request.Context(), &s3.GetObjectInput{Bucket: aws.String(s.Bucket), Key: aws.String(key)})
	if err != nil {
		fail(c, 503, "storage_unavailable", "Photo unavailable")
		return
	}
	defer obj.Body.Close()
	c.Header("Cache-Control", "private, no-store")
	c.Header("X-Content-Type-Options", "nosniff")
	c.DataFromReader(200, aws.ToInt64(obj.ContentLength), kind, obj.Body, nil)
}

func (s *Server) deleteVehiclePhoto(c *gin.Context) {
	if !require(c, "client") {
		return
	}
	id, ok := pathID(c, "id")
	if !ok {
		return
	}
	if s.S3 == nil {
		fail(c, 503, "storage_unavailable", "Photo storage unavailable")
		return
	}
	tx, err := s.DB.Begin(c.Request.Context())
	if err != nil {
		dbFail(c, err)
		return
	}
	defer tx.Rollback(c.Request.Context())
	var key string
	err = tx.QueryRow(c.Request.Context(), "SELECT COALESCE(photo_object_key,'') FROM vehicles WHERE id=$1 AND owner_id=$2 FOR UPDATE", id, userID(c)).Scan(&key)
	if err == pgx.ErrNoRows {
		fail(c, 404, "not_found", "Vehicle not found")
		return
	}
	if err != nil {
		dbFail(c, err)
		return
	}
	var out vehicleRecord
	err = tx.QueryRow(c.Request.Context(), `UPDATE vehicles SET photo_object_key=NULL,photo_mime_type=NULL,photo_version=NULL
		WHERE id=$1 AND owner_id=$2 RETURNING id,brand,model,year,license_plate,photo_version`, id, userID(c)).
		Scan(&out.ID, &out.Brand, &out.Model, &out.Year, &out.LicensePlate, &out.PhotoVersion)
	if err != nil {
		dbFail(c, err)
		return
	}
	if err = tx.Commit(c.Request.Context()); err != nil {
		dbFail(c, err)
		return
	}
	s.cleanupVehiclePhoto(key)
	c.JSON(200, out)
}
