package api

import (
	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5"
	"strings"
)

func (s *Server) updateStaff(c *gin.Context) {
	if !require(c, "admin") {
		return
	}
	id, ok := pathID(c, "id")
	if !ok {
		return
	}
	var in struct {
		Name     string `json:"name"`
		Email    string `json:"email"`
		Phone    string `json:"phone"`
		Role     string `json:"role"`
		IsActive *bool  `json:"isActive"`
	}
	if err := c.ShouldBindJSON(&in); err != nil {
		badJSON(c, err)
		return
	}
	if !validAccount(accountInput{Name: in.Name, Email: in.Email, Phone: in.Phone, Password: "12345678"}) || in.IsActive == nil || (in.Role != "master" && in.Role != "mechanic" && in.Role != "admin" && in.Role != "manager") {
		fail(c, 422, "validation_error", "Valid staff profile, role and isActive required")
		return
	}
	tx, err := s.DB.Begin(c.Request.Context())
	if err != nil {
		dbFail(c, err)
		return
	}
	defer tx.Rollback(c.Request.Context())
	// Serialise role changes so concurrent requests cannot remove the last administrator.
	if _, err = tx.Exec(c.Request.Context(), "SELECT pg_advisory_xact_lock(1095980115)"); err != nil {
		dbFail(c, err)
		return
	}
	var oldRole string
	err = tx.QueryRow(c.Request.Context(), "SELECT role FROM users WHERE id=$1 AND role<>'client' FOR UPDATE", id).Scan(&oldRole)
	if err == pgx.ErrNoRows {
		fail(c, 404, "not_found", "Staff not found")
		return
	}
	if err != nil {
		dbFail(c, err)
		return
	}
	if id == userID(c) && (!*in.IsActive || in.Role != "admin") {
		fail(c, 409, "self_change_denied", "Cannot disable yourself or change your own administrator role")
		return
	}
	if oldRole == "admin" && (!*in.IsActive || in.Role != "admin") {
		var count int
		if err = tx.QueryRow(c.Request.Context(), "SELECT count(*) FROM users WHERE role='admin' AND is_active AND id<>$1", id).Scan(&count); err != nil {
			dbFail(c, err)
			return
		}
		if count == 0 {
			fail(c, 409, "last_admin", "At least one active administrator required")
			return
		}
	}
	if oldRole == "mechanic" && (!*in.IsActive || in.Role != "mechanic") {
		var assigned bool
		if err = tx.QueryRow(c.Request.Context(), "SELECT EXISTS(SELECT 1 FROM order_jobs j JOIN orders o ON o.id=j.order_id WHERE j.mechanic_id=$1 AND j.status<>'completed' AND o.status IN ('created','in_progress'))", id).Scan(&assigned); err != nil {
			dbFail(c, err)
			return
		}
		if assigned {
			fail(c, 409, "active_assignments", "Reassign unfinished work before disabling the mechanic or changing their role")
			return
		}
	}
	var u userRecord
	err = tx.QueryRow(c.Request.Context(), "UPDATE users SET name=$2,email=$3,phone=$4,role=$5,is_active=$6 WHERE id=$1 RETURNING id,name,email,phone,role,is_active", id, strings.TrimSpace(in.Name), strings.ToLower(strings.TrimSpace(in.Email)), strings.TrimSpace(in.Phone), in.Role, *in.IsActive).Scan(&u.ID, &u.Name, &u.Email, &u.Phone, &u.Role, &u.IsActive)
	if err != nil {
		dbFail(c, err)
		return
	}
	if err = tx.Commit(c.Request.Context()); err != nil {
		dbFail(c, err)
		return
	}
	c.JSON(200, u)
}
