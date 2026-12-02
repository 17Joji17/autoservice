package api

import (
	"net/http"
	"strings"

	"autoservice/backend/internal/core"
	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5"
)

type serviceRecord struct {
	ID              int64      `json:"id"`
	Name            string     `json:"name"`
	Description     string     `json:"description"`
	Price           core.Money `json:"price"`
	DurationMinutes int        `json:"durationMinutes"`
	IsAvailable     bool       `json:"isAvailable"`
}
type serviceInput struct {
	Name            string     `json:"name"`
	Description     string     `json:"description"`
	Price           core.Money `json:"price"`
	DurationMinutes int        `json:"durationMinutes"`
	IsAvailable     *bool      `json:"isAvailable"`
}

func serviceValid(in serviceInput) bool {
	return len([]rune(strings.TrimSpace(in.Name))) >= 2 && len([]rune(in.Name)) <= 150 && len([]rune(in.Description)) <= 1000 && in.Price > 0 && in.Price <= 1000000000 && in.DurationMinutes > 0 && in.DurationMinutes <= 540
}

func scanService(row pgx.Row) (serviceRecord, error) {
	var out serviceRecord
	var cents int64
	err := row.Scan(&out.ID, &out.Name, &out.Description, &cents, &out.DurationMinutes, &out.IsAvailable)
	out.Price = core.Money(cents)
	return out, err
}

func (s *Server) services(c *gin.Context) {
	s.listServices(c, false)
}

func (s *Server) allServices(c *gin.Context) {
	if !require(c, "admin", "master") {
		return
	}
	s.listServices(c, true)
}

func (s *Server) listServices(c *gin.Context, includeAll bool) {
	rows, err := s.DB.Query(c.Request.Context(), "SELECT id,name,description,price_cents,duration_minutes,is_available FROM services WHERE is_available OR $1 ORDER BY name", includeAll)
	if err != nil {
		dbFail(c, err)
		return
	}
	defer rows.Close()
	items := []serviceRecord{}
	for rows.Next() {
		var item serviceRecord
		var cents int64
		if err := rows.Scan(&item.ID, &item.Name, &item.Description, &cents, &item.DurationMinutes, &item.IsAvailable); err != nil {
			dbFail(c, err)
			return
		}
		item.Price = core.Money(cents)
		items = append(items, item)
	}
	if rows.Err() != nil {
		dbFail(c, rows.Err())
		return
	}
	c.JSON(200, items)
}

func (s *Server) createService(c *gin.Context) {
	if !require(c, "admin") {
		return
	}
	var in serviceInput
	if err := c.ShouldBindJSON(&in); err != nil {
		badJSON(c, err)
		return
	}
	if !serviceValid(in) {
		fail(c, 422, "validation_error", "Invalid service data")
		return
	}
	available := true
	if in.IsAvailable != nil {
		available = *in.IsAvailable
	}
	out, err := scanService(s.DB.QueryRow(c.Request.Context(), `INSERT INTO services(name,description,price_cents,duration_minutes,is_available)
		VALUES($1,$2,$3,$4,$5) RETURNING id,name,description,price_cents,duration_minutes,is_available`, strings.TrimSpace(in.Name), strings.TrimSpace(in.Description), in.Price.Cents(), in.DurationMinutes, available))
	if err != nil {
		dbFail(c, err)
		return
	}
	c.JSON(http.StatusCreated, out)
}

func (s *Server) updateService(c *gin.Context) {
	if !require(c, "admin") {
		return
	}
	id, ok := pathID(c, "id")
	if !ok {
		return
	}
	var in serviceInput
	if err := c.ShouldBindJSON(&in); err != nil {
		badJSON(c, err)
		return
	}
	if !serviceValid(in) {
		fail(c, 422, "validation_error", "Invalid service data")
		return
	}
	out, err := scanService(s.DB.QueryRow(c.Request.Context(), `UPDATE services SET name=$2,description=$3,price_cents=$4,duration_minutes=$5,is_available=COALESCE($6,is_available)
		WHERE id=$1 RETURNING id,name,description,price_cents,duration_minutes,is_available`, id, strings.TrimSpace(in.Name), strings.TrimSpace(in.Description), in.Price.Cents(), in.DurationMinutes, in.IsAvailable))
	if err == pgx.ErrNoRows {
		fail(c, 404, "not_found", "Service not found")
		return
	}
	if err != nil {
		dbFail(c, err)
		return
	}
	c.JSON(200, out)
}
