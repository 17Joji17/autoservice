package api

import (
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5"
)

type vehicleRecord struct {
	ID           int64   `json:"id"`
	Brand        string  `json:"brand"`
	Model        string  `json:"model"`
	Year         int     `json:"year"`
	LicensePlate string  `json:"licensePlate"`
	PhotoVersion *string `json:"photoVersion"`
}
type vehicleInput struct {
	Brand        string `json:"brand"`
	Model        string `json:"model"`
	Year         int    `json:"year"`
	LicensePlate string `json:"licensePlate"`
}

func vehicleValid(in vehicleInput) bool {
	return len([]rune(strings.TrimSpace(in.Brand))) >= 2 && len([]rune(in.Brand)) <= 50 && len([]rune(strings.TrimSpace(in.Model))) >= 1 && len([]rune(in.Model)) <= 50 && in.Year >= 1900 && in.Year <= time.Now().Year()+1 && len([]rune(strings.TrimSpace(in.LicensePlate))) >= 5 && len([]rune(in.LicensePlate)) <= 20
}

func (s *Server) vehicles(c *gin.Context) {
	if !require(c, "client") {
		return
	}
	rows, err := s.DB.Query(c.Request.Context(), "SELECT id,brand,model,year,license_plate,photo_version FROM vehicles WHERE owner_id=$1 ORDER BY id", userID(c))
	if err != nil {
		dbFail(c, err)
		return
	}
	defer rows.Close()
	items := []vehicleRecord{}
	for rows.Next() {
		var v vehicleRecord
		if err := rows.Scan(&v.ID, &v.Brand, &v.Model, &v.Year, &v.LicensePlate, &v.PhotoVersion); err != nil {
			dbFail(c, err)
			return
		}
		items = append(items, v)
	}
	if rows.Err() != nil {
		dbFail(c, rows.Err())
		return
	}
	c.JSON(200, items)
}

func (s *Server) createVehicle(c *gin.Context) {
	if !require(c, "client") {
		return
	}
	var in vehicleInput
	if err := c.ShouldBindJSON(&in); err != nil {
		badJSON(c, err)
		return
	}
	in.Brand = normalizeVehicleName(in.Brand, false)
	in.Model = normalizeVehicleName(in.Model, true)
	if !vehicleValid(in) {
		fail(c, 422, "validation_error", "Invalid vehicle data")
		return
	}
	var v vehicleRecord
	err := s.DB.QueryRow(c.Request.Context(), `INSERT INTO vehicles(owner_id,brand,model,year,license_plate) VALUES($1,$2,$3,$4,$5)
		RETURNING id,brand,model,year,license_plate,photo_version`, userID(c), strings.TrimSpace(in.Brand), strings.TrimSpace(in.Model), in.Year, strings.TrimSpace(in.LicensePlate)).Scan(&v.ID, &v.Brand, &v.Model, &v.Year, &v.LicensePlate, &v.PhotoVersion)
	if err != nil {
		dbFail(c, err)
		return
	}
	c.JSON(http.StatusCreated, v)
}

func (s *Server) updateVehicle(c *gin.Context) {
	if !require(c, "client") {
		return
	}
	id, ok := pathID(c, "id")
	if !ok {
		return
	}
	var in vehicleInput
	if err := c.ShouldBindJSON(&in); err != nil {
		badJSON(c, err)
		return
	}
	in.Brand = normalizeVehicleName(in.Brand, false)
	in.Model = normalizeVehicleName(in.Model, true)
	if !vehicleValid(in) {
		fail(c, 422, "validation_error", "Invalid vehicle data")
		return
	}
	var v vehicleRecord
	err := s.DB.QueryRow(c.Request.Context(), `UPDATE vehicles SET brand=$3,model=$4,year=$5,license_plate=$6 WHERE id=$1 AND owner_id=$2
		RETURNING id,brand,model,year,license_plate,photo_version`, id, userID(c), strings.TrimSpace(in.Brand), strings.TrimSpace(in.Model), in.Year, strings.TrimSpace(in.LicensePlate)).Scan(&v.ID, &v.Brand, &v.Model, &v.Year, &v.LicensePlate, &v.PhotoVersion)
	if err == pgx.ErrNoRows {
		fail(c, 404, "not_found", "Vehicle not found")
		return
	}
	if err != nil {
		dbFail(c, err)
		return
	}
	c.JSON(200, v)
}
