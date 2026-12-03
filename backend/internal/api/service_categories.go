package api

import (
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5"
)

type categoryRecord struct {
	ID          int64  `json:"id"`
	Name        string `json:"name"`
	Description string `json:"description"`
}
type categoryInput struct {
	Name        string `json:"name"`
	Description string `json:"description"`
}

func categoryValid(in categoryInput) bool {
	name := []rune(strings.TrimSpace(in.Name))
	return len(name) >= 2 && len(name) <= 80 && len([]rune(in.Description)) <= 500
}

func (s *Server) serviceCategories(c *gin.Context) {
	rows, err := s.DB.Query(c.Request.Context(), "SELECT id,name,description FROM service_categories ORDER BY name")
	if err != nil {
		dbFail(c, err)
		return
	}
	defer rows.Close()
	items := []categoryRecord{}
	for rows.Next() {
		var item categoryRecord
		if err = rows.Scan(&item.ID, &item.Name, &item.Description); err != nil {
			dbFail(c, err)
			return
		}
		items = append(items, item)
	}
	if err = rows.Err(); err != nil {
		dbFail(c, err)
		return
	}
	c.JSON(200, items)
}

func (s *Server) createServiceCategory(c *gin.Context) { s.saveServiceCategory(c, false) }
func (s *Server) updateServiceCategory(c *gin.Context) { s.saveServiceCategory(c, true) }
func (s *Server) saveServiceCategory(c *gin.Context, update bool) {
	if !require(c, "admin") {
		return
	}
	var id int64
	if update {
		var ok bool
		id, ok = pathID(c, "id")
		if !ok {
			return
		}
	}
	var in categoryInput
	if err := c.ShouldBindJSON(&in); err != nil {
		badJSON(c, err)
		return
	}
	if !categoryValid(in) {
		fail(c, 422, "validation_error", "Invalid service category")
		return
	}
	var out categoryRecord
	var err error
	status := 201
	if update {
		status = 200
		err = s.DB.QueryRow(c.Request.Context(), "UPDATE service_categories SET name=$2,description=$3 WHERE id=$1 RETURNING id,name,description", id, strings.TrimSpace(in.Name), strings.TrimSpace(in.Description)).Scan(&out.ID, &out.Name, &out.Description)
	} else {
		err = s.DB.QueryRow(c.Request.Context(), "INSERT INTO service_categories(name,description) VALUES($1,$2) RETURNING id,name,description", strings.TrimSpace(in.Name), strings.TrimSpace(in.Description)).Scan(&out.ID, &out.Name, &out.Description)
	}
	if err == pgx.ErrNoRows {
		fail(c, 404, "not_found", "Category not found")
		return
	}
	if err != nil {
		dbFail(c, err)
		return
	}
	c.JSON(status, out)
}
