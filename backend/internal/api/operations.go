package api

import (
	"autoservice/backend/internal/repository"
	"autoservice/backend/internal/service"
	"errors"
	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

func (s *Server) operations() service.Operations {
	return service.Operations{Store: repository.Store{DB: s.DB}}
}
func operationError(c *gin.Context, err error) {
	var pgError *pgconn.PgError
	switch {
	case errors.As(err, &pgError) && pgError.Code == "23505" && pgError.ConstraintName == "inventory_parts_sku_unique":
		fail(c, 409, "duplicate_sku", "Part with this SKU already exists")
	case errors.Is(err, service.ErrBookingLocked):
		fail(c, 409, "not_cancellable", "Order has started or appointment is cancelled")
	case errors.Is(err, service.ErrInvalid):
		fail(c, 422, "validation_error", "Invalid operation data")
	case errors.Is(err, repository.ErrConflict):
		fail(c, 409, "insufficient_stock", "Quantity cannot be negative or exceed the stock limit")
	case errors.Is(err, pgx.ErrNoRows):
		fail(c, 404, "not_found", "Resource not found")
	default:
		dbFail(c, err)
	}
}
func (s *Server) inventory(c *gin.Context) {
	if !require(c, "master", "admin") {
		return
	}
	out, err := s.operations().Store.Parts(c.Request.Context())
	if err != nil {
		operationError(c, err)
		return
	}
	c.JSON(200, out)
}
func (s *Server) createInventoryPart(c *gin.Context) {
	if !require(c, "master", "admin") {
		return
	}
	var in repository.Part
	if err := c.ShouldBindJSON(&in); err != nil {
		badJSON(c, err)
		return
	}
	out, err := s.operations().CreatePart(c.Request.Context(), in)
	if err != nil {
		operationError(c, err)
		return
	}
	c.JSON(201, out)
}
func (s *Server) adjustInventory(c *gin.Context) {
	if !require(c, "master", "admin") {
		return
	}
	id, ok := pathID(c, "id")
	if !ok {
		return
	}
	var in struct {
		Quantity int    `json:"quantity"`
		Note     string `json:"note"`
	}
	if err := c.ShouldBindJSON(&in); err != nil {
		badJSON(c, err)
		return
	}
	out, err := s.operations().AdjustPart(c.Request.Context(), id, in.Quantity, in.Note)
	if err != nil {
		operationError(c, err)
		return
	}
	c.JSON(200, out)
}
func (s *Server) inventoryMovements(c *gin.Context) {
	if !require(c, "master", "admin") {
		return
	}
	id, ok := pathID(c, "id")
	if !ok {
		return
	}
	page, ok := readPagination(c, 100)
	if !ok {
		return
	}
	out, err := s.operations().Store.Movements(c.Request.Context(), id, page.Limit+1, page.Offset)
	if err != nil {
		operationError(c, err)
		return
	}
	page.writeHeaders(c, len(out))
	if len(out) > page.Limit {
		out = out[:page.Limit]
	}
	c.JSON(200, out)
}
func (s *Server) reports(c *gin.Context) {
	if !require(c, "admin", "manager") {
		return
	}
	out, err := s.operations().Report(c.Request.Context(), c.Query("from"), c.Query("to"), s.Location)
	if err != nil {
		operationError(c, err)
		return
	}
	c.JSON(200, out)
}
func (s *Server) notifications(c *gin.Context) {
	if !require(c, "client") {
		return
	}
	page, ok := readPagination(c, 50)
	if !ok {
		return
	}
	out, err := s.operations().Store.Notifications(c.Request.Context(), userID(c), page.Limit+1, page.Offset)
	if err != nil {
		operationError(c, err)
		return
	}
	page.writeHeaders(c, len(out))
	if len(out) > page.Limit {
		out = out[:page.Limit]
	}
	c.JSON(200, out)
}
func (s *Server) readNotification(c *gin.Context) {
	if !require(c, "client") {
		return
	}
	id, ok := pathID(c, "id")
	if !ok {
		return
	}
	if err := s.operations().Store.ReadNotification(c.Request.Context(), userID(c), id); err != nil {
		operationError(c, err)
		return
	}
	c.Status(204)
}
