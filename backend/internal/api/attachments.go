package api

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"io"
	"log"
	"mime"
	"net/http"
	"path/filepath"
	"strings"
	"time"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/service/s3"
	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5"
)

const maxAttachmentSize = 10 * 1024 * 1024

func validAttachment(name string, data []byte) (string, bool) {
	if len(data) == 0 || len(data) > maxAttachmentSize {
		return "", false
	}
	ext := strings.ToLower(filepath.Ext(name))
	actual := http.DetectContentType(data)
	switch ext {
	case ".jpg", ".jpeg":
		return "image/jpeg", actual == "image/jpeg"
	case ".png":
		return "image/png", actual == "image/png"
	case ".pdf":
		return "application/pdf", actual == "application/pdf"
	default:
		return "", false
	}
}

func (s *Server) uploadAttachment(c *gin.Context) {
	if !require(c, "master", "admin") {
		return
	}
	orderID, ok := pathID(c, "id")
	if !ok {
		return
	}
	if s.S3 == nil {
		fail(c, 503, "storage_unavailable", "File storage unavailable")
		return
	}
	var status string
	err := s.DB.QueryRow(c.Request.Context(), "SELECT status FROM orders WHERE id=$1", orderID).Scan(&status)
	if err == pgx.ErrNoRows {
		fail(c, 404, "not_found", "Order not found")
		return
	}
	if err != nil {
		dbFail(c, err)
		return
	}
	if status == "completed" || status == "cancelled" {
		fail(c, 409, "order_locked", "Order cannot accept attachments")
		return
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, maxAttachmentSize+1024*1024)
	file, header, err := c.Request.FormFile("file")
	if err != nil {
		fail(c, 400, "invalid_file", "Multipart file field required (max 10 MiB)")
		return
	}
	defer file.Close()
	if header.Size <= 0 || header.Size > maxAttachmentSize {
		fail(c, 422, "invalid_file", "File size must be 1 byte to 10 MiB")
		return
	}
	data, err := io.ReadAll(io.LimitReader(file, maxAttachmentSize+1))
	if err != nil {
		badJSON(c, err)
		return
	}
	name := filepath.Base(strings.ReplaceAll(header.Filename, "\\", "/"))
	if len([]rune(name)) > 255 {
		fail(c, 422, "invalid_file", "Filename too long")
		return
	}
	contentType, valid := validAttachment(name, data)
	if !valid {
		fail(c, 422, "invalid_file", "Only matching JPEG, PNG and PDF files are accepted")
		return
	}
	random := make([]byte, 16)
	if _, err = rand.Read(random); err != nil {
		dbFail(c, err)
		return
	}
	key := fmt.Sprintf("orders/%d/%s", orderID, hex.EncodeToString(random))
	_, err = s.S3.PutObject(c.Request.Context(), &s3.PutObjectInput{Bucket: aws.String(s.Bucket), Key: aws.String(key), Body: bytes.NewReader(data), ContentType: aws.String(contentType)})
	if err != nil {
		fail(c, 503, "storage_unavailable", "File upload failed")
		return
	}
	keep := false
	defer func() {
		if !keep {
			cleanupContext, cancel := context.WithTimeout(context.Background(), 10*time.Second)
			defer cancel()
			_, e := s.S3.DeleteObject(cleanupContext, &s3.DeleteObjectInput{Bucket: aws.String(s.Bucket), Key: aws.String(key)})
			if e != nil {
				log.Printf("cleanup orphan attachment %q: %v", key, e)
			}
		}
	}()
	tx, err := s.DB.Begin(c.Request.Context())
	if err != nil {
		dbFail(c, err)
		return
	}
	defer tx.Rollback(c.Request.Context())
	var lockedStatus string
	err = tx.QueryRow(c.Request.Context(), "SELECT status FROM orders WHERE id=$1 FOR UPDATE", orderID).Scan(&lockedStatus)
	if err != nil {
		dbFail(c, err)
		return
	}
	if lockedStatus != "created" && lockedStatus != "in_progress" {
		fail(c, 409, "order_locked", "Order cannot accept attachments")
		return
	}
	var count int
	err = tx.QueryRow(c.Request.Context(), "SELECT count(*) FROM order_attachments WHERE order_id=$1", orderID).Scan(&count)
	if err != nil {
		dbFail(c, err)
		return
	}
	if count >= 10 {
		fail(c, 409, "attachment_limit", "Maximum 10 attachments per order")
		return
	}
	var out attachmentRecord
	err = tx.QueryRow(c.Request.Context(), `INSERT INTO order_attachments(order_id,object_key,name,mime_type,size_bytes)
		VALUES($1,$2,$3,$4,$5) RETURNING id,name,mime_type,size_bytes,uploaded_at`, orderID, key, name, contentType, len(data)).Scan(&out.ID, &out.Name, &out.MimeType, &out.Size, &out.UploadedAt)
	if err != nil {
		dbFail(c, err)
		return
	}
	if err = tx.Commit(c.Request.Context()); err != nil {
		dbFail(c, err)
		return
	}
	keep = true
	c.JSON(http.StatusCreated, out)
}

func (s *Server) downloadAttachment(c *gin.Context) {
	orderID, ok := pathID(c, "id")
	if !ok {
		return
	}
	attachmentID, ok := pathID(c, "attachmentId")
	if !ok {
		return
	}
	if !s.canReadOrder(c, orderID) {
		return
	}
	if s.S3 == nil {
		fail(c, 503, "storage_unavailable", "File storage unavailable")
		return
	}
	var key, name, kind string
	var size int64
	err := s.DB.QueryRow(c.Request.Context(), "SELECT object_key,name,mime_type,size_bytes FROM order_attachments WHERE id=$1 AND order_id=$2", attachmentID, orderID).Scan(&key, &name, &kind, &size)
	if err == pgx.ErrNoRows {
		fail(c, 404, "not_found", "Attachment not found")
		return
	}
	if err != nil {
		dbFail(c, err)
		return
	}
	obj, err := s.S3.GetObject(c.Request.Context(), &s3.GetObjectInput{Bucket: aws.String(s.Bucket), Key: aws.String(key)})
	if err != nil {
		fail(c, 503, "storage_unavailable", "File unavailable")
		return
	}
	defer obj.Body.Close()
	c.Header("Content-Disposition", mime.FormatMediaType("attachment", map[string]string{"filename": name}))
	c.Header("X-Content-Type-Options", "nosniff")
	c.DataFromReader(200, size, kind, obj.Body, nil)
}

func (s *Server) deleteAttachment(c *gin.Context) {
	if !require(c, "master", "admin") {
		return
	}
	orderID, ok := pathID(c, "id")
	if !ok {
		return
	}
	attachmentID, ok := pathID(c, "attachmentId")
	if !ok {
		return
	}
	if s.S3 == nil {
		fail(c, 503, "storage_unavailable", "File storage unavailable")
		return
	}
	var key string
	err := s.DB.QueryRow(c.Request.Context(), `DELETE FROM order_attachments a WHERE a.id=$1 AND a.order_id=$2
		AND EXISTS(SELECT 1 FROM orders o WHERE o.id=$2 AND o.status IN ('created','in_progress')) RETURNING a.object_key`, attachmentID, orderID).Scan(&key)
	if err == pgx.ErrNoRows {
		fail(c, 404, "not_found", "Attachment not found or order locked")
		return
	}
	if err != nil {
		dbFail(c, err)
		return
	}
	cleanupContext, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if _, err = s.S3.DeleteObject(cleanupContext, &s3.DeleteObjectInput{Bucket: aws.String(s.Bucket), Key: aws.String(key)}); err != nil {
		log.Printf("orphan attachment %q after metadata removal: %v", key, err)
	}
	c.Status(204)
}
