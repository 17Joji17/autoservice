package api

import (
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/aws/aws-sdk-go-v2/service/s3"
	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Server struct {
	DB            *pgxpool.Pool
	S3            *s3.Client
	Bucket        string
	JWTSecret     []byte
	Location      *time.Location
	AllowedOrigin string
}

func (s *Server) Router() *gin.Engine {
	r := gin.New()
	r.Use(gin.Logger(), gin.Recovery(), s.cors)
	r.GET("/health", func(c *gin.Context) {
		if err := s.DB.Ping(c.Request.Context()); err != nil {
			fail(c, 503, "database_unavailable", "Database unavailable")
			return
		}
		c.JSON(200, gin.H{"status": "ok"})
	})
	v1 := r.Group("/api/v1")
	v1.POST("/auth/register", s.register)
	v1.POST("/auth/login", s.login)
	v1.GET("/services", s.services)
	v1.GET("/service-categories", s.serviceCategories)
	v1.GET("/availability", s.availability)
	secured := v1.Group("")
	secured.Use(s.authenticate)
	secured.GET("/me", s.me)
	secured.PATCH("/me", s.updateMe)
	secured.GET("/vehicles", s.vehicles)
	secured.POST("/vehicles", s.createVehicle)
	secured.PATCH("/vehicles/:id", s.updateVehicle)
	secured.POST("/vehicles/:id/photo", s.uploadVehiclePhoto)
	secured.GET("/vehicles/:id/photo", s.vehiclePhoto)
	secured.DELETE("/vehicles/:id/photo", s.deleteVehiclePhoto)
	secured.GET("/appointments", s.appointments)
	secured.POST("/appointments", s.createAppointment)
	secured.GET("/appointments/:id/availability", s.rescheduleAvailability)
	secured.POST("/appointments/:id/reschedule", s.rescheduleAppointment)
	secured.POST("/appointments/:id/cancel", s.cancelAppointment)
	secured.PATCH("/appointments/:id/status", s.appointmentStatus)
	secured.GET("/orders", s.orders)
	secured.GET("/orders/:id", s.order)
	secured.POST("/orders", s.createOrder)
	secured.POST("/orders/:id/works", s.addWork)
	secured.POST("/orders/:id/parts", s.addPart)
	secured.PATCH("/orders/:id/works/:workId/assignee", s.assignWork)
	secured.PATCH("/orders/:id/works/:workId/status", s.workStatus)
	secured.PATCH("/orders/:id/status", s.orderStatus)
	secured.POST("/orders/:id/attachments", s.uploadAttachment)
	secured.GET("/orders/:id/attachments/:attachmentId", s.downloadAttachment)
	secured.DELETE("/orders/:id/attachments/:attachmentId", s.deleteAttachment)
	secured.GET("/staff", s.staff)
	secured.POST("/staff", s.createStaff)
	secured.PATCH("/staff/:id", s.updateStaff)
	secured.GET("/inventory", s.inventory)
	secured.POST("/inventory", s.createInventoryPart)
	secured.POST("/inventory/:id/movements", s.adjustInventory)
	secured.GET("/inventory/:id/movements", s.inventoryMovements)
	secured.GET("/reports", s.reports)
	secured.GET("/notifications", s.notifications)
	secured.PATCH("/notifications/:id/read", s.readNotification)
	secured.GET("/admin/services", s.allServices)
	secured.POST("/services", s.createService)
	secured.POST("/service-categories", s.createServiceCategory)
	secured.PATCH("/service-categories/:id", s.updateServiceCategory)
	secured.PATCH("/services/:id", s.updateService)
	return r
}

func (s *Server) cors(c *gin.Context) {
	origin := c.Request.Header.Get("Origin")
	c.Header("Vary", "Origin")
	for _, allowed := range strings.Split(s.AllowedOrigin, ",") {
		if origin == "" || origin != strings.TrimSpace(allowed) {
			continue
		}
		c.Header("Access-Control-Allow-Origin", origin)
		c.Header("Vary", "Origin")
		c.Header("Access-Control-Allow-Headers", "Authorization, Content-Type")
		c.Header("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS")
		c.Header("Access-Control-Expose-Headers", "X-Page-Limit, X-Page-Offset, X-Has-More, X-Next-Offset")
		break
	}
	if c.Request.Method == http.MethodOptions {
		c.AbortWithStatus(204)
		return
	}
	c.Next()
}

func (s *Server) authenticate(c *gin.Context) {
	header := c.GetHeader("Authorization")
	if !strings.HasPrefix(header, "Bearer ") {
		fail(c, 401, "unauthorized", "Bearer token required")
		c.Abort()
		return
	}
	token, err := jwt.ParseWithClaims(strings.TrimPrefix(header, "Bearer "), &jwt.RegisteredClaims{}, func(t *jwt.Token) (any, error) {
		if t.Method.Alg() != jwt.SigningMethodHS256.Alg() {
			return nil, errors.New("unexpected signing method")
		}
		return s.JWTSecret, nil
	}, jwt.WithValidMethods([]string{jwt.SigningMethodHS256.Alg()}), jwt.WithExpirationRequired(), jwt.WithIssuer("autoservice"))
	if err != nil || !token.Valid {
		fail(c, 401, "unauthorized", "Invalid or expired token")
		c.Abort()
		return
	}
	claims := token.Claims.(*jwt.RegisteredClaims)
	userID, err := strconv.ParseInt(claims.Subject, 10, 64)
	if err != nil || userID <= 0 {
		fail(c, 401, "unauthorized", "Invalid token subject")
		c.Abort()
		return
	}
	var role string
	err = s.DB.QueryRow(c.Request.Context(), "SELECT role FROM users WHERE id=$1 AND is_active", userID).Scan(&role)
	if errors.Is(err, pgx.ErrNoRows) {
		fail(c, 401, "unauthorized", "User no longer exists")
		c.Abort()
		return
	}
	if err != nil {
		fail(c, 503, "database_unavailable", "Database unavailable")
		c.Abort()
		return
	}
	c.Set("userID", userID)
	c.Set("role", role)
	c.Next()
}

func userID(c *gin.Context) int64 { return c.GetInt64("userID") }
func role(c *gin.Context) string  { return c.GetString("role") }
func require(c *gin.Context, roles ...string) bool {
	for _, allowed := range roles {
		if role(c) == allowed {
			return true
		}
	}
	fail(c, 403, "forbidden", "Insufficient permissions")
	return false
}
func pathID(c *gin.Context, key string) (int64, bool) {
	id, err := strconv.ParseInt(c.Param(key), 10, 64)
	if err != nil || id <= 0 {
		fail(c, 400, "invalid_id", "Invalid identifier")
		return 0, false
	}
	return id, true
}
func fail(c *gin.Context, status int, code, message string) {
	c.JSON(status, gin.H{"error": gin.H{"code": code, "message": message}})
}
func badJSON(c *gin.Context, err error) { fail(c, 400, "invalid_request", err.Error()) }
func dbFail(c *gin.Context, err error) {
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) {
		if pgErr.Code == "P0001" && pgErr.ConstraintName == "insufficient_stock" {
			fail(c, 409, "insufficient_stock", "Not enough parts in stock")
			return
		}
		if pgErr.Code == "23505" || pgErr.Code == "23P01" {
			fail(c, 409, "conflict", "Resource conflicts with existing data")
			return
		}

		if pgErr.Code == "23503" || pgErr.Code == "23514" {
			fail(c, 422, "invalid_relation", "Invalid or unavailable related resource")
			return
		}
	}
	fail(c, 500, "internal_error", "Internal server error")
}

func (s *Server) slotTime(date, clock string) (time.Time, error) {
	return time.ParseInLocation("2006-01-02 15:04", date+" "+clock, s.Location)
}
