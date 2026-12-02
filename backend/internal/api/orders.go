package api

import (
	"net/http"
	"strconv"
	"strings"
	"time"

	"autoservice/backend/internal/core"
	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5"
)

type workRecord struct {
	ID            int64      `json:"id"`
	Name          string     `json:"name"`
	Quantity      int        `json:"quantity"`
	UnitPrice     core.Money `json:"unitPrice"`
	MechanicID    *int64     `json:"mechanicId"`
	Status        string     `json:"status"`
	IsBaseService bool       `json:"isBaseService"`
}
type partRecord struct {
	ID        int64      `json:"id"`
	Name      string     `json:"name"`
	Quantity  int        `json:"quantity"`
	UnitPrice core.Money `json:"unitPrice"`
}
type attachmentRecord struct {
	ID         int64     `json:"id"`
	Name       string    `json:"name"`
	MimeType   string    `json:"mimeType"`
	Size       int64     `json:"size"`
	UploadedAt time.Time `json:"uploadedAt"`
}
type orderRecord struct {
	ID                 int64              `json:"id"`
	AppointmentID      int64              `json:"appointmentId"`
	ClientID           int64              `json:"clientId"`
	ClientName         string             `json:"clientName"`
	ClientEmail        string             `json:"clientEmail"`
	ClientPhone        string             `json:"clientPhone"`
	VehicleID          int64              `json:"vehicleId"`
	VehicleName        string             `json:"vehicleName"`
	LicensePlate       string             `json:"licensePlate"`
	ServiceName        string             `json:"serviceName"`
	ProblemDescription string             `json:"problemDescription"`
	AppointmentAt      time.Time          `json:"appointmentAt"`
	Status             string             `json:"status"`
	CreatedAt          time.Time          `json:"createdAt"`
	Works              []workRecord       `json:"works"`
	Parts              []partRecord       `json:"parts"`
	Attachments        []attachmentRecord `json:"attachments"`
	WorksTotal         core.Money         `json:"worksTotal"`
	PartsTotal         core.Money         `json:"partsTotal"`
	PreliminaryTotal   core.Money         `json:"preliminaryTotal"`
	ActualTotal        core.Money         `json:"actualTotal"`
}

func (s *Server) canReadOrder(c *gin.Context, orderID int64) bool {
	var allowed bool
	err := s.DB.QueryRow(c.Request.Context(), `SELECT CASE
		WHEN $2='client' THEN a.client_id=$3
		WHEN $2='mechanic' THEN EXISTS(SELECT 1 FROM order_jobs j WHERE j.order_id=o.id AND j.mechanic_id=$3)
		ELSE $2 IN ('master','admin') END
		FROM orders o JOIN appointments a ON a.id=o.appointment_id WHERE o.id=$1`, orderID, role(c), userID(c)).Scan(&allowed)
	if err == pgx.ErrNoRows {
		fail(c, 404, "not_found", "Order not found")
		return false
	}
	if err != nil {
		dbFail(c, err)
		return false
	}
	if !allowed {
		fail(c, 403, "forbidden", "No access to this order")
		return false
	}
	return true
}

func (s *Server) loadOrder(c *gin.Context, id int64) (orderRecord, error) {
	var out orderRecord
	err := s.DB.QueryRow(c.Request.Context(), `SELECT o.id,o.appointment_id,a.client_id,u.name,u.email,u.phone,a.vehicle_id,
		v.brand||' '||v.model,v.license_plate,a.service_name,a.problem_description,a.starts_at,o.status,o.created_at
		FROM orders o JOIN appointments a ON a.id=o.appointment_id JOIN users u ON u.id=a.client_id
		JOIN vehicles v ON v.id=a.vehicle_id WHERE o.id=$1`, id).
		Scan(&out.ID, &out.AppointmentID, &out.ClientID, &out.ClientName, &out.ClientEmail, &out.ClientPhone, &out.VehicleID, &out.VehicleName, &out.LicensePlate, &out.ServiceName, &out.ProblemDescription, &out.AppointmentAt, &out.Status, &out.CreatedAt)
	if err != nil {
		return out, err
	}
	out.Works = []workRecord{}
	out.Parts = []partRecord{}
	out.Attachments = []attachmentRecord{}
	rows, err := s.DB.Query(c.Request.Context(), "SELECT id,name,quantity,unit_price_cents,mechanic_id,status,is_base_service FROM order_jobs WHERE order_id=$1 ORDER BY id", id)
	if err != nil {
		return out, err
	}
	for rows.Next() {
		var w workRecord
		var cents int64
		err = rows.Scan(&w.ID, &w.Name, &w.Quantity, &cents, &w.MechanicID, &w.Status, &w.IsBaseService)
		if err != nil {
			break
		}
		w.UnitPrice = core.Money(cents)
		out.Works = append(out.Works, w)
	}
	if err == nil {
		err = rows.Err()
	}
	rows.Close()
	if err != nil {
		return out, err
	}
	rows, err = s.DB.Query(c.Request.Context(), "SELECT id,name,quantity,unit_price_cents FROM order_parts WHERE order_id=$1 ORDER BY id", id)
	if err != nil {
		return out, err
	}
	for rows.Next() {
		var p partRecord
		var cents int64
		err = rows.Scan(&p.ID, &p.Name, &p.Quantity, &cents)
		if err != nil {
			break
		}
		p.UnitPrice = core.Money(cents)
		out.Parts = append(out.Parts, p)
	}
	if err == nil {
		err = rows.Err()
	}
	rows.Close()
	if err != nil {
		return out, err
	}
	rows, err = s.DB.Query(c.Request.Context(), "SELECT id,name,mime_type,size_bytes,uploaded_at FROM order_attachments WHERE order_id=$1 ORDER BY id", id)
	if err != nil {
		return out, err
	}
	for rows.Next() {
		var a attachmentRecord
		err = rows.Scan(&a.ID, &a.Name, &a.MimeType, &a.Size, &a.UploadedAt)
		if err != nil {
			break
		}
		out.Attachments = append(out.Attachments, a)
	}
	if err == nil {
		err = rows.Err()
	}
	rows.Close()
	if err != nil {
		return out, err
	}
	works := make([]core.Line, 0, len(out.Works))
	for _, w := range out.Works {
		works = append(works, core.Line{Quantity: w.Quantity, UnitPrice: w.UnitPrice})
	}
	parts := make([]core.Line, 0, len(out.Parts))
	for _, p := range out.Parts {
		parts = append(parts, core.Line{Quantity: p.Quantity, UnitPrice: p.UnitPrice})
	}
	out.WorksTotal, out.PartsTotal, out.ActualTotal = core.Price(works, parts)
	out.PreliminaryTotal = out.WorksTotal
	return out, nil
}

func (s *Server) order(c *gin.Context) {
	id, ok := pathID(c, "id")
	if !ok {
		return
	}
	if !s.canReadOrder(c, id) {
		return
	}
	out, err := s.loadOrder(c, id)
	if err != nil {
		dbFail(c, err)
		return
	}
	c.JSON(200, out)
}

func (s *Server) orders(c *gin.Context) {
	if !require(c, "client", "master", "mechanic", "admin") {
		return
	}
	status := c.Query("status")
	date := c.Query("date")
	search := strings.TrimSpace(c.Query("q"))
	mechanicID := int64(0)
	if status != "" && status != "created" && status != "in_progress" && status != "completed" && status != "cancelled" {
		fail(c, 400, "invalid_status", "Invalid status")
		return
	}
	if date != "" {
		if _, err := time.Parse("2006-01-02", date); err != nil {
			fail(c, 400, "invalid_date", "Invalid date")
			return
		}
	}
	if c.Query("mechanicId") != "" {
		var err error
		mechanicID, err = strconv.ParseInt(c.Query("mechanicId"), 10, 64)
		if err != nil || mechanicID <= 0 {
			fail(c, 400, "invalid_mechanic", "Invalid mechanicId")
			return
		}
	}
	if role(c) == "client" || role(c) == "mechanic" {
		mechanicID = 0
	}
	rows, err := s.DB.Query(c.Request.Context(), `SELECT o.id FROM orders o
		JOIN appointments a ON a.id=o.appointment_id JOIN users u ON u.id=a.client_id JOIN vehicles v ON v.id=a.vehicle_id
		WHERE ($1='master' OR $1='admin' OR ($1='client' AND a.client_id=$2) OR ($1='mechanic' AND EXISTS(SELECT 1 FROM order_jobs j WHERE j.order_id=o.id AND j.mechanic_id=$2)))
		AND ($3='' OR o.status=$3) AND ($4='' OR (a.starts_at AT TIME ZONE 'Europe/Moscow')::date=NULLIF($4,'')::date)
		AND ($5='' OR cast(o.id as text) ILIKE '%'||$5||'%' OR u.name ILIKE '%'||$5||'%' OR u.email ILIKE '%'||$5||'%' OR u.phone ILIKE '%'||$5||'%' OR v.license_plate ILIKE '%'||$5||'%' OR v.brand ILIKE '%'||$5||'%' OR v.model ILIKE '%'||$5||'%')
		AND ($6::bigint=0 OR EXISTS(SELECT 1 FROM order_jobs j WHERE j.order_id=o.id AND j.mechanic_id=$6))
		ORDER BY o.created_at DESC LIMIT 100`, role(c), userID(c), status, date, search, mechanicID)
	if err != nil {
		dbFail(c, err)
		return
	}
	ids := []int64{}
	for rows.Next() {
		var id int64
		if err = rows.Scan(&id); err != nil {
			break
		}
		ids = append(ids, id)
	}
	if err == nil {
		err = rows.Err()
	}
	rows.Close()
	if err != nil {
		dbFail(c, err)
		return
	}
	items := []orderRecord{}
	for _, id := range ids {
		item, err := s.loadOrder(c, id)
		if err != nil {
			dbFail(c, err)
			return
		}
		items = append(items, item)
	}
	c.JSON(200, items)
}

func (s *Server) createOrder(c *gin.Context) {
	if !require(c, "master", "admin") {
		return
	}
	var in struct {
		AppointmentID int64 `json:"appointmentId"`
	}
	if err := c.ShouldBindJSON(&in); err != nil {
		badJSON(c, err)
		return
	}
	if in.AppointmentID <= 0 {
		fail(c, 422, "validation_error", "appointmentId required")
		return
	}
	tx, err := s.DB.Begin(c.Request.Context())
	if err != nil {
		dbFail(c, err)
		return
	}
	defer tx.Rollback(c.Request.Context())
	var name string
	var price int64
	var status string
	err = tx.QueryRow(c.Request.Context(), "SELECT service_name,service_price_cents,status FROM appointments WHERE id=$1 FOR UPDATE", in.AppointmentID).Scan(&name, &price, &status)
	if err == pgx.ErrNoRows {
		fail(c, 404, "not_found", "Appointment not found")
		return
	}
	if err != nil {
		dbFail(c, err)
		return
	}
	if status == "cancelled" {
		fail(c, 409, "invalid_appointment", "Appointment cancelled")
		return
	}
	var id int64
	err = tx.QueryRow(c.Request.Context(), "INSERT INTO orders(appointment_id) VALUES($1) RETURNING id", in.AppointmentID).Scan(&id)
	if err != nil {
		dbFail(c, err)
		return
	}
	// The selected service is an explicit job so the estimate and actual total use one formula.
	if price > 0 {
		_, err = tx.Exec(c.Request.Context(), "INSERT INTO order_jobs(order_id,name,quantity,unit_price_cents,is_base_service) VALUES($1,$2,1,$3,true)", id, name, price)
		if err != nil {
			dbFail(c, err)
			return
		}
	}
	if err = tx.Commit(c.Request.Context()); err != nil {
		dbFail(c, err)
		return
	}
	out, err := s.loadOrder(c, id)
	if err != nil {
		dbFail(c, err)
		return
	}
	c.JSON(http.StatusCreated, out)
}

type lineInput struct {
	Name      string     `json:"name"`
	Quantity  int        `json:"quantity"`
	UnitPrice core.Money `json:"unitPrice"`
}

func validLine(in lineInput) bool {
	return len([]rune(strings.TrimSpace(in.Name))) >= 2 && len([]rune(in.Name)) <= 150 && in.Quantity >= 1 && in.Quantity <= 1000 && in.UnitPrice > 0 && in.UnitPrice <= 1000000000
}

func (s *Server) addWork(c *gin.Context) { s.addLine(c, true) }
func (s *Server) addPart(c *gin.Context) { s.addLine(c, false) }
func (s *Server) addLine(c *gin.Context, work bool) {
	if !require(c, "master", "admin") {
		return
	}
	id, ok := pathID(c, "id")
	if !ok {
		return
	}
	var in lineInput
	if err := c.ShouldBindJSON(&in); err != nil {
		badJSON(c, err)
		return
	}
	if !validLine(in) {
		fail(c, 422, "validation_error", "Invalid line item")
		return
	}
	table := "order_parts"
	if work {
		table = "order_jobs"
	}
	tx, err := s.DB.Begin(c.Request.Context())
	if err != nil {
		dbFail(c, err)
		return
	}
	defer tx.Rollback(c.Request.Context())
	var status string
	err = tx.QueryRow(c.Request.Context(), "SELECT status FROM orders WHERE id=$1 FOR UPDATE", id).Scan(&status)
	if err == pgx.ErrNoRows {
		fail(c, 404, "not_found", "Order not found")
		return
	}
	if err != nil {
		dbFail(c, err)
		return
	}
	if status != "created" {
		fail(c, 409, "order_locked", "Items can be added only to a created order")
		return
	}
	var lineID int64
	err = tx.QueryRow(c.Request.Context(), "INSERT INTO "+table+"(order_id,name,quantity,unit_price_cents) VALUES($1,$2,$3,$4) RETURNING id", id, strings.TrimSpace(in.Name), in.Quantity, in.UnitPrice.Cents()).Scan(&lineID)
	if err != nil {
		dbFail(c, err)
		return
	}
	if err = tx.Commit(c.Request.Context()); err != nil {
		dbFail(c, err)
		return
	}
	out, err := s.loadOrder(c, id)
	if err != nil {
		dbFail(c, err)
		return
	}
	c.JSON(http.StatusCreated, out)
}

func (s *Server) assignWork(c *gin.Context) {
	if !require(c, "master", "admin") {
		return
	}
	id, ok := pathID(c, "id")
	if !ok {
		return
	}
	workID, ok := pathID(c, "workId")
	if !ok {
		return
	}
	var in struct {
		MechanicID *int64 `json:"mechanicId"`
	}
	if err := c.ShouldBindJSON(&in); err != nil {
		badJSON(c, err)
		return
	}
	if in.MechanicID != nil {
		var found bool
		err := s.DB.QueryRow(c.Request.Context(), "SELECT EXISTS(SELECT 1 FROM users WHERE id=$1 AND role='mechanic')", *in.MechanicID).Scan(&found)
		if err != nil {
			dbFail(c, err)
			return
		}
		if !found {
			fail(c, 422, "invalid_mechanic", "Mechanic not found")
			return
		}
	}
	tx, err := s.DB.Begin(c.Request.Context())
	if err != nil {
		dbFail(c, err)
		return
	}
	defer tx.Rollback(c.Request.Context())
	var status string
	err = tx.QueryRow(c.Request.Context(), "SELECT status FROM orders WHERE id=$1 FOR UPDATE", id).Scan(&status)
	if err == pgx.ErrNoRows {
		fail(c, 404, "not_found", "Order not found")
		return
	}
	if err != nil {
		dbFail(c, err)
		return
	}
	if status != "created" && status != "in_progress" {
		fail(c, 409, "work_locked", "Work cannot be assigned")
		return
	}
	command, err := tx.Exec(c.Request.Context(), `UPDATE order_jobs SET mechanic_id=$3 WHERE id=$2 AND order_id=$1 AND status='pending'`, id, workID, in.MechanicID)
	if err != nil {
		dbFail(c, err)
		return
	}
	if command.RowsAffected() == 0 {
		fail(c, 409, "work_locked", "Only pending work can be assigned")
		return
	}
	if err = tx.Commit(c.Request.Context()); err != nil {
		dbFail(c, err)
		return
	}
	out, err := s.loadOrder(c, id)
	if err != nil {
		dbFail(c, err)
		return
	}
	c.JSON(200, out)
}

func (s *Server) workStatus(c *gin.Context) {
	if !require(c, "mechanic") {
		return
	}
	id, ok := pathID(c, "id")
	if !ok {
		return
	}
	workID, ok := pathID(c, "workId")
	if !ok {
		return
	}
	var in struct {
		Status string `json:"status"`
	}
	if err := c.ShouldBindJSON(&in); err != nil {
		badJSON(c, err)
		return
	}
	if in.Status != "in_progress" && in.Status != "completed" {
		fail(c, 422, "invalid_status", "Invalid work status")
		return
	}
	tx, err := s.DB.Begin(c.Request.Context())
	if err != nil {
		dbFail(c, err)
		return
	}
	defer tx.Rollback(c.Request.Context())
	var status string
	err = tx.QueryRow(c.Request.Context(), "SELECT status FROM orders WHERE id=$1 FOR UPDATE", id).Scan(&status)
	if err == pgx.ErrNoRows {
		fail(c, 404, "not_found", "Order not found")
		return
	}
	if err != nil {
		dbFail(c, err)
		return
	}
	if status != "in_progress" {
		fail(c, 409, "invalid_transition", "Work status cannot be changed")
		return
	}
	command, err := tx.Exec(c.Request.Context(), `UPDATE order_jobs j SET status=$4 WHERE j.id=$2 AND j.order_id=$1
		AND j.mechanic_id=$3
		AND ((j.status='pending' AND $4='in_progress') OR (j.status='in_progress' AND $4='completed'))`, id, workID, userID(c), in.Status)
	if err != nil {
		dbFail(c, err)
		return
	}
	if command.RowsAffected() == 0 {
		fail(c, 409, "invalid_transition", "Work status cannot be changed")
		return
	}
	if err = tx.Commit(c.Request.Context()); err != nil {
		dbFail(c, err)
		return
	}
	out, err := s.loadOrder(c, id)
	if err != nil {
		dbFail(c, err)
		return
	}
	c.JSON(200, out)
}

func (s *Server) orderStatus(c *gin.Context) {
	if !require(c, "master", "admin") {
		return
	}
	id, ok := pathID(c, "id")
	if !ok {
		return
	}
	var in struct {
		Status string `json:"status"`
	}
	if err := c.ShouldBindJSON(&in); err != nil {
		badJSON(c, err)
		return
	}
	tx, err := s.DB.Begin(c.Request.Context())
	if err != nil {
		dbFail(c, err)
		return
	}
	defer tx.Rollback(c.Request.Context())
	var appointmentID int64
	err = tx.QueryRow(c.Request.Context(), "SELECT appointment_id FROM orders WHERE id=$1", id).Scan(&appointmentID)
	if err == pgx.ErrNoRows {
		fail(c, 404, "not_found", "Order not found")
		return
	}
	if err != nil {
		dbFail(c, err)
		return
	}
	var lockedAppointmentID int64
	err = tx.QueryRow(c.Request.Context(), "SELECT id FROM appointments WHERE id=$1 FOR UPDATE", appointmentID).Scan(&lockedAppointmentID)
	if err != nil {
		dbFail(c, err)
		return
	}
	var current string
	err = tx.QueryRow(c.Request.Context(), "SELECT status FROM orders WHERE id=$1 FOR UPDATE", id).Scan(&current)
	if err == pgx.ErrNoRows {
		fail(c, 404, "not_found", "Order not found")
		return
	}
	if err != nil {
		dbFail(c, err)
		return
	}
	if !core.ValidOrderTransition(current, in.Status) {
		fail(c, 409, "invalid_transition", "Order status transition denied")
		return
	}
	command, err := tx.Exec(c.Request.Context(), `UPDATE orders SET status=$2,updated_at=now() WHERE id=$1 AND status=$3
		AND ($2 <> 'completed' OR (
			EXISTS(SELECT 1 FROM order_jobs WHERE order_id=$1)
			AND NOT EXISTS(SELECT 1 FROM order_jobs WHERE order_id=$1 AND status <> 'completed')
		))`, id, in.Status, current)
	if err != nil {
		dbFail(c, err)
		return
	}
	if command.RowsAffected() == 0 {
		if in.Status == "completed" {
			fail(c, 409, "works_incomplete", "Complete all works before closing the order")
		} else {
			fail(c, 409, "conflict", "Order changed concurrently")
		}
		return
	}
	if err = tx.Commit(c.Request.Context()); err != nil {
		dbFail(c, err)
		return
	}
	out, err := s.loadOrder(c, id)
	if err != nil {
		dbFail(c, err)
		return
	}
	c.JSON(200, out)
}
