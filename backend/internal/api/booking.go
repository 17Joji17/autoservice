package api

import (
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5"
)

const openingHour, closingHour = 9, 18

type appointmentRecord struct {
	ID                 int64     `json:"id"`
	ClientID           int64     `json:"clientId"`
	ClientName         string    `json:"clientName"`
	ClientEmail        string    `json:"clientEmail"`
	ClientPhone        string    `json:"clientPhone"`
	VehicleID          int64     `json:"vehicleId"`
	VehicleName        string    `json:"vehicleName"`
	LicensePlate       string    `json:"licensePlate"`
	ServiceID          int64     `json:"serviceId"`
	ServiceName        string    `json:"serviceName"`
	BayID              int64     `json:"bayId"`
	Date               string    `json:"date"`
	Time               string    `json:"time"`
	ProblemDescription string    `json:"problemDescription"`
	Status             string    `json:"status"`
	StartsAt           time.Time `json:"startsAt"`
	EndsAt             time.Time `json:"endsAt"`
}
type bookingInput struct {
	VehicleID          int64  `json:"vehicleId"`
	ServiceID          int64  `json:"serviceId"`
	BayID              int64  `json:"bayId"`
	Date               string `json:"date"`
	Time               string `json:"time"`
	ProblemDescription string `json:"problemDescription"`
}
type slot struct {
	Time  string `json:"time"`
	BayID int64  `json:"bayId"`
}

func validStart(start time.Time, duration int, now time.Time) bool {
	if start.Before(now) || start.Minute()%30 != 0 || start.Second() != 0 || start.Hour() < openingHour {
		return false
	}
	end := start.Add(time.Duration(duration) * time.Minute)
	return end.YearDay() == start.YearDay() && end.Year() == start.Year() && (end.Hour() < closingHour || (end.Hour() == closingHour && end.Minute() == 0))
}

func (s *Server) availability(c *gin.Context) {
	date := c.Query("date")
	serviceID, err := strconv.ParseInt(c.Query("serviceId"), 10, 64)
	_, dateErr := time.ParseInLocation("2006-01-02", date, s.Location)
	if err != nil || serviceID <= 0 || dateErr != nil {
		fail(c, 400, "invalid_request", "Valid date and serviceId required")
		return
	}
	var duration int
	err = s.DB.QueryRow(c.Request.Context(), "SELECT duration_minutes FROM services WHERE id=$1 AND is_available", serviceID).Scan(&duration)
	if err == pgx.ErrNoRows {
		fail(c, 404, "not_found", "Service not found")
		return
	}
	if err != nil {
		dbFail(c, err)
		return
	}
	s.writeAvailability(c, date, serviceID, duration, 0)
}

func (s *Server) rescheduleAvailability(c *gin.Context) {
	if !require(c, "client") {
		return
	}
	id, ok := pathID(c, "id")
	if !ok {
		return
	}
	var serviceID int64
	var duration int
	var allowed bool
	err := s.DB.QueryRow(c.Request.Context(), `SELECT a.service_id,a.duration_minutes,
		a.status<>'cancelled' AND a.starts_at>now() AND NOT EXISTS(
			SELECT 1 FROM orders o WHERE o.appointment_id=a.id AND o.status<>'created')
		FROM appointments a WHERE a.id=$1 AND a.client_id=$2`, id, userID(c)).Scan(&serviceID, &duration, &allowed)
	if err == pgx.ErrNoRows {
		fail(c, 404, "not_found", "Appointment not found")
		return
	}
	if err != nil {
		dbFail(c, err)
		return
	}
	if !allowed {
		fail(c, 409, "not_reschedulable", "Appointment cannot be rescheduled")
		return
	}
	s.writeAvailability(c, c.Query("date"), serviceID, duration, id)
}

func (s *Server) writeAvailability(c *gin.Context, date string, serviceID int64, duration int, excludeID int64) {
	day, err := time.ParseInLocation("2006-01-02", date, s.Location)
	if err != nil || day.Format("2006-01-02") != date {
		fail(c, 400, "invalid_request", "Valid date required")
		return
	}
	rows, err := s.DB.Query(c.Request.Context(), `SELECT b.id,a.starts_at,a.ends_at FROM service_bays b
		LEFT JOIN appointments a ON a.service_bay_id=b.id AND a.status<>'cancelled' AND a.id<>$3 AND a.starts_at < $2 AND a.ends_at > $1
		WHERE b.is_active ORDER BY b.id`, day, day.AddDate(0, 0, 1), excludeID)
	if err != nil {
		dbFail(c, err)
		return
	}
	defer rows.Close()
	type interval struct{ start, end time.Time }
	bays := map[int64][]interval{}
	for rows.Next() {
		var bayID int64
		var start, end *time.Time
		if err := rows.Scan(&bayID, &start, &end); err != nil {
			dbFail(c, err)
			return
		}
		if _, exists := bays[bayID]; !exists {
			bays[bayID] = []interval{}
		}
		if start != nil && end != nil {
			bays[bayID] = append(bays[bayID], interval{*start, *end})
		}
	}
	if rows.Err() != nil {
		dbFail(c, rows.Err())
		return
	}
	slots := []slot{}
	now := time.Now().In(s.Location)
	for minute := openingHour * 60; minute+duration <= closingHour*60; minute += 30 {
		start := day.Add(time.Duration(minute) * time.Minute)
		if !validStart(start, duration, now) {
			continue
		}
		end := start.Add(time.Duration(duration) * time.Minute)
		for bayID, intervals := range bays {
			free := true
			for _, busy := range intervals {
				if start.Before(busy.end) && end.After(busy.start) {
					free = false
					break
				}
			}
			if free {
				slots = append(slots, slot{Time: start.Format("15:04"), BayID: bayID})
			}
		}
	}
	// Stable ordering makes the same slots appear in the same order after a refresh.
	for i := 0; i < len(slots); i++ {
		for j := i + 1; j < len(slots); j++ {
			if slots[j].Time < slots[i].Time || (slots[j].Time == slots[i].Time && slots[j].BayID < slots[i].BayID) {
				slots[i], slots[j] = slots[j], slots[i]
			}
		}
	}
	c.JSON(200, gin.H{"date": date, "serviceId": serviceID, "slots": slots})
}

func (s *Server) bookingTimes(c *gin.Context, date, clock string, duration int) (time.Time, time.Time, bool) {
	start, err := s.slotTime(date, clock)
	if err != nil || start.Format("2006-01-02") != date || start.Format("15:04") != clock || !validStart(start, duration, time.Now().In(s.Location)) {
		fail(c, 422, "invalid_slot", "Appointment must be in a future free business-hours slot")
		return time.Time{}, time.Time{}, false
	}
	return start, start.Add(time.Duration(duration) * time.Minute), true
}

func (s *Server) createAppointment(c *gin.Context) {
	if !require(c, "client") {
		return
	}
	var in bookingInput
	if err := c.ShouldBindJSON(&in); err != nil {
		badJSON(c, err)
		return
	}
	if in.VehicleID <= 0 || in.ServiceID <= 0 || in.BayID <= 0 || len([]rune(strings.TrimSpace(in.ProblemDescription))) < 10 || len([]rune(in.ProblemDescription)) > 500 {
		fail(c, 422, "validation_error", "Invalid booking data")
		return
	}
	var duration int
	var serviceName string
	var price int64
	err := s.DB.QueryRow(c.Request.Context(), `SELECT s.duration_minutes,s.name,s.price_cents FROM services s
		WHERE s.id=$1 AND s.is_available`, in.ServiceID).Scan(&duration, &serviceName, &price)
	if err == pgx.ErrNoRows {
		fail(c, 422, "service_unavailable", "Service unavailable")
		return
	}
	if err != nil {
		dbFail(c, err)
		return
	}
	start, end, ok := s.bookingTimes(c, in.Date, in.Time, duration)
	if !ok {
		return
	}
	var outID int64
	err = s.DB.QueryRow(c.Request.Context(), `INSERT INTO appointments(client_id,vehicle_id,service_id,service_name,service_price_cents,duration_minutes,service_bay_id,starts_at,ends_at,problem_description)
		SELECT $1,$2,$3,$4,$5,$6,$7,$8,$9,$10 WHERE EXISTS(SELECT 1 FROM vehicles WHERE id=$2 AND owner_id=$1)
		AND EXISTS(SELECT 1 FROM service_bays WHERE id=$7 AND is_active) RETURNING id`, userID(c), in.VehicleID, in.ServiceID, serviceName, price, duration, in.BayID, start, end, strings.TrimSpace(in.ProblemDescription)).Scan(&outID)
	if err == pgx.ErrNoRows {
		fail(c, 422, "invalid_relation", "Vehicle or bay unavailable")
		return
	}
	if err != nil {
		dbFail(c, err)
		return
	}
	s.appointmentByID(c, outID, http.StatusCreated)
}

func (s *Server) appointmentByID(c *gin.Context, id int64, statusCode int) {
	var a appointmentRecord
	err := s.DB.QueryRow(c.Request.Context(), `SELECT a.id,a.client_id,u.name,u.email,u.phone,a.vehicle_id,v.brand||' '||v.model,v.license_plate,
		a.service_id,a.service_name,a.service_bay_id,a.starts_at,a.ends_at,a.problem_description,a.status
		FROM appointments a JOIN users u ON u.id=a.client_id JOIN vehicles v ON v.id=a.vehicle_id WHERE a.id=$1`, id).
		Scan(&a.ID, &a.ClientID, &a.ClientName, &a.ClientEmail, &a.ClientPhone, &a.VehicleID, &a.VehicleName, &a.LicensePlate, &a.ServiceID, &a.ServiceName, &a.BayID, &a.StartsAt, &a.EndsAt, &a.ProblemDescription, &a.Status)
	if err != nil {
		dbFail(c, err)
		return
	}
	a.Date = a.StartsAt.In(s.Location).Format("2006-01-02")
	a.Time = a.StartsAt.In(s.Location).Format("15:04")
	c.JSON(statusCode, a)
}

func (s *Server) appointments(c *gin.Context) {
	if !require(c, "client", "master", "admin") {
		return
	}
	page, ok := readPagination(c, 200)
	if !ok {
		return
	}
	status := c.Query("status")
	date := c.Query("date")
	if status != "" && status != "created" && status != "confirmed" && status != "cancelled" {
		fail(c, 400, "invalid_status", "Invalid status")
		return
	}
	if date != "" {
		if _, err := time.Parse("2006-01-02", date); err != nil {
			fail(c, 400, "invalid_date", "Invalid date")
			return
		}
	}
	rows, err := s.DB.Query(c.Request.Context(), `SELECT a.id,a.client_id,u.name,u.email,u.phone,a.vehicle_id,v.brand||' '||v.model,v.license_plate,
		a.service_id,a.service_name,a.service_bay_id,a.starts_at,a.ends_at,a.problem_description,a.status
		FROM appointments a JOIN users u ON u.id=a.client_id JOIN vehicles v ON v.id=a.vehicle_id
		WHERE ($1::bigint=0 OR a.client_id=$1) AND ($2='' OR a.status=$2) AND ($3='' OR (a.starts_at AT TIME ZONE 'Europe/Moscow')::date=NULLIF($3,'')::date)
		ORDER BY a.starts_at DESC,a.id DESC LIMIT $4 OFFSET $5`, func() int64 {
		if role(c) == "client" {
			return userID(c)
		}
		return 0
	}(), status, date, page.Limit+1, page.Offset)
	if err != nil {
		dbFail(c, err)
		return
	}
	defer rows.Close()
	items := []appointmentRecord{}
	for rows.Next() {
		var a appointmentRecord
		if err := rows.Scan(&a.ID, &a.ClientID, &a.ClientName, &a.ClientEmail, &a.ClientPhone, &a.VehicleID, &a.VehicleName, &a.LicensePlate, &a.ServiceID, &a.ServiceName, &a.BayID, &a.StartsAt, &a.EndsAt, &a.ProblemDescription, &a.Status); err != nil {
			dbFail(c, err)
			return
		}
		a.Date = a.StartsAt.In(s.Location).Format("2006-01-02")
		a.Time = a.StartsAt.In(s.Location).Format("15:04")
		items = append(items, a)
	}
	if rows.Err() != nil {
		dbFail(c, rows.Err())
		return
	}
	page.writeHeaders(c, len(items))
	if len(items) > page.Limit {
		items = items[:page.Limit]
	}
	c.JSON(200, items)
}

func (s *Server) rescheduleAppointment(c *gin.Context) {
	if !require(c, "client") {
		return
	}
	id, ok := pathID(c, "id")
	if !ok {
		return
	}
	var in struct {
		Date  string `json:"date"`
		Time  string `json:"time"`
		BayID int64  `json:"bayId"`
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
	var duration int
	err = tx.QueryRow(c.Request.Context(), `SELECT duration_minutes FROM appointments
		WHERE id=$1 AND client_id=$2 AND status<>'cancelled' AND starts_at>now() FOR UPDATE`, id, userID(c)).Scan(&duration)
	if err == pgx.ErrNoRows {
		fail(c, 409, "not_reschedulable", "Appointment cannot be rescheduled")
		return
	}
	if err != nil {
		dbFail(c, err)
		return
	}
	var orderStatus string
	err = tx.QueryRow(c.Request.Context(), "SELECT status FROM orders WHERE appointment_id=$1 FOR UPDATE", id).Scan(&orderStatus)
	if err != nil && err != pgx.ErrNoRows {
		dbFail(c, err)
		return
	}
	if err == nil && orderStatus != "created" {
		fail(c, 409, "not_reschedulable", "Appointment cannot be rescheduled")
		return
	}
	start, end, ok := s.bookingTimes(c, in.Date, in.Time, duration)
	if !ok {
		return
	}
	command, err := tx.Exec(c.Request.Context(), `UPDATE appointments SET starts_at=$3,ends_at=$4,service_bay_id=$5 WHERE id=$1 AND client_id=$2
		AND status<>'cancelled' AND starts_at>now() AND EXISTS(SELECT 1 FROM service_bays WHERE id=$5 AND is_active)
		AND NOT EXISTS(SELECT 1 FROM orders WHERE appointment_id=$1 AND status<>'created')`, id, userID(c), start, end, in.BayID)
	if err != nil {
		dbFail(c, err)
		return
	}
	if command.RowsAffected() == 0 {
		fail(c, 409, "not_reschedulable", "Appointment cannot be rescheduled")
		return
	}
	if err = tx.Commit(c.Request.Context()); err != nil {
		dbFail(c, err)
		return
	}
	s.appointmentByID(c, id, 200)
}

func (s *Server) cancelAppointment(c *gin.Context) {
	if !require(c, "client") {
		return
	}
	id, ok := pathID(c, "id")
	if !ok {
		return
	}
	tx, err := s.DB.Begin(c.Request.Context())
	if err != nil {
		dbFail(c, err)
		return
	}
	defer tx.Rollback(c.Request.Context())
	var starts time.Time
	var status string
	err = tx.QueryRow(c.Request.Context(), "SELECT starts_at,status FROM appointments WHERE id=$1 AND client_id=$2 FOR UPDATE", id, userID(c)).Scan(&starts, &status)
	if err == pgx.ErrNoRows {
		fail(c, 404, "not_found", "Appointment not found")
		return
	}
	if err != nil {
		dbFail(c, err)
		return
	}
	if status == "cancelled" || !starts.After(time.Now()) {
		fail(c, 409, "not_cancellable", "Appointment cannot be cancelled")
		return
	}
	var orderStatus string
	err = tx.QueryRow(c.Request.Context(), "SELECT status FROM orders WHERE appointment_id=$1 FOR UPDATE", id).Scan(&orderStatus)
	if err != nil && err != pgx.ErrNoRows {
		dbFail(c, err)
		return
	}
	if err == nil && orderStatus != "created" {
		fail(c, 409, "not_cancellable", "Order already started")
		return
	}
	if _, err = tx.Exec(c.Request.Context(), "UPDATE appointments SET status='cancelled' WHERE id=$1", id); err != nil {
		dbFail(c, err)
		return
	}
	if _, err = tx.Exec(c.Request.Context(), "UPDATE orders SET status='cancelled',updated_at=now() WHERE appointment_id=$1", id); err != nil {
		dbFail(c, err)
		return
	}
	if err = tx.Commit(c.Request.Context()); err != nil {
		dbFail(c, err)
		return
	}
	s.appointmentByID(c, id, 200)
}

func (s *Server) appointmentStatus(c *gin.Context) {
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
	if in.Status != "confirmed" {
		fail(c, 422, "invalid_status", "Only confirmation is supported")
		return
	}
	command, err := s.DB.Exec(c.Request.Context(), "UPDATE appointments SET status='confirmed' WHERE id=$1 AND status='created'", id)
	if err != nil {
		dbFail(c, err)
		return
	}
	if command.RowsAffected() == 0 {
		fail(c, 409, "invalid_transition", "Appointment cannot be confirmed")
		return
	}
	s.appointmentByID(c, id, 200)
}
